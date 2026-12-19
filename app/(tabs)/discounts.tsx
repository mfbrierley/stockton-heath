import Feather from "@expo/vector-icons/Feather";
import { useIsFocused } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  type LayoutChangeEvent,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import BusinessCard from "../../components/BusinessCard";
import FreeListingRow from "../../components/FreeListingRow";
import { hasOffer } from "../types/businessListing";
import { splitByTier } from "../../hooks/localBusinesses";
import { useLocalBusinesses } from "../../hooks/useLocalBusinesses";
import { noteDiscountShown } from "../../utils/usageStats";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";

// A business that wants a listing asks by email, and gets sent the link to
// the business page. Not a link straight from here: a link from inside the
// app to a page selling placement in the app is the kind of thing App Review
// asks questions about.
const CONTACT_EMAIL = "info@stocktonheathapp.com";

// The one category with a fixed position in the filter row. Matched by value
// because that is what the backend stores; if it were ever renamed there this
// would stop pinning it and sort it alphabetically instead, which is a worse
// row rather than a broken one.
const OTHER = "Other";

// The first filter: every business with an offer. Not a category - any
// Premium business in any category can have one - so it is held apart from
// them rather than being a value a listing could be filed under.
const OFFERS = "offers";
type Filter = typeof OFFERS | { category: string };

