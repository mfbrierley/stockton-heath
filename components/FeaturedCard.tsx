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

// The single Featured business, drawn two ways:
//
// - "featured": at the top of the Businesses tab, with the gold edge.
// - "spotlight": on Home, as the Local spotlight - about half the height of
//   the old discounts card, with the name and tagline on one line.
//
// Across the top is the business's own banner if it gave one (so it can put
// its branding there), otherwise its photo. Under the name is its tagline: a
// line of plain text the business writes for this card.
export default function FeaturedCard({
  listing,
  variant = "featured",
}: {
  listing: BusinessListing;
  variant?: "featured" | "spotlight";
}) {
  const spotlight = variant === "spotlight";
  const banner = listing.featuredImageUrl || listing.imageUrl;
  const tagline = listing.tagline?.trim() || listing.businessType?.trim() || "";
  const label = spotlight ? "Local spotlight" : "Featured";

  return (
    <Pressable
      onPress={() => router.push(`/business/${listing.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${listing.businessName}${
        tagline ? `. ${tagline}` : ""
      }${hasOffer(listing) ? `. Offer: ${listing.discountText}` : ""}`}
      style={({ pressed }) => [
        styles.card,
        !spotlight && styles.featuredEdge,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.banner, spotlight && styles.bannerSpotlight]}>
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
        <View style={[styles.tag, spotlight && styles.tagSpotlight]}>
          <Feather name="star" size={11} color={GOLD_TEXT} />
          <Text style={styles.tagText}>{label}</Text>
        </View>
      </View>

      {spotlight ? (
        <View style={styles.spotBody}>
          <View style={styles.spotRow}>
            <Text style={styles.spotName} numberOfLines={1}>
              {listing.businessName}
            </Text>
            {tagline.length > 0 && (
              <Text style={styles.spotTagline} numberOfLines={1}>
                {tagline}
              </Text>
            )}
            <Feather
              name="chevron-right"
              size={18}
              color={theme.colors.green800}
              style={styles.chevron}
            />
          </View>
          {hasOffer(listing) && <OfferPill text={listing.discountText} />}
        </View>
      ) : (
        <View style={styles.body}>
          <Text style={styles.name}>{listing.businessName}</Text>
          {tagline.length > 0 && <Text style={styles.tagline}>{tagline}</Text>}
          {hasOffer(listing) && (
            <View style={styles.pill}>
              <OfferPill text={listing.discountText} />
            </View>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: "hidden",
  },
  featuredEdge: {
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
  // Shorter on Home, cropped from the middle of the same picture - which is
  // why the portal asks for nothing important near its top and bottom edges.
  bannerSpotlight: {
    height: 90,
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
  tagSpotlight: {
    top: 9,
    right: 10,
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
  spotBody: {
    paddingTop: 9,
    paddingHorizontal: 14,
    paddingBottom: 11,
    gap: 6,
  },
  spotRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  spotName: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 16,
    lineHeight: 21,
    color: theme.colors.green1000,
    flexShrink: 0,
    maxWidth: "60%",
  },
  spotTagline: {
    flex: 1,
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 17,
    color: theme.colors.neutral800,
  },
  chevron: {
    alignSelf: "center",
    marginLeft: "auto",
  },
});
