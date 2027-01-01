import { Ionicons } from "@expo/vector-icons";
import Feather from "@expo/vector-icons/Feather";
import { ComponentProps } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { globalStyles } from "../app/styles/globalStyles";
import { theme } from "../app/styles/theme";
import { EvCharger } from "../app/types/evChargers";
import { directionsUrl } from "./MapAndDirections";

type Status = "available" | "busy" | "broken" | "unknown";

const STATUS: Record<
  Status,
  {
    label: string;
    color: string;
    bg: string;
    icon: ComponentProps<typeof Ionicons>["name"];
  }
> = {
  available: {
    label: "Available now",
    color: theme.colors.statusGreen,
    bg: "#DCFCE7",
    icon: "checkmark-circle",
  },
  busy: {
    label: "All in use",
    color: theme.colors.statusAmber,
    bg: "#FEF3C7",
    icon: "time",
  },
  broken: {
    label: "Out of service",
    color: theme.colors.statusRed,
    bg: "#FEE2E2",
    icon: "close-circle",
  },
  unknown: {
    label: "No live status",
    color: theme.colors.neutral900,
    bg: theme.colors.neutral200,
    icon: "help-circle",
  },
};

const statusOf = ({ connectors }: EvCharger): Status => {
  const live = connectors.filter((c) => c.available !== null);
  if (live.length === 0) return "unknown";
  if (live.some((c) => c.available! > 0)) return "available";
  return live.every((c) => c.outOfService >= c.count) ? "broken" : "busy";
};

const connectorState = ({
  count,
  available,
  outOfService,
}: EvCharger["connectors"][number]): string => {
  if (available === null)
    return `${count} ${count === 1 ? "connector" : "connectors"}`;
  if (outOfService >= count) return "Out of service";
  return `${available} of ${count} available`;
};

/** "84p per kWh", or "59p to 84p per kWh" where it changes through the day. */
const priceText = ({ from, to }: { from: number; to: number }): string =>
  `${from === to ? "" : `${from}p to `}${to}p per kWh`;

/** The one price of every connector, or null where they differ or one has none. */
const sharedPrice = ({ connectors }: EvCharger): string | null => {
  const prices = connectors.map(({ price }) => price && priceText(price));
  return prices.every((price) => price === prices[0])
    ? (prices[0] ?? null)
    : null;
};

export default function EvChargerCard({ charger }: { charger: EvCharger }) {
  const { label, color, bg, icon } = STATUS[statusOf(charger)];
  const price = sharedPrice(charger);
  const miles = `${charger.distanceMiles} ${charger.distanceMiles === 1 ? "mile" : "miles"}`;

  return (
    <View
      style={[globalStyles.card, globalStyles.cardWhite, globalStyles.cardList]}
    >
      <View style={styles.body}>
        <View>
          <Text style={globalStyles.cardTitle}>{charger.name}</Text>
          <Text style={[globalStyles.bodySmall, globalStyles.bodyMuted]}>
            {[charger.network, charger.address, miles]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>

        <View
          style={[
            globalStyles.statusBadge,
            styles.badge,
            { backgroundColor: bg },
          ]}
        >
          <Ionicons name={icon} size={14} color={color} />
          <Text style={[globalStyles.statusBadgeText, { color }]}>{label}</Text>
        </View>

        {charger.connectors.length > 0 && (
          <View style={styles.connectors}>
            {charger.connectors.map((connector, i) => (
              <View key={i} style={styles.connector}>
                <View style={{ flex: 1 }}>
                  <Text style={globalStyles.bodySmall}>
                    {connector.type}
                    {connector.kw ? `, ${connector.kw} kW` : ""}
                  </Text>
                  {connector.price && !price && (
                    <Text
                      style={[globalStyles.bodySmall, globalStyles.bodyMuted]}
                    >
                      {priceText(connector.price)}
                    </Text>
                  )}
                </View>
                <Text
                  style={[
                    globalStyles.bodySmall,
                    connector.available === null
                      ? globalStyles.bodyMuted
                      : globalStyles.bodyBold,
                  ]}
                >
                  {connectorState(connector)}
                </Text>
              </View>
            ))}
          </View>
        )}

        {price && <Text style={globalStyles.bodySmall}>{price}</Text>}
      </View>

      <View style={globalStyles.divider} />
      <Pressable
        onPress={() =>
          void Linking.openURL(
            directionsUrl(charger.latitude, charger.longitude),
          ).catch(() => {})
        }
        style={styles.action}
        accessibilityRole="link"
        accessibilityLabel={`Directions to ${charger.name}`}
      >
        <Feather name="navigation" size={16} color={theme.colors.green800} />
        <Text style={[globalStyles.body, globalStyles.bodyLink, { flex: 1 }]}>
          Directions
        </Text>
        <Feather
          name="chevron-right"
          size={16}
          color={theme.colors.neutral600}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    gap: 12,
  },
  badge: {
    alignSelf: "flex-start",
  },
  connectors: {
    gap: 6,
  },
  connector: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
});
