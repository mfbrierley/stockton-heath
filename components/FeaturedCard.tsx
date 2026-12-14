import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import { BusinessListing, hasOffer } from "../app/types/businessListing";
import OfferPill from "./OfferPill";

// The Featured spot's gold, used nowhere else so it reads as the paid-for
// place at the top rather than another kind of card.
const GOLD_EDGE = "#E2C48F";
const GOLD_TAG = "#FFF6E6";
const GOLD_TEXT = "#8A6531";

// The single Featured business, at the top of the Businesses tab with a gold
// edge.
//
// Across the top is the business's own banner if it gave one (so it can put
// its branding there), otherwise its photo. Under the name is its tagline: a
// line of plain text the business writes for this card.
export default function FeaturedCard({ listing }: { listing: BusinessListing }) {
  const banner = listing.featuredImageUrl || listing.imageUrl;
  const tagline = listing.tagline?.trim() || listing.businessType?.trim() || "";

  return (
    <Pressable
      onPress={() => router.push(`/business/${listing.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`Featured: ${listing.businessName}${
        tagline ? `. ${tagline}` : ""
      }${hasOffer(listing) ? `. Offer: ${listing.discountText}` : ""}`}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.banner}>
        {banner ? (
          <Image
            source={{ uri: banner }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.plainBanner]}>
            <Text style={styles.plainBannerText} numberOfLines={1}>
              {listing.businessName}
            </Text>
          </View>
        )}
        <View style={styles.tag}>
          <Feather name="star" size={11} color={GOLD_TEXT} />
          <Text style={styles.tagText}>Featured</Text>
        </View>
      </View>

      <View style={styles.body}>
        <Text style={styles.name}>{listing.businessName}</Text>
        {tagline.length > 0 && <Text style={styles.tagline}>{tagline}</Text>}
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
    backgroundColor: theme.colors.white,
    overflow: "hidden",
    borderRadius: 18,
    borderWidth: 2,
    borderColor: GOLD_EDGE,
  },
  pressed: {
    opacity: 0.9,
  },
  banner: {
    height: 112,
    backgroundColor: theme.colors.green800,
  },
  plainBanner: {
    alignItems: "flex-start",
    justifyContent: "flex-end",
    padding: 16,
  },
  plainBannerText: {
    fontFamily: theme.fonts.headingBold,
    fontSize: 20,
    color: theme.colors.white,
  },
  tag: {
    position: "absolute",
    top: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: GOLD_TAG,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  tagText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 11,
    lineHeight: 15,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: GOLD_TEXT,
  },
  body: {
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 2,
  },
  name: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 18,
    lineHeight: 24,
    color: theme.colors.green1000,
  },
  tagline: {
    fontFamily: theme.fonts.body,
    fontSize: 13.5,
    lineHeight: 18,
    color: theme.colors.neutral800,
  },
  pill: {
    marginTop: 6,
  },
});
