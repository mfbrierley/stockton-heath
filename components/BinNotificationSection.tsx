import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, Text, View } from "react-native";
import { globalStyles } from "../app/styles/globalStyles";
import { theme } from "../app/styles/theme";
import { useBinReminders } from "../hooks/useBinReminders";
import Button from "./Button";

interface Props {
  uprn: string;
}

// The reminders' state is shared with Home's bins card
// (hooks/useBinReminders.ts), so turning them on there shows here too.
export default function BinNotificationSection({ uprn }: Props) {
  const { enabled, permissionDenied, loading, enable, disable } =
    useBinReminders(uprn);

  return (
    <View style={[globalStyles.card, globalStyles.cardWhite, styles.container]}>
      <View style={styles.row}>
        <Feather
          name={enabled ? "bell" : "bell-off"}
          size={22}
          color={theme.colors.primary}
        />
        <Text style={[globalStyles.body, globalStyles.bodyBold, styles.label]}>
          Bin collection reminders
        </Text>
      </View>
      <Text style={[globalStyles.body, styles.description]}>
        Get a notification at 6pm the evening before your bins are collected.
      </Text>
      {enabled ? (
        <Button
          variant="neutral"
          width="full"
          icon={
            <Feather name="bell-off" size={20} color={theme.colors.primary} />
          }
          onPress={() => void disable()}
          style={{ marginTop: 16 }}
        >
          Turn off reminders
        </Button>
      ) : (
        <Button
          variant="primary"
          width="full"
          icon={<Feather name="bell" size={20} color={theme.colors.white} />}
          onPress={() => void enable()}
          loading={loading}
          style={{ marginTop: 16 }}
        >
          {permissionDenied ? "Open Settings" : "Enable reminders"}
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  label: {
    color: theme.colors.primary,
  },
  description: {
    color: theme.colors.neutral800,
  },
});
