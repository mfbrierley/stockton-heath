import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import ZapLogo from "../assets/images/zap-digital-logo.svg";
import ZapMark from "../assets/images/zap-mark.svg";

// Zap Digital, who made the app, in Zap's own light branding rather than the
// app's: white card, ink text, one orange accent, the Outfit typeface and the
// logo exactly as supplied (orange mark, ink wordmark). Colours are from Zap's
// brand pack, so they are written here rather than added to the app's theme.
//
// Not a listing and not a sponsor slot: it is always there, and it
// goes to Zap's website, not to a page in the app.
const ZAP = {
  orange: "#F96402",
  ink: "#10171F",
  slate: "#4C5866",
  onOrange: "#000000",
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
      {/* The mark, large and cropped off the corner, as Zap's own banners
          use it. Decoration only. */}
      <View style={styles.mark} pointerEvents="none">
        <ZapMark width={150} height={150} />
      </View>
      <ZapLogo width={109} height={19} />
      <Text style={styles.heading}>
        This app was proudly made by Zap Digital.
      </Text>
      <Text style={styles.services}>A local Stockton Heath business</Text>
      <View style={styles.button}>
        <Text style={styles.buttonText}>Visit zap-digital.com</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    overflow: "hidden",
  },
  pressed: {
    opacity: 0.9,
  },
  mark: {
    position: "absolute",
    right: -48,
    bottom: -52,
  },
  heading: {
    marginTop: 14,
    maxWidth: 240,
    fontFamily: "OutfitSemiBold",
    fontSize: 19,
    lineHeight: 23,
    letterSpacing: -0.3,
    color: ZAP.ink,
  },
  services: {
    marginTop: 4,
    fontFamily: "Outfit",
    fontSize: 15,
    lineHeight: 20,
    color: ZAP.slate,
  },
  // Zap's primary button: orange, with black text (white on orange is too
  // faint to read, by Zap's own rule).
  button: {
    marginTop: 14,
    alignSelf: "flex-start",
    backgroundColor: ZAP.orange,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  buttonText: {
    fontFamily: "OutfitSemiBold",
    fontSize: 14,
    lineHeight: 18,
    color: ZAP.onOrange,
  },
});
