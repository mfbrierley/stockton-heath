import Feather from "@expo/vector-icons/Feather";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import BackHeader from "../components/BackHeader";
import BridgeAlertSection from "../components/BridgeAlertSection";
import BridgeAlertSubscribeSection from "../components/BridgeAlertSubscribeSection";
import BridgeClosuresChart from "../components/BridgeClosuresChart";
import Button from "../components/Button";
import SponsorBadge from "../components/SponsorBadge";
import { useBridgeAlerts } from "../hooks/useBridgeAlerts";
import { globalStyles } from "./styles/globalStyles";
import { theme } from "./styles/theme";

export default function Bridge() {
  // Shared with Home's bridge card (hooks/useBridgeAlerts.ts), so turning
  // the alerts on there shows here too.
  const {
    enabled: notificationsEnabled,
    loading,
    enable: handleEnableNotifications,
    disable: handleDisableNotifications,
  } = useBridgeAlerts();

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.neutral200 }}>
      <BackHeader />
      <ScrollView contentContainerStyle={styles.screen} style={{ flex: 1 }}>
        <Text style={[globalStyles.heading, globalStyles.headingBold]}>
          Swing bridges
        </Text>
        <BridgeAlertSection />
        <SponsorBadge />
        {notificationsEnabled === true ? (
          <View style={styles.activeNotificationsCard}>
            <Image
              source={require("../assets/images/Manchester_Ship_Canal-HD.jpg")}
              style={styles.image}
              resizeMode="cover"
            />
            <View style={styles.activeNotificationsRow}>
              <Feather name="bell" size={20} color={theme.colors.primary} />
              <Text
                style={[
                  globalStyles.body,
                  globalStyles.bodyBold,
                  { fontSize: 18, color: theme.colors.primary },
                ]}
              >
                Alert notifications are active
              </Text>
            </View>
            <Button
              variant="neutral"
              width="full"
              icon={
                <Feather
                  name="bell-off"
                  size={20}
                  color={theme.colors.neutral1000}
                />
              }
              onPress={() => void handleDisableNotifications()}
            >
              Turn off notifications
            </Button>
          </View>
        ) : (
          <BridgeAlertSubscribeSection
            loading={loading}
            onPress={() => void handleEnableNotifications()}
          />
        )}
        <View style={styles.dataCard}>
          <Text
            style={[globalStyles.body, globalStyles.bodyBold, { fontSize: 18 }]}
          >
            This week&apos;s activity
          </Text>
          <BridgeClosuresChart />
        </View>
        <View style={styles.dataCard}>
          <Text
            style={[globalStyles.body, globalStyles.bodyBold, { fontSize: 18 }]}
          >
            This month&apos;s activity
          </Text>
          <BridgeClosuresChart period={30} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flexGrow: 1,
    backgroundColor: theme.colors.neutral200,
    padding: 16,
    gap: 16,
  },
  dataCard: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    width: "100%",
  },
  activeNotificationsCard: {
    backgroundColor: theme.colors.neutral100,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    width: "100%",
  },
  activeNotificationsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  image: {
    width: "100%",
    height: 150,
    borderRadius: 12,
  },
});
