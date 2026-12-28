import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useEffect, useSyncExternalStore } from "react";
import { Alert, AppState, Linking } from "react-native";
import { registerForPushNotifications } from "./usePushNotifications";

/**
 * Bin reminders: the backend's push at 6pm the evening before a collection.
 * They can be turned on from Home's bins card, the Bins tab or Settings, so
 * all three read this one store: turning them on in one shows in the others
 * at once, though the tabs stay mounted.
 */
const BIN_NOTIFICATIONS_KEY = "binNotificationsEnabled";

type State = {
  enabled: boolean;
  /** Notifications are refused for the app: the button opens Settings. */
  permissionDenied: boolean;
  loading: boolean;
  /** The saved choice has been read, so `enabled` can be believed. */
  ready: boolean;
};

let state: State = {
  enabled: false,
  permissionDenied: false,
  loading: false,
  ready: false,
};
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

// The address the backend was last sent this launch, so each screen that
// shows the reminders doesn't send it again.
let sentUprn: string | null = null;

const resubscribe = async (uprn: string): Promise<void> => {
  const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!backendUrl) return;
  try {
    const { granted, token } = await registerForPushNotifications();
    if (!granted || !token) return;
    await fetch(`${backendUrl}/bin-subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, uprn }),
    });
  } catch (error) {
    console.error("Failed to refresh bin subscription:", error);
  }
};

/**
 * Reads the saved choice. When the reminders are on and allowed, it also
 * sends the address and token again (once a launch, or when the address
 * changes), in case the token has rotated since the last launch.
 */
const read = async (uprn: string): Promise<void> => {
  const stored = await AsyncStorage.getItem(BIN_NOTIFICATIONS_KEY);
  const isSubscribed = stored === "true";
  let permissionDenied = state.permissionDenied;
  if (isSubscribed) {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === "granted") {
      permissionDenied = false;
      if (sentUprn !== uprn) {
        sentUprn = uprn;
        void resubscribe(uprn);
      }
    } else if (status === "denied") {
      permissionDenied = true;
    }
  }
  // Off while the phone refuses notifications, since none would arrive.
  setState({
    enabled: isSubscribed && !permissionDenied,
    permissionDenied,
    ready: true,
  });
};

// The address the reminders on screen are for.
let watchedUprn: string | null = null;

// Notifications may have been allowed or refused in the phone's settings
// while the app was in the background, so look again on the way back.
let watchingAppState = false;
const watchAppState = () => {
  if (watchingAppState) return;
  watchingAppState = true;
  AppState.addEventListener("change", (next) => {
    if (next !== "active" || state.loading) return;
    void (async () => {
      if (state.permissionDenied) {
        const { status } = await Notifications.getPermissionsAsync();
        if (status !== "denied") setState({ permissionDenied: false });
      }
      if (watchedUprn) await read(watchedUprn);
    })();
  });
};

const showTransientError = () =>
  Alert.alert(
    "Couldn't enable reminders",
    "Something went wrong. Please check your connection and try again.",
  );

// The phone couldn't get a push token at all. Telling them to check their
// connection would send them chasing a fault that isn't on their side.
const showRegistrationError = () =>
  Alert.alert(
    "Couldn't enable reminders",
    "This phone couldn't register for notifications. That's a fault at our end, not yours - please try again after the next app update.",
  );

// So turning them straight back on waits for the last "off" to finish, and
// can't be undone by it.
let turningOff: Promise<void> = Promise.resolve();

const enable = async (uprn: string): Promise<void> => {
  if (state.permissionDenied) {
    await Linking.openSettings();
    return;
  }

  const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!backendUrl) return;

  setState({ loading: true });
  try {
    await turningOff;
    const { granted, token } = await registerForPushNotifications();
    if (!granted) {
      setState({ permissionDenied: true });
      return;
    }
    if (!token) {
      showRegistrationError();
      return;
    }

    const response = await fetch(`${backendUrl}/bin-subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, uprn }),
    });
    if (!response.ok) {
      showTransientError();
      return;
    }

    await AsyncStorage.setItem(BIN_NOTIFICATIONS_KEY, "true");
    sentUprn = uprn;
    setState({ enabled: true });
  } catch (error) {
    console.error("Failed to enable bin reminders:", error);
    showTransientError();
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
      await fetch(`${backendUrl}/bin-subscriptions`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
    }
  } catch (error) {
    console.error("Failed to remove bin subscription:", error);
  } finally {
    // Remembered as off regardless, since that is what they asked for.
    await AsyncStorage.setItem(BIN_NOTIFICATIONS_KEY, "false");
    sentUprn = null;
  }
};

const disable = (): Promise<void> => {
  turningOff = turnOff().catch(() => {});
  return turningOff;
};

/**
 * The bin reminders for the address with this UPRN. `null` while no address
 * is set: the reminders need one, so there is nothing to read yet.
 */
export function useBinReminders(uprn: string | null) {
  const current = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    watchAppState();
    if (!uprn) return;
    watchedUprn = uprn;
    void read(uprn);
  }, [uprn]);

  return {
    ...current,
    enable: () => (uprn ? enable(uprn) : Promise.resolve()),
    disable,
  };
}
