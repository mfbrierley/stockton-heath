import { theme } from "@/app/styles/theme";
import { useBridgeAlerts } from "@/hooks/useBridgeAlerts";
import { minutesLeftText, useBridgeStatus } from "@/hooks/useBridgeStatus";
import { lastClosureText } from "@/utils/bridgeAlerts";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Button from "./Button";
import { homeCardStyles } from "./HomeBinsCard";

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
        <View style={styles.top}>
          <View style={[styles.tile, styles.tileClosing]}>
            <MaterialCommunityIcons
              name="bridge"
              size={32}
              color={theme.colors.white}
            />
          </View>
          <View style={styles.topText}>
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
          <Feather
            name="chevron-right"
            size={20}
            color={theme.colors.green400}
          />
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
      <View style={styles.top}>
        <View style={styles.tile}>
          <MaterialCommunityIcons
            name="bridge"
            size={32}
            color={theme.colors.green800}
          />
        </View>
        <View style={styles.topText}>
          <Text style={styles.label}>Swing bridges</Text>
          <Text style={styles.headline}>
            {lastClosure
              ? lastClosureText(lastClosure)
              : "Chester Road, London Road and Knutsford Road"}
          </Text>
        </View>
      </View>

      {alerts.enabled === null ? null : alerts.enabled ? (
        <View style={styles.footer}>
          <Feather name="bell" size={18} color={theme.colors.green800} />
          <Text style={styles.footerText}>Alerts are on</Text>
        </View>
      ) : (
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
  cardClosing: {
    backgroundColor: theme.colors.primary,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  topText: {
    flex: 1,
  },
  tileClosing: {
    backgroundColor: "rgba(255, 255, 255, 0.12)",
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
