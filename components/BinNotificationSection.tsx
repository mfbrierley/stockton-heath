import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, Switch, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import { useBinReminders } from "../hooks/useBinReminders";
import Button from "./Button";
import { homeCardStyles } from "./HomeBinsCard";

interface Props {
  uprn: string;
}

/**
 * The 6pm reminders on the Services tab. While they're off it's a clear
 * button, the same one as on Home's bins card; once on, a quiet line with a
 * switch to turn them off again (Matt, 21 and 28 December 2026).
 *
 * The state is shared with Home's bins card (hooks/useBinReminders.ts), so
 * turning them on there shows here too.
 */
export default function BinNotificationSection({ uprn }: Props) {
  const { enabled, permissionDenied, loading, ready, enable, disable } =
    useBinReminders(uprn);

  // Nothing until the phone's setting is read, so the button doesn't flash
  // at someone whose reminders are on.
  if (!ready) return null;

  if (enabled) {
    return (
      <View style={[styles.card, styles.row]}>
        <Feather name="bell" size={20} color={theme.colors.green800} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>Remind me the night before</Text>
          <Text style={styles.rowText}>A notification at 6pm</Text>
        </View>
        <Switch
          value
          onValueChange={(on) => {
            if (!on) void disable();
          }}
          trackColor={{ true: theme.colors.green800 }}
          accessibilityLabel="Bin reminders"
        />
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Want a reminder?</Text>
      <Text style={styles.body}>A notification at 6pm the night before.</Text>
      <Button
        variant="primary"
        width="full"
        icon={<Feather name="bell" size={19} color={theme.colors.white} />}
        onPress={() => void enable()}
        loading={loading}
        style={homeCardStyles.button}
      >
        {permissionDenied
          ? "Turn on in Settings"
          : "Remind me the night before"}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  card: homeCardStyles.card,
  title: homeCardStyles.title,
  body: { ...homeCardStyles.body, fontSize: 15, lineHeight: 21, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowTitle: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.primary,
  },
  rowText: {
    fontFamily: theme.fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.neutral800,
  },
});
