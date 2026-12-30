import { theme } from "@/app/styles/theme";
import { useBridgeAlerts } from "@/hooks/useBridgeAlerts";
import { minutesLeftText, useBridgeStatus } from "@/hooks/useBridgeStatus";
import { lastClosureText } from "@/utils/bridgeAlerts";
import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Button from "./Button";
import { homeCardStyles } from "./HomeBinsCard";

/**
 * The bridge, down the right of the card and fading into it behind the words
 * (Matt picked this layout, 30 December 2026). The photo is cut from the one
 * on the bridge page, Manchester_Ship_Canal-HD.jpg, and hangs from the top so
 * the button covers the water rather than the bridge.
 */
function FadedPhoto({ closing = false }: { closing?: boolean }) {
  return (
    <View style={styles.photo} pointerEvents="none">
      <Image
        source={require("../assets/images/swing-bridge-card.jpg")}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="top"
      />
      <LinearGradient
        colors={closing ? FADE_TO_GREEN : FADE_TO_WHITE}
        locations={[0, 0.24, 0.6]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

// The card's own colour, then the same colour clear: white, or `primary`.
const FADE_TO_WHITE = [
  "rgb(255, 255, 255)",
  "rgba(255, 255, 255, 0.86)",
  "rgba(255, 255, 255, 0)",
] as const;
const FADE_TO_GREEN = [
  "rgb(27, 67, 50)",
  "rgba(27, 67, 50, 0.86)",
  "rgba(27, 67, 50, 0)",
] as const;

const openBridge = () => router.push("/bridge");

/**
 * Home's swing bridge card, under the Zap Digital card: when the bridges last
 * swung and, until alerts are on, a button that turns them on there and
 * then. While a closure is under way (known from the alert that arrived on
 * this phone, as on the bridge page) the card turns dark green and says so.
 * Tapping the card opens the bridge page.
 */
export default function HomeBridgeCard() {
  const alerts = useBridgeAlerts();
  const { lastClosure, closing } = useBridgeStatus();

  if (closing) {
    return (
      <Pressable
        onPress={openBridge}
        accessibilityRole="button"
        accessibilityHint="Opens the swing bridge page"
        style={({ pressed }) => [
          styles.card,
          styles.cardClosing,
          pressed && styles.pressed,
        ]}
      >
        <FadedPhoto closing />
        <View style={styles.words}>
          <Text style={[styles.label, { color: theme.colors.green300 }]}>
            Swing bridges
          </Text>
          <Text style={[styles.headline, { color: theme.colors.white }]}>
            {closing.firstBridge
              ? `Closing now, ${closing.firstBridge} first`
              : "Closing now"}
          </Text>
          <Text style={styles.closingBody}>
            {minutesLeftText(closing.minutesLeft)}
          </Text>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={openBridge}
      accessibilityRole="button"
      accessibilityHint="Opens the swing bridge page"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <FadedPhoto />
      <View style={styles.words}>
        <Text style={styles.label}>Swing bridges</Text>
        <Text style={styles.headline}>
          {lastClosure
            ? lastClosureText(lastClosure)
            : "Chester Road, London Road and Knutsford Road"}
        </Text>
        {alerts.enabled && (
          <View style={styles.alertsOn}>
            <Feather name="bell" size={18} color={theme.colors.green800} />
            <Text style={styles.footerText}>Alerts are on</Text>
          </View>
        )}
      </View>

      {alerts.enabled === false && (
        <Button
          variant="primary"
          width="full"
          icon={<Feather name="bell" size={19} color={theme.colors.white} />}
          onPress={() => void alerts.enable()}
          loading={alerts.loading}
          style={styles.button}
        >
          {alerts.permissionDenied
            ? "Turn on in Settings"
            : "Alert me before they close"}
        </Button>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ...homeCardStyles,
  card: {
    ...homeCardStyles.card,
    overflow: "hidden",
    minHeight: 140,
    justifyContent: "center",
  },
  cardClosing: {
    backgroundColor: theme.colors.primary,
  },
  photo: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: "64%",
  },
  // Kept to the left of the bridge.
  words: {
    width: "55%",
  },
  alertsOn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  headline: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 16,
    lineHeight: 22,
    color: theme.colors.primary,
    marginTop: 2,
  },
  closingBody: {
    fontFamily: theme.fonts.body,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.green200,
    marginTop: 2,
  },
});
