import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import BackHeader from "../../components/BackHeader";
import { metaLine } from "../../components/BusinessCard";
import {
  cachedBusiness,
  fetchLocalBusinesses,
} from "../../hooks/localBusinesses";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";
import { BusinessListing, hasOffer } from "../types/businessListing";

// A map search for the business by name and address, in the phone's own maps
// app. A search rather than coordinates: businesses type an address, not a
// pin, and the maps app is better at turning one into the other than we are.
const directionsUrl = (listing: BusinessListing): string => {
  const query = encodeURIComponent(
    `${listing.businessName}, ${listing.address ?? ""}`,
  );
  return Platform.OS === "ios"
    ? `https://maps.apple.com/?q=${query}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;
};

type Action = {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  url: string;
};

// One business's own page: the offer in full, ways to get in touch, and the
// whole description. Opened from its card on the Businesses tab, or from the
// Local spotlight on Home.
export default function Business() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listingId = Number(id);

  // Usually already on screen a moment ago, so shown at once. A deep link
  // straight here has nothing cached, and fetches the page to find it.
  const [listing, setListing] = useState<BusinessListing | null>(() =>
    cachedBusiness(listingId),
  );
  const [state, setState] = useState<"ready" | "loading" | "missing">(
    listing ? "ready" : "loading",
  );

  useEffect(() => {
    if (listing) return;
    let current = true;
    fetchLocalBusinesses()
      .then(() => {
        if (!current) return;
        const found = cachedBusiness(listingId);
        setListing(found);
        setState(found ? "ready" : "missing");
      })
      .catch(() => {
        if (current) setState("missing");
      });
    return () => {
      current = false;
    };
  }, [listing, listingId]);

  if (!listing) {
    return (
      <View style={styles.screen}>
        <BackHeader />
        <View style={styles.content}>
          {state === "loading" ? (
            <ActivityIndicator />
          ) : (
            <Text style={globalStyles.body}>
              This business isn&apos;t listed at the moment.
            </Text>
          )}
        </View>
      </View>
    );
  }

  const photo = listing.imageUrl || listing.featuredImageUrl;
  const description = listing.description.trim();
  const phone = listing.phone?.trim() ?? "";
  const website = listing.website?.trim() ?? "";
  const address = listing.address?.trim() ?? "";
  const actions: Action[] = [];
  if (phone) {
    actions.push({
      icon: "phone",
      label: "Call",
      url: `tel:${phone.replace(/[^0-9+]/g, "")}`,
    });
  }
  if (website) actions.push({ icon: "globe", label: "Website", url: website });
  if (address) {
    actions.push({
      icon: "map-pin",
      label: "Directions",
      url: directionsUrl(listing),
    });
  }

  return (
    <View style={styles.screen}>
      <BackHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
      >
        {photo && (
          <Image
            source={{ uri: photo }}
            style={[styles.photo, !listing.imageUrl && styles.banner]}
            contentFit="cover"
            transition={200}
          />
        )}

        <View>
          <Text style={[globalStyles.heading, globalStyles.headingBold]}>
            {listing.businessName}
          </Text>
          <Text style={[globalStyles.body, globalStyles.bodyMuted, styles.meta]}>
            {metaLine(listing)}
          </Text>
        </View>

        {hasOffer(listing) && (
          <View style={styles.offer}>
            <Feather
              name="tag"
              size={20}
              color={theme.colors.green800}
              style={styles.offerIcon}
            />
            <View style={styles.offerBody}>
              <Text style={styles.offerLabel}>Offer</Text>
              <Text style={styles.offerText}>{listing.discountText}</Text>
              <Text style={styles.offerNote}>
                Show this in the app when you pay.
              </Text>
            </View>
          </View>
        )}

        {actions.length > 0 && (
          <View style={styles.actions}>
            {actions.map((action) => (
              <Pressable
                key={action.label}
                onPress={() => void Linking.openURL(action.url)}
                accessibilityRole="link"
                accessibilityLabel={`${action.label} ${listing.businessName}`}
                style={({ pressed }) => [
                  styles.action,
                  pressed && styles.pressed,
                ]}
              >
                <Feather
                  name={action.icon}
                  size={20}
                  color={theme.colors.green800}
                />
                <Text style={styles.actionText}>{action.label}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {description.length > 0 && (
          <Text style={styles.description}>{description}</Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.neutral200,
  },
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  photo: {
    width: "100%",
    height: 200,
    borderRadius: 16,
  },
  // A Featured banner is wide; shown at its own shape rather than cropped.
  banner: {
    height: undefined,
    aspectRatio: 3.2,
  },
  meta: {
    marginTop: 4,
  },
  offer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: theme.colors.green100,
    borderWidth: 1,
    borderColor: theme.colors.green200,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  offerIcon: {
    marginTop: 2,
  },
  offerBody: {
    flex: 1,
    gap: 2,
  },
  offerLabel: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: theme.colors.green700,
  },
  offerText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 17,
    lineHeight: 23,
    color: theme.colors.green1000,
  },
  offerNote: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.neutral800,
    marginTop: 2,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  action: {
    flex: 1,
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    paddingVertical: 12,
  },
  pressed: {
    opacity: 0.8,
  },
  actionText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13,
    lineHeight: 17,
    color: theme.colors.green800,
  },
  description: {
    fontFamily: theme.fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: theme.colors.neutral1000,
  },
});
