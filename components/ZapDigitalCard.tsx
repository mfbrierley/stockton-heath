import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import ZapMark from "../assets/images/zap-mark.svg";

// Zap Digital, who made the app, in Zap's own light branding rather than the
// app's: white card, ink text, one orange accent, the Outfit typeface and
// Zap's mark exactly as supplied. Colours are from Zap's brand pack, so they
// are written here rather than added to the app's theme.
//
// Kept slim (Matt, 19 December 2026): one row, the mark in a tile as tall as
// the three lines beside it, and the website as a text link rather than a
// button, so it says everything the old, taller card did in under half the
// height.
//
// Not a listing and not a sponsor slot: it is always there, and it
// goes to Zap's website, not to a page in the app.
const ZAP = {
  orange: "#F96402",
  orangeTint: "#FFF1E6",
  ink: "#10171F",
  slate: "#4C5866",
};

// Tagged so Zap's Google Analytics can tell visits from the app apart.
const WEBSITE =
  "https://www.zap-digital.com/?utm_source=stockton-heath-app&utm_medium=app&utm_campaign=village-ad";

export default function ZapDigitalCard() {
  return (
    <Pressable
      onPress={() => void Linking.openURL(WEBSITE)}
      accessibilityRole="link"
      accessibilityLabel="This app was proudly made by Zap Digital, a local Stockton Heath business. Visit zap-digital.com"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.tile}>
        <ZapMark width={38} height={38} />
      </View>
      <View style={styles.text}>
        <Text style={styles.heading}>Proudly made by Zap Digital</Text>
        <Text style={styles.local}>A local Stockton Heath business</Text>
        {/* Underlined in orange with ink text: orange text on white is as
            faint as white on orange, which Zap's own rule rules out. */}
        <View style={styles.link}>
          <Text style={styles.linkText}>zap-digital.com</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 16,
  },
  pressed: {
    opacity: 0.9,
  },
  tile: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: ZAP.orangeTint,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    flex: 1,
  },
  heading: {
    fontFamily: "OutfitSemiBold",
    fontSize: 16,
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
  link: {
    alignSelf: "flex-start",
    borderBottomWidth: 2,
    borderBottomColor: ZAP.orange,
  },
  linkText: {
    fontFamily: "OutfitSemiBold",
    fontSize: 14,
    lineHeight: 17,
    color: ZAP.ink,
  },
});
