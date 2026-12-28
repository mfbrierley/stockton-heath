import { WelcomeNamePrompt } from "@/components/WelcomeNamePrompt";
import {
  NotoSerif_400Regular,
  NotoSerif_700Bold,
} from "@expo-google-fonts/noto-serif";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { router, Stack, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as Updates from "expo-updates";
import type { ReactElement } from "react";
import { cloneElement, useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { AppSplashScreen } from "../components/AppSplashScreen";
import { useUpdatePrompt } from "../hooks/useUpdatePrompt";
import { UserNameProvider, useUserName } from "../hooks/useUserName";
import { startMetaSdk } from "../utils/metaSdk";
import {
  noteNotificationTap,
  screenName,
  startUsageStats,
  trackScreen,
} from "../utils/usageStats";
import { theme } from "./styles/theme";

// How long the branded splash stays up on every launch.
const SPLASH_MS = 3000; // TODO: revert to 4000

export const ACTIVE_CLOSURE_KEY = "activeBridgeClosure";

// Hard rule: text never scales with OS accessibility (Dynamic Type / "Larger
// Text"). Patching the component's render forces `allowFontScaling: false` on
// every Text/TextInput and cannot be overridden by a component-level prop,
// unlike `defaultProps` (which is also being deprecated by React).
type PatchableComponent = {
  render?: (...args: unknown[]) => ReactElement<Record<string, unknown>>;
  __noFontScalingPatched?: boolean;
};

const enforceNoFontScaling = (component: unknown) => {
  const target = component as PatchableComponent;
  if (target.__noFontScalingPatched) return; // avoid re-wrapping on fast refresh
  const originalRender = target.render;
  if (typeof originalRender !== "function") return;
  target.render = function patchedRender(...args: unknown[]) {
    return cloneElement(originalRender.apply(this, args), {
      allowFontScaling: false,
    });
  };
  target.__noFontScalingPatched = true;
};

enforceNoFontScaling(Text);
enforceNoFontScaling(TextInput);

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function RootLayout() {
  return (
    <UserNameProvider>
      <RootLayoutInner />
    </UserNameProvider>
  );
}

function RootLayoutInner() {
  const [fontsLoaded] = useFonts({
    NotoSerif: NotoSerif_400Regular,
    NotoSerifBold: NotoSerif_700Bold,
    PlusJakartaSans: PlusJakartaSans_400Regular,
    PlusJakartaSansBold: PlusJakartaSans_700Bold,
    // Zap Digital's own typeface, for its card on Home only.
    Outfit: require("../assets/fonts/Outfit-Regular.ttf"),
    OutfitSemiBold: require("../assets/fonts/Outfit-SemiBold.ttf"),
  });
  const { loading, markWelcomeCompleted, setFirstName, welcomeCompleted } =
    useUserName();
  const [showSplash, setShowSplash] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);

  // Once the first screen is up, so Apple's tracking prompt (iPhone only, asked
  // once) has something to sit over. Early on purpose: the sooner it's
  // answered, the more likely the install Meta records carries the answer.
  useEffect(() => {
    if (fontsLoaded) void startMetaSdk();
  }, [fontsLoaded]);

  // Anonymous counts of visits and screens for the owner's App usage page -
  // see utils/usageStats.ts. Off if someone turns it off on the About screen.
  const pathname = usePathname();
  useEffect(() => {
    void startUsageStats();
  }, []);
  useEffect(() => {
    trackScreen(screenName(pathname));
  }, [pathname]);

  useEffect(() => {
    if (fontsLoaded) {
      void SplashScreen.hideAsync();
      setShowSplash(true);
      const timer = setTimeout(() => setSplashVisible(false), SPLASH_MS);
      return () => clearTimeout(timer);
    }
  }, [fontsLoaded]);

  // The app looks for an over-the-air update each time it starts and
  // downloads it in the background, which on its own only takes effect the
  // next time the app starts - for someone who mostly uses the notifications,
  // that can be months. If the download finishes while the splash still
  // covers the screen, restart into it there and then. Never after the
  // splash: the screen must not jump while someone is using it, so a later
  // download waits for the next start as before.
  const { isUpdatePending } = Updates.useUpdates();
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled || !isUpdatePending || !splashVisible) {
      return;
    }
    Updates.reloadAsync().catch(() => {});
  }, [isUpdatePending, splashVisible]);

  // Ask anyone on an older version to update from the store, once the splash
  // and the first-launch name prompt are out of the way.
  useUpdatePrompt(!splashVisible && !loading && welcomeCompleted);

  const handledResponseIds = useRef<Set<string>>(new Set());

  // Where a tapped notification wants to go. The push waits until the Stack
  // below is rendered: when a tap launches the app, it arrives while fonts are
  // still loading, and a push then goes to Expo Router's own navigator instead,
  // which remounts this layout rather than opening the screen. Don't simplify
  // this back to pushing from the handler.
  const [pendingRoute, setPendingRoute] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingRoute || !fontsLoaded) return;
    // A tick so the Stack, mounted in this same render, is registered first.
    const timer = setTimeout(() => {
      setPendingRoute(null);
      router.push(pendingRoute as never);
    }, 0);
    return () => clearTimeout(timer);
  }, [pendingRoute, fontsLoaded]);

  useEffect(() => {
    const handleNotificationResponse = (
      response: Notifications.NotificationResponse,
    ) => {
      // A cold-start tap can be delivered by both getLastNotificationResponseAsync
      // and the live listener, so dedupe on the notification identifier.
      const identifier = response.notification.request.identifier;
      if (handledResponseIds.current.has(identifier)) return;
      handledResponseIds.current.add(identifier);
      noteNotificationTap();

      const data = response.notification.request.content.data as {
        tweetId?: string;
        firstBridge?: string | null;
        closureMinutes?: number | null;
        sentAt?: number;
        link?: string;
      };

      // A broadcast can name a screen to open, e.g. "/nhs-dentists". Checked
      // against the same pattern the backend enforces, so a notification can
      // only ever move within the app.
      if (
        typeof data?.link === "string" &&
        /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(data.link)
      ) {
        setPendingRoute(data.link);
        return;
      }

      if (!data?.tweetId) return;

      // The council's posts give an opening time, never a duration, so when the
      // alert carries no closureMinutes we fall back to 45 minutes. That number
      // is the app's own estimate from observed closures, not a published
      // figure - the UI that shows it says so.
      const closureMinutes =
        typeof data.closureMinutes === "number" ? data.closureMinutes : 45;
      const notificationSentAt =
        typeof data.sentAt === "number" ? data.sentAt : Date.now();
      const expiresAt = notificationSentAt + (closureMinutes + 15) * 60 * 1000;

      // Only store the active-closure banner if the window hasn't already passed.
      if (Date.now() <= expiresAt) {
        void AsyncStorage.setItem(
          ACTIVE_CLOSURE_KEY,
          JSON.stringify({
            firstBridge: data.firstBridge ?? null,
            expiresAt,
          }),
        );
      }

      setPendingRoute("/bridge");
    };

    // Warm taps: app already running in the foreground or background.
    const subscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse,
    );

    // Cold-start tap: app was killed and launched by tapping the notification.
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handleNotificationResponse(response);
    });

    return () => subscription.remove();
  }, []);

  if (!fontsLoaded) {
    // Solid green matches the native splash background - no visible transition
    return <View style={{ flex: 1, backgroundColor: theme.colors.primary }} />;
  }

  const shouldShowWelcomePrompt =
    !loading && !welcomeCompleted && !splashVisible;

  const handleWelcomeContinue = async (firstName: string) => {
    try {
      await setFirstName(firstName);
    } catch {
      // Keep the app responsive even if local storage write fails.
    }

    try {
      await markWelcomeCompleted();
    } catch {
      // Keep the app responsive even if local storage write fails.
    }
  };

  const handleWelcomeSkip = async () => {
    try {
      await setFirstName(null);
    } catch {
      // Keep the app responsive even if local storage write fails.
    }

    try {
      await markWelcomeCompleted();
    } catch {
      // Keep the app responsive even if local storage write fails.
    }
  };

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        {/* One at a time: a second alert tapped while the page is already
            open would otherwise stack another copy to go back through. */}
        <Stack.Screen name="bridge" dangerouslySingular />
        <Stack.Screen name="recycling-centre" />
        <Stack.Screen name="broomfields-leisure-centre" />
        <Stack.Screen name="change-name" />
      </Stack>
      <WelcomeNamePrompt
        visible={shouldShowWelcomePrompt}
        onContinue={handleWelcomeContinue}
        onSkip={handleWelcomeSkip}
      />
      {showSplash && (
        <AppSplashScreen
          visible={splashVisible}
          onHidden={() => setShowSplash(false)}
        />
      )}
    </>
  );
}
