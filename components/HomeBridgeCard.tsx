import { ACTIVE_CLOSURE_KEY } from "@/app/_layout";
import { theme } from "@/app/styles/theme";
import { useBridgeAlerts } from "@/hooks/useBridgeAlerts";
import { lastClosureText, parseTwitterDate } from "@/utils/bridgeAlerts";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Button from "./Button";
import { homeCardStyles } from "./HomeBinsCard";

type ActiveClosure = {
  firstBridge: string | null;
  expiresAt: number;
};

const openBridge = () => router.push("/(tabs)/bridge");

/**
 * Home's swing bridge card, under the bins card: when the bridges last
 * swung and, until alerts are on, a button that turns them on there and
 * then. While a closure is under way (known from the alert that arrived on
 * this phone, as on the Bridge tab) the card turns dark green and says so.
 * Tapping the card opens the Bridge tab.
 */
export default function HomeBridgeCard() {
  const alerts = useBridgeAlerts();
  const [lastClosure, setLastClosure] = useState<Date | null>(null);
  const [activeClosure, setActiveClosure] = useState<ActiveClosure | null>(
    null,
  );
  const [, setTick] = useState(0);

  // The latest alert, fetched each time Home comes into view.
  useFocusEffect(
    useCallback(() => {
      const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
      if (!backendUrl) return;
      let live = true;
      fetch(`${backendUrl}/bridge-alerts/latest`)
        .then((res) => res.json())
        .then((data) => {
          const postedAt = data?.latestAlert?.postedAt;
          if (live && postedAt) setLastClosure(parseTwitterDate(postedAt));
        })
        .catch((error) => console.error("Home bridge card:", error));
      return () => {
        live = false;
      };
    }, []),
  );

  // A closure under way, checked every 30 seconds like the Bridge tab, which
  // also keeps the minutes left counting down.
  useEffect(() => {
    const check = async () => {
      try {
        const stored = await AsyncStorage.getItem(ACTIVE_CLOSURE_KEY);
        const parsed: ActiveClosure | null = stored ? JSON.parse(stored) : null;
        setActiveClosure(
          parsed && parsed.expiresAt > Date.now() ? parsed : null,
        );
      } catch {
        setActiveClosure(null);
      }
      setTick((n) => n + 1);
    };
    void check();
    const interval = setInterval(() => void check(), 30_000);
    return () => clearInterval(interval);
  }, []);

  const minutesLeft = activeClosure
    ? Math.ceil((activeClosure.expiresAt - Date.now()) / 60_000)
    : 0;

  if (activeClosure && minutesLeft > 0) {
    return (
      <Pressable
        onPress={openBridge}
        accessibilityRole="button"
        accessibilityHint="Opens the Bridge tab"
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
              size={24}
              color={theme.colors.white}
            />
          </View>
          <View style={styles.topText}>
            <Text style={[styles.label, { color: theme.colors.green300 }]}>
              Swing bridges
            </Text>
            <Text style={[styles.headline, { color: theme.colors.white }]}>
              {activeClosure.firstBridge
                ? `Closing now, ${activeClosure.firstBridge} first`
                : "Closing now"}
            </Text>
            <Text style={styles.closingBody}>
              About {minutesLeft} {minutesLeft === 1 ? "minute" : "minutes"}{" "}
              left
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
      accessibilityHint="Opens the Bridge tab"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <View style={styles.tile}>
          <MaterialCommunityIcons
            name="bridge"
            size={24}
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
  tile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.colors.green100,
    alignItems: "center",
    justifyContent: "center",
  },
  tileClosing: {
    backgroundColor: "rgba(255, 255, 255, 0.12)",
  },
  label: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 18,
    color: theme.colors.neutral700,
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
