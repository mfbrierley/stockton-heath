import Feather from "@expo/vector-icons/Feather";
import { useIsFocused } from "@react-navigation/native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { globalStyles } from "../app/styles/globalStyles";
import { theme } from "../app/styles/theme";
import { BusinessListing, hasOffer } from "../app/types/businessListing";
import { isFree } from "../hooks/localBusinesses";
import { useLatestBusinesses } from "../hooks/useLocalBusinessesLive";
import { halfOnScreen, noteDiscountShown } from "../utils/usageStats";
import { categoryIcon, metaLine } from "./BusinessCard";
import OfferPill from "./OfferPill";

// Home's side padding. The row runs to both edges of the screen, so the next
// card slides in from the edge rather than from nowhere.
const PAGE_PADDING = 20;
const GAP = 12;

// How long Home is left to settle before counting what is on it. As it opens,
// the cards above are still arriving, and for a moment the offers sit further
// up the page than they end up.
const SETTLE_MS = 1000;

// The order is drawn at random each time the app starts, so no business is
// always the first one seen, and then kept, so the cards never swap places
// under someone's thumb.
const places = new Map<number, number>();
const placeOf = (id: number): number => {
  const place = places.get(id) ?? Math.random();
  places.set(id, place);
  return place;
};

const openShopLocal = () => router.push("/(tabs)/discounts");

