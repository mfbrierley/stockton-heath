import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import { BusinessListing, hasOffer } from "../app/types/businessListing";
import OfferPill from "./OfferPill";

// An icon for a business with no photo, by the category it is filed under.
// Anything not listed - a category added after this build - gets the pin.
const CATEGORY_ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  "Food & Drink": "coffee",
  "Hair & Beauty": "scissors",
  "Health & Wellbeing": "heart",
  "Home & Garden": "home",
  "Shopping & Gifts": "shopping-bag",
  "Professional Services": "briefcase",
  Motoring: "truck",
};

export const categoryIcon = (category: string): keyof typeof Feather.glyphMap =>
  CATEGORY_ICONS[category] ?? "map-pin";

// What the business is: "Restaurant". Not where - every business here is in
// or around Stockton Heath, so the village's name on every card says nothing.
// Falls back to the category, so the line is never empty.
export const metaLine = (listing: BusinessListing): string =>
  listing.businessType?.trim() || listing.category;

// The address as the business page shows it, without the village's name for
// the same reason: "33 London Road, Stockton Heath, WA4 6SG" reads
// "33 London Road, WA4 6SG", and an address of just "Stockton Heath" shows
// nothing. The Directions button still searches the whole of it.
export const streetAddress = (address: string): string =>
  address
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^stockton heath$/i.test(part))
    .join(", ");

// One business on the Businesses tab. Compact, so that a page with a handful
// of offers still reaches the listings without them below a long scroll:
// photo, name, what it is, one line of description, and the offer pill if
// there is one. Everything else is on the business's own page.
export default function BusinessCard({ listing }: { listing: BusinessListing }) {
  const description = listing.description.trim();

  return (
    <Pressable
      onPress={() => router.push(`/business/${listing.id}`)}
      accessibilityRole="button"
      accessibilityLabel={
        hasOffer(listing)
          ? `${listing.businessName}. Offer: ${listing.discountText}`
          : listing.businessName
      }
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {listing.imageUrl ? (
        <Image
          source={{ uri: listing.imageUrl }}
          style={styles.thumb}
          contentFit="cover"
          transition={200}
        />
      ) : (
        <View style={[styles.thumb, styles.placeholder]}>
          <Feather
            name={categoryIcon(listing.category)}
            size={28}
            color={theme.colors.green700}
          />
        </View>
      )}

      <View style={styles.main}>
        <Text style={styles.name} numberOfLines={2}>
          {listing.businessName}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {metaLine(listing)}
        </Text>
        {description.length > 0 && (
          <Text style={styles.blurb} numberOfLines={1}>
            {description}
          </Text>
        )}
        {hasOffer(listing) && (
          <View style={styles.pill}>
            <OfferPill text={listing.discountText} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 12,
  },
  pressed: {
    opacity: 0.85,
  },
  thumb: {
    width: 84,
    height: 84,
    borderRadius: 12,
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.green100,
  },
  main: {
    flex: 1,
    minWidth: 0,
    minHeight: 84,
    justifyContent: "center",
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
  blurb: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 19,
    color: theme.colors.neutral900,
  },
  pill: {
    marginTop: 6,
  },
});
