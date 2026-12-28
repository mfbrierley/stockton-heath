import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import BackHeader from "../components/BackHeader";
import { ListGroup, ListRow, ListSwitchRow } from "../components/GroupedList";
import { useBinReminders } from "../hooks/useBinReminders";
import { useBridgeAlerts } from "../hooks/useBridgeAlerts";
import { useUserName } from "../hooks/useUserName";
import { globalStyles } from "./styles/globalStyles";
import { theme } from "./styles/theme";
import { UserAddress } from "./types/binCollections";

const PHONE_SETTINGS_OFF = "Notifications are off in your phone's settings";

/**
 * The start of an address, enough to recognise it: "12 Walton Road", or
 * "Flat 3, 12 Walton Road" when the first part alone doesn't say much.
 */
const shortAddress = (address: string): string => {
  const parts = address.split(",").map((part) => part.trim());
  const needsNext =
    parts[0].length <= 5 || /^(flat|apartment|apt|unit)\b/i.test(parts[0]);
  return parts.slice(0, needsNext ? 2 : 1).join(", ");
};

/**
 * Opened from the gear on Home. The anonymous usage switch isn't here on
 * purpose: Matt wanted it less prominent (28 December 2026), so it stays at
 * the end of About, which is where the privacy policy says it is.
 */
export default function Settings() {
  const { firstName } = useUserName();
  // undefined until the saved address has been read.
  const [address, setAddress] = useState<UserAddress | null | undefined>(
    undefined,
  );
  const reminders = useBinReminders(address?.uprn ?? null);
  const alerts = useBridgeAlerts();

  useFocusEffect(
    useCallback(() => {
      let live = true;
      AsyncStorage.getItem("userAddress")
        .then((stored) => {
          if (live) setAddress(stored ? JSON.parse(stored) : null);
        })
        .catch(() => {
          if (live) setAddress(null);
        });
      return () => {
        live = false;
      };
    }, []),
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}>
      <BackHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 24 }}
      >
        <Text
          style={[globalStyles.heading, globalStyles.headingBold]}
          accessibilityRole="header"
        >
          Settings
        </Text>

        <ListGroup title="You">
          <ListRow
            title="Your name"
            value={firstName ?? "Add"}
            onPress={() => router.push("/change-name")}
          />
          <ListRow
            title="Address for bins"
            value={
              address
                ? shortAddress(address.address)
                : address === null
                  ? "Add"
                  : ""
            }
            // Back to the tabs already open under this page, not a new set.
            onPress={() => router.dismissTo("/(tabs)/services")}
          />
        </ListGroup>

        <ListGroup title="Notifications">
          <ListSwitchRow
            title="Bin reminders"
            subtitle={
              address === null
                ? "Add your address for bins first"
                : reminders.permissionDenied
                  ? PHONE_SETTINGS_OFF
                  : "6pm the night before"
            }
            // On while it's being turned on, so it doesn't flick back.
            value={reminders.enabled || reminders.loading}
            disabled={!address || !reminders.ready || reminders.loading}
            onChange={(on) =>
              void (on ? reminders.enable() : reminders.disable())
            }
          />
          <ListSwitchRow
            title="Swing bridge alerts"
            subtitle={
              alerts.permissionDenied
                ? PHONE_SETTINGS_OFF
                : "About 30 minutes before a closure"
            }
            value={alerts.enabled === true || alerts.loading}
            disabled={alerts.enabled === null || alerts.loading}
            onChange={(on) => void (on ? alerts.enable() : alerts.disable())}
          />
        </ListGroup>

        <ListGroup>
          <ListRow
            icon="help-circle"
            title="Help"
            onPress={() => router.push("/help")}
          />
          <ListRow
            icon="info"
            title="About this app"
            onPress={() => router.push("/about")}
          />
          <ListRow
            icon="mail"
            title="Contact us"
            onPress={() =>
              void Linking.openURL("mailto:info@stocktonheathapp.com").catch(
                () => {},
              )
            }
          />
        </ListGroup>
      </ScrollView>
    </View>
  );
}