// The Shop Local tab. Still at the route `discounts`, which it was called
// before Local businesses: deep links, notifications and the usage counts
// all use that name, and residents never see it.
//
// The Premium businesses as cards with their Call, Website and Directions
// buttons - those with an offer first, each half A-Z - then the free listings
// A-Z as a directory of names and phone numbers. The order is the backend's.
// The first filter, Offers, shows only the businesses with an offer.
export default function Discounts() {
  const { listings, loading, refreshing, error, refresh } =
    useLocalBusinesses();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter | null>(null);

  const search = query.trim().toLowerCase();

  // Built from the listings themselves rather than a copy of the backend's
  // list, so there is no fourth place for the categories to drift out of step
  // and no filter that returns nothing. Alphabetical with Other last, since
  // "Other" is where a business lands when none of the rest fit and reads
  // oddly in the middle of the row.
  const categories = useMemo(() => {
    const present = [...new Set(listings.map((listing) => listing.category))];
    return present.sort((a, b) => {
      if (a === OTHER) return 1;
      if (b === OTHER) return -1;
      return a.localeCompare(b);
    });
  }, [listings]);

  const anyOffer = useMemo(() => listings.some(hasOffer), [listings]);

  // The filters, Offers first. Each only when it is a real choice: Offers
  // when there is an offer to show, the categories when there is more than
  // one (with one, it would select everything).
  const filters = useMemo<Filter[]>(
    () => [
      ...(anyOffer ? [OFFERS as Filter] : []),
      ...(categories.length > 1
        ? categories.map((category) => ({ category }))
        : []),
    ],
    [anyOffer, categories],
  );

  // A filter chosen and then emptied - every listing under it was edited,
  // or removed - would otherwise leave the screen filtered to nothing by a
  // chip that is no longer on it.
  const offersOnly = filter === OFFERS && anyOffer;
  const activeCategory =
    filter !== null &&
    filter !== OFFERS &&
    categories.length > 1 &&
    categories.includes(filter.category)
      ? filter.category
      : null;

  // Matches the offer and what the business is as well as the name, so
  // someone looking for "coffee", "florist" or "10%" finds the shop without
  // having to know what it is called.
  const matches = useMemo(
    () =>
      listings.filter((listing) => {
        if (offersOnly && !hasOffer(listing)) return false;
        if (activeCategory !== null && listing.category !== activeCategory) {
          return false;
        }
        if (!search) return true;
        return [
          listing.businessName,
          listing.discountText,
          listing.businessType ?? "",
        ].some((text) => text.toLowerCase().includes(search));
      }),
    [listings, search, offersOnly, activeCategory],
  );

  const { premium, free } = useMemo(
    () => splitByTier(matches),
    [matches],
  );

  // Counts each business whose card or row is at least half on screen, once
  // a visit, for the owner's App usage page (utils/usageStats.ts) - how often
  // each business is actually seen, not just listed, which is the number a
  // free listing is shown when it is asked to upgrade. Worked out from
  // layout: where the scroll is, how tall the screen is, and where each card
  // sits on the page.
  const isFocused = useIsFocused();
  const viewport = useRef({ top: 0, height: 0 });
  // Each card's frame on the page: where its section starts plus where the
  // card sits inside it.
  const sectionTops = useRef(new Map<string, number>());
  const cardFrames = useRef(
    new Map<number, { section: string; y: number; height: number }>(),
  );

  const countSeenCards = useCallback(() => {
    const { top, height } = viewport.current;
    if (!isFocused || height === 0) return;
    for (const listing of matches) {
      const frame = cardFrames.current.get(listing.id);
      if (!frame || frame.height === 0) continue;
      const cardTop = (sectionTops.current.get(frame.section) ?? 0) + frame.y;
      const onScreen =
        Math.min(cardTop + frame.height, top + height) - Math.max(cardTop, top);
      if (onScreen >= frame.height / 2) noteDiscountShown(listing.id);
    }
  }, [isFocused, matches]);

  useEffect(() => {
    countSeenCards();
  }, [countSeenCards]);

  // Back from the background is a new visit, and whatever is on screen is
  // seen again in it. Left a moment for the visit to start.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setTimeout(countSeenCards, 500);
    });
    return () => subscription.remove();
  }, [countSeenCards]);

  const onSectionLayout = (section: string) => (event: LayoutChangeEvent) => {
    sectionTops.current.set(section, event.nativeEvent.layout.y);
    countSeenCards();
  };

  const onCardLayout =
    (section: string, id: number) => (event: LayoutChangeEvent) => {
      const { y, height } = event.nativeEvent.layout;
      cardFrames.current.set(id, { section, y, height });
      countSeenCards();
    };

  // Premium listings: a card each, with its Call, Website and Directions
  // buttons and its offer if it has one. Unlabelled on the open page, where
  // the cards are simply the page; labelled when Offers is on, to say what
  // the list now is.
  const premiumSection = premium.length > 0 && (
    <View style={styles.section} onLayout={onSectionLayout("premium")}>
      {offersOnly && (
        <View style={styles.sectionLabel}>
          <Feather name="tag" size={15} color={theme.colors.green800} />
          <Text style={styles.sectionTitle}>Offers</Text>
          <Text style={styles.sectionCount}>{premium.length}</Text>
        </View>
      )}
      <View style={styles.list}>
        {premium.map((listing) => (
          <View
            key={listing.id}
            onLayout={onCardLayout("premium", listing.id)}
          >
            <BusinessCard listing={listing} />
          </View>
        ))}
      </View>
    </View>
  );

  // An error only takes over the screen when there is nothing else to put
  // there. A refresh that fails with listings already up leaves them alone -
  // they are still the last thing the backend actually said.
  const showError = error !== null && listings.length === 0;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      onLayout={(event) => {
        viewport.current.height = event.nativeEvent.layout.height;
        countSeenCards();
      }}
      onScroll={(event) => {
        viewport.current.top = event.nativeEvent.contentOffset.y;
        countSeenCards();
      }}
      scrollEventThrottle={200}
      contentContainerStyle={{
        paddingTop: 16,
        paddingHorizontal: 20,
        paddingBottom: 32,
        gap: 20,
      }}
      style={{ backgroundColor: theme.colors.neutral200, flex: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={theme.colors.green800}
          colors={[theme.colors.green800]}
        />
      }
    >
      {/* The line under the heading tells businesses how to get on the page,
          so someone who runs one sees it without scrolling to the card at the
          bottom. The address opens their mail app. */}
      <View style={styles.header}>
        <Text style={globalStyles.heading}>Shop Local</Text>
        <Text style={[globalStyles.body, globalStyles.bodyMuted]}>
          Run a local business? To appear on this page, email{" "}
          <Text
            style={globalStyles.bodyLink}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`mailto:${CONTACT_EMAIL}`)}
          >
            {CONTACT_EMAIL}
          </Text>
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator />
      ) : showError ? (
        <Text style={[globalStyles.body, styles.error]}>{error}</Text>
      ) : listings.length === 0 ? (
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Feather
              name="heart"
              size={24}
              color={theme.colors.green800}
            />
          </View>
          <Text style={globalStyles.cardTitle}>No businesses just now</Text>
          <Text style={[globalStyles.body, styles.muted]}>
            Local businesses are still signing up. Pull down to check again.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.searchField}>
            <Feather
              name="search"
              size={20}
              color={theme.colors.neutral400}
              style={styles.searchIcon}
            />
            <TextInput
              placeholder="Search businesses or offers"
              placeholderTextColor={theme.colors.neutral600}
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.searchInput}
            />
            {query.length > 0 && (
              <Pressable
                onPress={() => setQuery("")}
                accessibilityLabel="Clear search"
                hitSlop={8}
                style={styles.searchClear}
              >
                <Feather
                  name="x-circle"
                  size={20}
                  color={theme.colors.neutral600}
                />
              </Pressable>
            )}
          </View>

          {/* Offers first, then the categories. One chip at a time, and
              tapping the chosen one again shows everything - no "All". */}
          {filters.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              // Negative margins let the row bleed to the screen edges while
              // the page keeps its 20pt gutter, so a scrollable row looks
              // scrollable rather than stopping short of the edge.
              style={styles.filterRow}
              contentContainerStyle={styles.filterRowContent}
            >
              {filters.map((option) => {
                const isOffers = option === OFFERS;
                const selected = isOffers
                  ? offersOnly
                  : activeCategory === option.category;
                const label = isOffers ? "Offers" : option.category;
                return (
                  <Pressable
                    key={label}
                    onPress={() => setFilter(selected ? null : option)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.filter, selected && styles.filterOn]}
                  >
                    {isOffers && (
                      <Feather
                        name="tag"
                        size={14}
                        color={
                          selected ? theme.colors.white : theme.colors.green800
                        }
                      />
                    )}
                    <Text
                      style={[
                        styles.filterText,
                        selected && styles.filterTextOn,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {matches.length === 0 ? (
            <View style={styles.card}>
              <Text style={globalStyles.cardTitle}>
                {search
                  ? `Nothing matches “${query.trim()}”`
                  : offersOnly
                    ? "No offers just now"
                    : `Nothing under ${activeCategory} just now`}
              </Text>
              {/* Says which filter it is about to drop, because clearing
                  both when only one was set reads as the screen forgetting
                  what you asked for. */}
              {search && (offersOnly || activeCategory !== null) && (
                <Text style={[globalStyles.body, styles.muted]}>
                  {offersOnly
                    ? "You are also only seeing offers."
                    : `You are also only seeing ${activeCategory}.`}
                </Text>
              )}
              <Pressable
                onPress={() => {
                  setQuery("");
                  setFilter(null);
                }}
              >
                <Text style={[globalStyles.body, globalStyles.bodyLink]}>
                  Show every business
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {premiumSection}
              {/* No heading over the free listings: they follow straight on
                  from the cards, so the page reads as one list of local
                  businesses rather than two tiers with a line between them. */}
              {free.length > 0 && (
                <View style={styles.section} onLayout={onSectionLayout("free")}>
                  <View style={styles.directory}>
                    {free.map((listing, index) => (
                      <View
                        key={listing.id}
                        onLayout={onCardLayout("free", listing.id)}
                      >
                        <FreeListingRow
                          listing={listing}
                          last={index === free.length - 1}
                        />
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </>
      )}

      {/* Kept out of the branches above on purpose: someone who runs a shop is
          most likely to look here when the list is short or empty. */}
      {!loading && (
        <>
          <View style={globalStyles.divider} />
          <Pressable
            onPress={() => void Linking.openURL(`mailto:${CONTACT_EMAIL}`)}
          >
            <View style={styles.card}>
              <Text style={globalStyles.cardTitle}>Run a local business?</Text>
              <Text style={[globalStyles.body, styles.muted]}>
                Want your business here? Email us and we&apos;ll send you the
                details.
              </Text>
              <View style={styles.linkRow}>
                <Text style={[globalStyles.body, globalStyles.bodyLink]}>
                  {CONTACT_EMAIL}
                </Text>
                <Feather name="mail" size={14} color={theme.colors.green800} />
              </View>
            </View>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 6,
  },
  section: {
    gap: 12,
  },
  sectionLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: theme.colors.neutral800,
  },
  sectionCount: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.neutral600,
  },
  list: {
    gap: 12,
  },
  directory: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: "hidden",
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 20,
    gap: 8,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.green100,
  },
  muted: {
    color: theme.colors.neutral800,
  },
  error: {
    color: theme.colors.statusRed,
  },
  searchField: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.white,
    borderRadius: 16,
  },
  searchIcon: {
    marginLeft: 16,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 16,
    paddingLeft: 8,
    paddingRight: 16,
    fontFamily: theme.fonts.body,
    fontSize: theme.fontSizes.body,
    color: theme.colors.neutral1000,
  },
  searchClear: {
    marginRight: 12,
  },
  filterRow: {
    marginHorizontal: -20,
  },
  filterRowContent: {
    paddingHorizontal: 20,
    gap: 8,
  },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.neutral300,
  },
  filterOn: {
    backgroundColor: theme.colors.green800,
    borderColor: theme.colors.green800,
  },
  filterText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 14,
    lineHeight: 18,
    color: theme.colors.neutral900,
  },
  filterTextOn: {
    color: theme.colors.white,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
});
