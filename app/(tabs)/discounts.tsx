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

// The Businesses tab. Still at the route `discounts`, which it was called
// before Local businesses: deep links, notifications and the usage counts
// all use that name, and residents never see it.
//
// Offer-led, because an offer is the reason to open it rather than search
// the web: every business with an offer, then every premium business with
// its Call, Website and Directions buttons, then the free listings as a
// directory of names - each A-Z.
export default function Discounts() {
  const { listings, loading, refreshing, error, refresh } =
    useLocalBusinesses();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);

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

  // A category chosen and then emptied - every listing under it was edited,
  // or removed - would otherwise leave the screen filtered to nothing by a
  // chip that is no longer on it.
  const activeCategory =
    category !== null && categories.includes(category) ? category : null;

  // Matches the offer and what the business is as well as the name, so
  // someone looking for "coffee", "florist" or "10%" finds the shop without
  // having to know what it is called.
  const matches = useMemo(
    () =>
      listings.filter((listing) => {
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
    [listings, search, activeCategory],
  );

  const { offers, premium, free } = useMemo(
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

  // Offers and premium listings: a card each. Premium cards carry the Call,
  // Website and Directions buttons; an offer card carries its offer instead.
  const section = (
    key: "offers" | "premium",
    title: string,
    items: typeof matches,
  ) =>
    items.length > 0 && (
      <View style={styles.section} onLayout={onSectionLayout(key)}>
        <View style={styles.sectionLabel}>
          {key === "offers" && (
            <Feather name="tag" size={15} color={theme.colors.green800} />
          )}
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.sectionCount}>{items.length}</Text>
        </View>
        <View style={styles.list}>
          {items.map((listing) => (
            <View key={listing.id} onLayout={onCardLayout(key, listing.id)}>
              <BusinessCard listing={listing} actions={key === "premium"} />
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
      <Text style={globalStyles.heading}>Local businesses</Text>

      {loading ? (
        <ActivityIndicator />
      ) : showError ? (
        <Text style={[globalStyles.body, styles.error]}>{error}</Text>
      ) : listings.length === 0 ? (
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Feather
              name="shopping-bag"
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

          {/* Only worth a row when there is a choice to make. One category
              means every chip but "All" selects everything anyway. */}
          {categories.length > 1 && (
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
              {[null, ...categories].map((option) => {
                const selected = activeCategory === option;
                return (
                  <Pressable
                    key={option ?? "all"}
                    onPress={() => setCategory(option)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.filter, selected && styles.filterOn]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        selected && styles.filterTextOn,
                      ]}
                    >
                      {option ?? "All"}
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
                  : `Nothing under ${activeCategory} just now`}
              </Text>
              {/* Says which filters it is about to drop, because clearing
                  both when only one was set reads as the screen forgetting
                  what you asked for. */}
              {search && activeCategory !== null && (
                <Text style={[globalStyles.body, styles.muted]}>
                  You are also only seeing {activeCategory}.
                </Text>
              )}
              <Pressable
                onPress={() => {
                  setQuery("");
                  setCategory(null);
                }}
              >
                <Text style={[globalStyles.body, globalStyles.bodyLink]}>
                  Show every business
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {section("offers", "Offers", offers)}
              {section("premium", "More local businesses", premium)}
              {free.length > 0 && (
                <View style={styles.section} onLayout={onSectionLayout("free")}>
                  <View style={styles.sectionLabel}>
                    <Text style={styles.sectionTitle}>Directory</Text>
                    <Text style={styles.sectionCount}>{free.length}</Text>
                  </View>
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
