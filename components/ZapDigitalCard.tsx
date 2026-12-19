import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import ZapLogo from "../assets/images/zap-digital-logo.svg";

// Zap Digital, who made the app, in Zap's own light branding rather than the
// app's: white card, ink text, one orange accent, the Outfit typeface and the
// logo exactly as supplied (orange mark, ink wordmark). Colours are from Zap's
// brand pack, so they are written here rather than added to the app's theme.
//
// Kept slim (Matt, 19 December 2026): the logo and the website share the top
// row, and the website is a text link rather than a button, so the card says
// everything the old, taller one did in about half the height. The logo is
// always the full one, never the mark on its own (Matt).
//
// Not a listing and not a sponsor slot: it is always there, and it
// goes to Zap's website, not to a page in the app.
const ZAP = {
  orange: "#F96402",
  ink: "#10171F",
  slate: "#4C5866",
};

// Tagged so Zap's Google Analytics can tell visits from the app apart.
const WEBSITE =
  "https://www.zap-digital.com/?utm_source=stockton-heath-app&utm_medium=app&utm_campaign=village-ad";

// The logo file is 518 x 90.
const LOGO_HEIGHT = 23;
const LOGO_WIDTH = Math.round((LOGO_HEIGHT * 518) / 90);

export default function ZapDigitalCard() {
  return (
    <Pressable
      onPress={() => void Linking.openURL(WEBSITE)}
      accessibilityRole="link"
      accessibilityLabel="This app was proudly made by Zap Digital, a local Stockton Heath business. Visit zap-digital.com"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <ZapLogo width={LOGO_WIDTH} height={LOGO_HEIGHT} />
        {/* Underlined in orange with ink text: orange text on white is as
            faint as white on orange, which Zap's own rule rules out. */}
        <View style={styles.link}>
          <Text style={styles.linkText}>zap-digital.com</Text>
        </View>
      </View>
      <Text style={styles.heading}>
        This app was proudly made by Zap Digital.
      </Text>
      <Text style={styles.local}>A local Stockton Heath business</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  pressed: {
    opacity: 0.9,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  link: {
    borderBottomWidth: 2,
    borderBottomColor: ZAP.orange,
  },
  linkText: {
    fontFamily: "OutfitSemiBold",
    fontSize: 14,
    lineHeight: 17,
    color: ZAP.ink,
  },
  heading: {
    fontFamily: "OutfitSemiBold",
    fontSize: 15,
    lineHeight: 19,
    letterSpacing: -0.2,
    color: ZAP.ink,
  },
  local: {
    fontFamily: "Outfit",
    fontSize: 14,
    lineHeight: 17,
    color: ZAP.slate,
  },
});
