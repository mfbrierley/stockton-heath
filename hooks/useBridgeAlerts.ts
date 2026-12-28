import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useEffect, useSyncExternalStore } from "react";
import { Alert, AppState, Linking } from "react-native";
import { registerForPushNotifications } from "./usePushNotifications";

/**
 * Swing bridge alerts: a push when the council's feed says a bridge is about
 * to swing. They can be turned on from Home's bridge card, the bridge page or
 * Settings, so all three read this one store and stay in step.
 */
const BRIDGE_NOTIFICATIONS_KEY = "bridgeNotificationsEnabled";

type SubscribeOutcome =
  | "success"
  | "permission-denied"
  // The phone could not get a push token. Nothing the user does will fix it.
  | "registration-failed"
  // We got a token but couldn't hand it to the backend - worth retrying.
  | "error";

type State = {
  /** null until the saved choice and the permission have been read. */
  enabled: boolean | null;
  /** Notifications are refused for the app: the button opens Settings. */
  permissionDenied: boolean;
  loading: boolean;
};

let state: State = { enabled: null, permissionDenied: false, loading: false };
const listeners = new Set<() => void>();

const setState = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => state;

const registerAndSubscribe = async (): Promise<SubscribeOutcome> => {
  const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!backendUrl) return "error";

  const { granted, token } = await registerForPushNotifications();
  if (!granted) return "permission-denied";
  if (!token) return "registration-failed";

  try {
    const response = await fetch(`${backendUrl}/bridge-subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    return response.ok ? "success" : "error";
  } catch (error) {
    console.error("Failed to register bridge subscription:", error);
    return "error";
  }
};

/**
 * Reads the saved choice and the permission. When the alerts are on and
 * allowed, it also sends the token again in case it has rotated: at launch
 * and each time the app comes back to the front.
 */
const check = async (): Promise<void> => {
  const { status } = await Notifications.getPermissionsAsync();
  const stored = await AsyncStorage.getItem(BRIDGE_NOTIFICATIONS_KEY);
  const isSubscribed = stored === "true";
  setState({
    permissionDenied: status === "denied",
    enabled: isSubscribed && status === "granted",
  });
  if (isSubscribed && status === "granted") void registerAndSubscribe();
};

let started = false;
const start = () => {
  if (started) return;
  started = true;
  void check();
  let current = AppState.currentState;
  AppState.addEventListener("change", (next) => {
    if (current.match(/inactive|background/) && next === "active") {
      void check();
    }
    current = next;
  });
};

// So turning them straight back on waits for the last "off" to finish, and
// can't be undone by it.
let turningOff: Promise<void> = Promise.resolve();

const enable = async (): Promise<void> => {
  if (state.permissionDenied) {
    await Linking.openSettings();
    return;
  }
  setState({ loading: true });
  try {
    await turningOff;
    const outcome = await registerAndSubscribe();
    if (outcome === "success") {
      await AsyncStorage.setItem(BRIDGE_NOTIFICATIONS_KEY, "true");
      setState({ enabled: true });
    } else if (outcome === "permission-denied") {
      setState({ permissionDenied: true });
    } else if (outcome === "registration-failed") {
      Alert.alert(
        "Couldn't enable notifications",
        "This phone couldn't register for notifications. That's a fault at our end, not yours - please try again after the next app update.",
      );
    } else {
      Alert.alert(
        "Couldn't enable notifications",
        "Something went wrong. Please check your connection and try again.",
      );
    }
  } finally {
    setState({ loading: false });
  }
};

const turnOff = async (): Promise<void> => {
  // Off at once; telling the backend can take a few seconds.
  setState({ enabled: false });
  try {
    const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
    const { token } = await registerForPushNotifications();
    if (backendUrl && token) {
      await fetch(`${backendUrl}/bridge-subscriptions`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
    }
  } catch (error) {
    console.error("Failed to remove bridge subscription:", error);
  } finally {
    // Remembered as off regardless, since that is what they asked for.
    await AsyncStorage.setItem(BRIDGE_NOTIFICATIONS_KEY, "false");
  }
};

const disable = (): Promise<void> => {
  turningOff = turnOff().catch(() => {});
  return turningOff;
};

export function useBridgeAlerts() {
  const current = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    start();
  }, []);

  return { ...current, enable, disable };
}
