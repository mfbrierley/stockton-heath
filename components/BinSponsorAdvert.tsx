import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useRef } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import { findBusiness, isFree } from "../hooks/localBusinesses";
import { noteAdvertTap } from "../utils/usageStats";

// The bin collections sponsor, under the bin tiles on the Services tab: the
// most-used part of the app, sold as one advert. Martin Berry Opticians since
// December 2026, in the light, logo-only design they chose.
//
// Tapping it opens their own page in the app - their Premium listing on the
// Shop Local tab - found by their website, so nothing here has to know the
// listing's id and the owner can set the listing up whenever he likes. Until
// it is there (or if it ever goes free), their website opens instead.
//
// Changing sponsor is a change here and an app update: the advert is the
// business's own logo and words, laid out for them, not a listing.
//
// Seen (counted by the Services tab, which knows where the page is scrolled
// to) and tapped are counted under BIN_ADVERT for the sponsor's monthly
// report (utils/usageStats.ts). A new sponsor gets a new name, so its counts
// start from nothing.
export const BIN_ADVERT = "bins-martin-berry";
const SPONSOR = {
  name: "Martin Berry Opticians",
  tagline: "Your local eye care and eyewear experts.",
  button: "Book an eye test",
  website: "https://opticianwarrington.co.uk/",
  // Matched against the listing's website, with or without www.
  site: /^https?:\/\/(www\.)?opticianwarrington\.co\.uk(\/|$)/i,
};

// The logo is 414 x 184 (3x), drawn 138pt wide.
const LOGO_WIDTH = 138;
const LOGO_HEIGHT = Math.round((LOGO_WIDTH * 184) / 414);

export default function BinSponsorAdvert() {
  // A tap may have to fetch the businesses first; a second tap while it
  // does would open the page twice.
  const opening = useRef(false);

  const open = async () => {
    if (opening.current) return;
    opening.current = true;
    noteAdvertTap(BIN_ADVERT);
    try {
      const listing = await findBusiness(
        (candidate) =>
          !isFree(candidate) && SPONSOR.site.test(candidate.website ?? ""),
      );
      if (listing) {
        router.push(`/business/${listing.id}`);
        return;
      }
    } catch {
      // No connection to the backend: their website is still a good answer.
    } finally {
      opening.current = false;
    }
    void Linking.openURL(SPONSOR.website);
  };

  return (
    <Pressable
      onPress={() => void open()}
      accessibilityRole="button"
      accessibilityLabel={`Sponsored by ${SPONSOR.name}. ${SPONSOR.tagline} ${SPONSOR.button}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.left}>
        <Text style={styles.label}>Sponsored by</Text>
        <Image
          source={require("../assets/images/sponsors/martin-berry-logo.png")}
          style={styles.logo}
          contentFit="contain"
        />
        <View style={styles.button}>
          <Text style={styles.buttonText}>{SPONSOR.button}</Text>
          <Feather name="chevron-right" size={14} color={theme.colors.white} />
        </View>
      </View>
      <View style={styles.right}>
        <Text style={styles.tagline} numberOfLines={4} adjustsFontSizeToFit>
          {SPONSOR.tagline}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    height: 136,
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: "hidden",
  },
  pressed: {
    opacity: 0.85,
  },
  left: {
    width: 186,
    paddingTop: 13,
    paddingBottom: 14,
    paddingLeft: 15,
    alignItems: "flex-start",
  },
  label: {
    fontFamily: theme.fonts.body,
    fontSize: 10.5,
    lineHeight: 13,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: theme.colors.neutral1000,
  },
  logo: {
    width: LOGO_WIDTH,
    height: LOGO_HEIGHT,
    marginTop: 4,
    marginLeft: -2,
  },
  button: {
    marginTop: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: theme.colors.primary,
    borderRadius: 999,
    paddingVertical: 5,
    paddingLeft: 12,
    paddingRight: 9,
  },
  buttonText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 12.5,
    lineHeight: 16,
    color: theme.colors.white,
  },
  right: {
    flex: 1,
    justifyContent: "center",
    marginVertical: 16,
    marginRight: 16,
    paddingLeft: 16,
    borderLeftWidth: 1,
    borderLeftColor: "#E3E6E9",
  },
  tagline: {
    fontFamily: theme.fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: "#455561",
  },
});