function OfferCard({
  listing,
  width,
}: {
  listing: BusinessListing;
  width: number;
}) {
  const photo = { height: Math.min(220, Math.round(width * 0.54)) };
  return (
    <Pressable
      onPress={() => router.push(`/business/${listing.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${listing.businessName}. Offer: ${listing.discountText}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {listing.imageUrl ? (
        <Image
          source={{ uri: listing.imageUrl }}
          style={photo}
          contentFit="cover"
          transition={200}
        />
      ) : (
        <View style={[styles.placeholder, photo]}>
          <Feather
            name={categoryIcon(listing.category)}
            size={36}
            color={theme.colors.green700}
          />
        </View>
      )}
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={2}>
          {listing.businessName}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {metaLine(listing)}
        </Text>
        <View style={styles.pill}>
          <OfferPill text={listing.discountText} />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * Home's local offers, between the bridge card and the bins card: every
 * Premium business with an offer, and only those (Matt, 29 December 2026), as
 * a row of photo cards to swipe through. A card opens the business's page;
 * "See all" opens Shop Local. One offer is a single card the width of the
 * page, and with none the whole section is left out.
 *
 * `scrollY` and `pageHeight` say which part of Home is on screen, to count
 * each business seen here as it is on Shop Local (utils/usageStats.ts).
 */
export default function HomeOffersCard({
  scrollY,
  pageHeight,
}: {
  scrollY: Animated.Value;
  pageHeight: number;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const listings = useLatestBusinesses();
  const offers = useMemo(
    () =>
      listings
        .filter((listing) => !isFree(listing) && hasOffer(listing))
        .sort((a, b) => placeOf(a.id) - placeOf(b.id)),
    [listings],
  );

  // Narrow enough that the edge of the next card shows, which is what says
  // there is one.
  const pageWidth = screenWidth - 2 * PAGE_PADDING;
  const cardWidth =
    offers.length === 1 ? pageWidth : Math.min(300, Math.round(pageWidth * 0.78));
  const rowWidth = offers.length * (cardWidth + GAP) - GAP;
  const swipes = rowWidth > pageWidth;
  const [index, setIndex] = useState(0);

  // A card counts as seen when at least half of it is on screen both ways:
  // Home scrolled down to it, and the row swiped along to it.
  const isFocused = useIsFocused();
  const pageTop = useRef(0);
  const rowLeft = useRef(0);
  const section = useRef(0);
  const row = useRef({ y: 0, height: 0 });

  const countSeenCards = useCallback(() => {
    if (!isFocused) return;
    const { y, height } = row.current;
    if (!halfOnScreen(section.current + y, height, pageTop.current, pageHeight)) {
      return;
    }
    offers.forEach((listing, i) => {
      const left = PAGE_PADDING + i * (cardWidth + GAP);
      if (halfOnScreen(left, cardWidth, rowLeft.current, screenWidth)) {
        noteDiscountShown(listing.id);
      }
    });
  }, [isFocused, offers, cardWidth, pageHeight, screenWidth]);

  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const countOnceSettled = useCallback(() => {
    clearTimeout(settling.current);
    settling.current = setTimeout(countSeenCards, SETTLE_MS);
  }, [countSeenCards]);

  // Scrolling counts at once; opening Home, a change of offers or a change of
  // layout, once it has settled.
  useEffect(() => {
    countOnceSettled();
    const listener = scrollY.addListener(({ value }) => {
      pageTop.current = value;
      countSeenCards();
    });
    return () => {
      clearTimeout(settling.current);
      scrollY.removeListener(listener);
    };
  }, [scrollY, countSeenCards, countOnceSettled]);

  // Back from the background is a new visit, and whatever is on screen is
  // seen again in it.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") countOnceSettled();
    });
    return () => subscription.remove();
  }, [countOnceSettled]);

  if (offers.length === 0) return null;

  return (
    <View
      style={styles.section}
      onLayout={(event) => {
        section.current = event.nativeEvent.layout.y;
        countOnceSettled();
      }}
    >
      <View style={styles.header}>
        <Text style={globalStyles.heading}>Local offers</Text>
        <Pressable
          onPress={openShopLocal}
          accessibilityRole="button"
          accessibilityLabel="See all on Shop Local"
          hitSlop={12}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text style={styles.seeAll}>See all</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        scrollEnabled={swipes}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToOffsets={offers.map((_, i) => i * (cardWidth + GAP))}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          row.current = { y, height };
          countOnceSettled();
        }}
        onScroll={(event) => {
          const { contentOffset, contentSize, layoutMeasurement } =
            event.nativeEvent;
          rowLeft.current = contentOffset.x;
          countSeenCards();
          // The last card stops at the right-hand edge, short of its own
          // place, so the dots go by how far along the row it is.
          const furthest = contentSize.width - layoutMeasurement.width;
          if (furthest <= 0) return;
          const along = Math.min(Math.max(contentOffset.x / furthest, 0), 1);
          setIndex(Math.round(along * (offers.length - 1)));
        }}
        scrollEventThrottle={32}
        style={styles.row}
        contentContainerStyle={styles.rowContent}
      >
        {offers.map((listing) => (
          <View key={listing.id} style={{ width: cardWidth }}>
            <OfferCard listing={listing} width={cardWidth} />
          </View>
        ))}
      </ScrollView>

      {swipes && (
        <View style={styles.dots}>
          {offers.map((listing, i) => (
            <View
              key={listing.id}
              style={[
                styles.dot,
                i === Math.min(index, offers.length - 1) && styles.dotOn,
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // On top of the 16 pt between Home's cards: a section with a heading has 32.
  section: {
    marginVertical: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 16,
  },
  seeAll: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.green800,
  },
  row: {
    marginHorizontal: -PAGE_PADDING,
  },
  rowContent: {
    paddingHorizontal: PAGE_PADDING,
    gap: GAP,
  },
  // Fills its place in the row, so every card is as tall as the one with the
  // longest offer.
  card: {
    flexGrow: 1,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: "hidden",
  },
  pressed: {
    opacity: 0.85,
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.green100,
  },
  words: {
    paddingTop: 12,
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 2,
  },
  name: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 16,
    lineHeight: 21,
    color: theme.colors.green1000,
  },
  meta: {
    fontFamily: theme.fonts.body,
    fontSize: 13.5,
    lineHeight: 18,
    color: theme.colors.neutral800,
  },
  pill: {
    marginTop: 8,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.colors.neutral300,
  },
  dotOn: {
    backgroundColor: theme.colors.green800,
  },
});
