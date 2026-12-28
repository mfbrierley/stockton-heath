import { ACTIVE_CLOSURE_KEY } from "@/app/_layout";
import { parseTwitterDate } from "@/utils/bridgeAlerts";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";

type ActiveClosure = {
  firstBridge: string | null;
  expiresAt: number;
};

/**
 * The swing bridges at a glance, for Home's bridge card and the Village tab:
 * when they last closed and, while a closure is under way (known from the
 * alert that arrived on this phone, as on the bridge page), the minutes left.
 */
export function useBridgeStatus() {
  const [lastClosure, setLastClosure] = useState<Date | null>(null);
  const [activeClosure, setActiveClosure] = useState<ActiveClosure | null>(
    null,
  );
  const [now, setNow] = useState(() => Date.now());

  // The latest alert, fetched each time the screen comes into view.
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
        .catch((error) => console.error("Bridge status:", error));
      return () => {
        live = false;
      };
    }, []),
  );

  // A closure under way, checked every 30 seconds like the bridge page, which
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
      setNow(Date.now());
    };
    void check();
    const interval = setInterval(() => void check(), 30_000);
    return () => clearInterval(interval);
  }, []);

  const minutesLeft = activeClosure
    ? Math.ceil((activeClosure.expiresAt - now) / 60_000)
    : 0;

  return {
    lastClosure,
    closing:
      activeClosure && minutesLeft > 0
        ? { firstBridge: activeClosure.firstBridge, minutesLeft }
        : null,
  };
}

/** "About 12 minutes left". */
export const minutesLeftText = (minutes: number) =>
  `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} left`;
