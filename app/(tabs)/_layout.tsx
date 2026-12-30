import Feather from "@expo/vector-icons/Feather";
import { Tabs } from "expo-router";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalBusinessesLive } from "../../hooks/useLocalBusinessesLive";
import { whatsOnVisible } from "../../utils/previewFeatures";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";

const customHeader = () => {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Text
        allowFontScaling={false}
        style={[
          globalStyles.heading,
          globalStyles.headingBold,
          { color: theme.colors.green800, fontSize: 20, lineHeight: 30 },
        ]}
      >
        StocktonHeath
      </Text>
    </View>
  );
};

export default function TabsLayout() {
  const discountsLive = useLocalBusinessesLive();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: theme.colors.neutral100,
          borderBottomWidth: 0,
          shadowOpacity: 0,
          elevation: 0,
          // Room for the name's 30 pt line and the 8 pt under it, below the
          // camera cut-out. A bigger title is cropped, so pages put their own
          // name in the page, not here.
          height: Math.max(100, insets.top + 38),
        },
        headerTintColor: theme.colors.neutral200,
        headerTitleStyle: {
          fontFamily: theme.fonts.heading,
        },
        headerTitleContainerStyle: {
          paddingTop: 0,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: theme.colors.tertiary,
        tabBarStyle: {
          paddingTop: 4,
          backgroundColor: theme.colors.white,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Feather name="home" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="services"
        options={{
          // "Bins" since December 2026, when the local places on it moved to
          // Village. The route keeps its old name.
          title: "Bins",
          headerTitle: customHeader,
          tabBarIcon: ({ color, size }) => (
            <Feather name="trash-2" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="discounts"
        options={{
          // The Local businesses page. "Shop Local" since December 2026 (it
          // was "Businesses"). The route keeps its old name, which residents
          // never see.
          title: "Shop Local",
          headerTitle: customHeader,
          // Hidden until the backend's list has something in it - which it
          // won't before launch day - so the tab appears on the day by itself
          // and never opens onto an empty page. `null` takes it out of the tab
          // bar but leaves the route registered, so a deep link to
          // stocktonheath://discounts still reaches it.
          href: discountsLive ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Feather name="heart" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="whats-on"
        options={{
          title: "What's on",
          headerTitle: customHeader,
          // A preview for now: only in development and the TestFlight test
          // copy, never in the store app (utils/previewFeatures.ts).
          href: whatsOnVisible() ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Feather name="calendar" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="village"
        options={{
          title: "Village",
          headerTitle: customHeader,
          tabBarIcon: ({ color, size }) => (
            <Feather name="map-pin" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
