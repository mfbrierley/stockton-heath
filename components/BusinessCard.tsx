import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import { type ListingAction, noteListingAction } from "../utils/usageStats";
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

// Call, Website and Directions on the card itself, so a premium listing can
// be acted on without opening its page. Each shows only when the business
// gave it. Directions searches the whole address, village included. Each tap
// is counted for the business's monthly report (utils/usageStats.ts).
function Actions({ listing }: { listing: BusinessListing }) {
  const actions: {
    key: ListingAction;
    label: string;
    icon: keyof typeof Feather.glyphMap;
    url: string;
  }[] = [];
  const phone = listing.phone?.trim();
  const website = listing.website?.trim();
  const address = listing.address?.trim();
  if (phone)
    actions.push({
      key: "call",
      label: "Call",
      icon: "phone",
      url: `tel:${phone.replace(/\s/g, "")}`,
    });
  if (website)
    actions.push({
      key: "website",
      label: "Website",
      icon: "globe",
      url: website,
    });
  if (address)
    actions.push({
      key: "directions",
      label: "Directions",
      icon: "map-pin",
      url: `https://maps.google.com/?q=${encodeURIComponent(`${listing.businessName}, ${address}, Stockton Heath`)}`,
    });
  if (actions.length === 0) return null;
  return (
    <View style={styles.actions}>
      {actions.map((action) => (
        <Pressable
          key={action.key}
          onPress={() => {
            noteListingAction(listing.id, action.key);
            void Linking.openURL(action.url);
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Feather name={action.icon} size={14} color={theme.colors.green800} />
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// One Premium business on the Shop Local tab. Compact, so the page reaches
// the free listings without a long scroll: photo, name, what it is, one line of
// description, the offer pill if there is one, and the buttons. Everything
// else is on the business's own page.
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
      <View style={styles.row}>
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
      </View>
      <Actions listing={listing} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 12,
    gap: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  action: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.green100,
  },
  actionText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: theme.colors.green1000,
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
