import { theme } from "@/app/styles/theme";
import { UserAddress } from "@/app/types/binCollections";
import BlackBin from "@/assets/images/bins/black-bin.svg";
import BlueBin from "@/assets/images/bins/blue-bin.svg";
import FoodBin from "@/assets/images/bins/foodwaste-bin.svg";
import GreenBin from "@/assets/images/bins/green-bin.svg";
import { useBinReminders } from "@/hooks/useBinReminders";
import {
  BinKind,
  binList,
  CollectionDay,
  dayLabel,
  daysBetween,
  loadBinSchedule,
  nextReminderText,
  shortDate,
  upcomingCollectionDays,
} from "@/utils/binSchedule";
import { todayUKDateKey } from "@/utils/greenBinSeason";
import Feather from "@expo/vector-icons/Feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SvgProps } from "react-native-svg";
import Button from "./Button";

const BIN_ICONS: Record<BinKind, React.FC<SvgProps>> = {
  black: BlackBin,
  blue: BlueBin,
  green: GreenBin,
  food: FoodBin,
};

// The bin pictures are 69 x 91. A wheelie bin stands 44 pt tall here and the
// food caddy 34, as it does beside them in real life.
const binSize = (kind: BinKind) => {
  const height = kind === "food" ? 34 : 44;
  return { width: Math.round((height * 69) / 91), height };
};

const openServices = () => router.push("/(tabs)/services");

/**
 * Home's bins card, under the Zap Digital card: the next bin day for the
 * saved address and, until they are on, a button that turns the 6pm
 * reminders on there and then. With no address yet it asks for one and opens
 * the Services tab. Tapping the card itself also opens Services.
 */
export default function HomeBinsCard() {
  // undefined until the saved address has been read.
  const [address, setAddress] = useState<UserAddress | null | undefined>(
    undefined,
  );
  const [schedule, setSchedule] = useState<{
    uprn: string;
    days: CollectionDay[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const reminders = useBinReminders(address?.uprn ?? null);

  // Read again each time Home comes into view: the address is set, and the
  // bins first fetched, on the Services tab.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void (async () => {
        try {
          const stored = await AsyncStorage.getItem("userAddress");
          const saved: UserAddress | null = stored ? JSON.parse(stored) : null;
          if (!live) return;
          setAddress(saved);
          if (!saved) return;
          const jobs = await loadBinSchedule(saved.uprn);
          if (!live) return;
          setSchedule({ uprn: saved.uprn, days: upcomingCollectionDays(jobs) });
          setFailed(false);
        } catch (error) {
          console.error("Home bins card:", error);
          if (live) setFailed(true);
        }
      })();
      return () => {
        live = false;
      };
    }, []),
  );

  const todayKey = todayUKDateKey();
  const days =
    address && schedule?.uprn === address.uprn ? schedule.days : null;

  const content = useMemo(() => {
    if (!days) return null;
    const [next, after] = days;
    if (!next) {
      return {
        title: "No bin days listed",
        body: "The council hasn't listed your next collection yet.",
        bins: [] as BinKind[],
      };
    }
    const gap = daysBetween(todayKey, next.dateKey);
    const parts = [];
    if (gap >= 2) parts.push(`In ${gap} days.`);
    if (after) {
      const list = binList(after.bins);
      parts.push(
        `${list[0].toUpperCase()}${list.slice(1)} next, ${shortDate(after.dateKey)}.`,
      );
    }
    return {
      title: `${dayLabel(next.dateKey, todayKey)}: ${binList(next.bins)}`,
      body: parts.join(" "),
      bins: next.bins,
    };
  }, [days, todayKey]);

  // Nothing until the saved address is known, so the card doesn't flash the
  // "add your address" version at someone who has one.
  if (address === undefined) return null;

  if (!address) {
    return (
      <Pressable
        onPress={openServices}
        accessibilityRole="button"
        accessibilityHint="Opens Services to look up your address"
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        <View style={styles.top}>
          <View style={styles.topText}>
            <Text style={styles.label}>Bin collections</Text>
            <Text style={[styles.title, styles.titleBelowLabel]}>
              When are your bins collected?
            </Text>
          </View>
          <View style={[styles.bins, { opacity: 0.45 }]}>
            <BlueBin {...binSize("blue")} />
          </View>
        </View>
        <Text style={styles.body}>
          Add your address once and your next bin day will show here.
        </Text>
        <Button
          variant="primary"
          width="full"
          icon={<Feather name="home" size={19} color={theme.colors.white} />}
          onPress={openServices}
          style={styles.button}
        >
          Add my address
        </Button>
      </Pressable>
    );
  }

  const reminderText = days ? nextReminderText(days) : null;

  return (
    <Pressable
      onPress={openServices}
      accessibilityRole="button"
      accessibilityHint="Opens your bin collections in Services"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {content ? (
        <>
          <View style={styles.top}>
            <View style={styles.topText}>
              <Text style={styles.label}>Bin collections</Text>
              <Text style={[styles.title, styles.titleBelowLabel]}>
                {content.title}
              </Text>
            </View>
            {content.bins.length > 0 && (
              <View style={styles.bins}>
                {content.bins.map((kind) => {
                  const Icon = BIN_ICONS[kind];
                  return <Icon key={kind} {...binSize(kind)} />;
                })}
              </View>
            )}
          </View>
          {content.body.length > 0 && (
            <Text style={styles.body}>{content.body}</Text>
          )}
        </>
      ) : failed ? (
        <>
          <Text style={styles.label}>Bin collections</Text>
          <Text style={[styles.title, styles.titleBelowLabel]}>
            Couldn&apos;t load your bin days
          </Text>
          <Text style={styles.body}>Tap to see them in Services.</Text>
        </>
      ) : (
        <>
          <Text style={styles.label}>Bin collections</Text>
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.green800} />
          </View>
        </>
      )}

      {!reminders.ready ? null : reminders.enabled ? (
        <View style={styles.footer}>
          <Feather name="bell" size={18} color={theme.colors.green800} />
          <Text style={styles.footerText}>
            {reminderText ?? "Reminders are on"}
          </Text>
          <Feather
            name="chevron-right"
            size={18}
            color={theme.colors.neutral500}
            style={styles.chevron}
          />
        </View>
      ) : (
        <Button
          variant="primary"
          width="full"
          icon={<Feather name="bell" size={19} color={theme.colors.white} />}
          onPress={() => void reminders.enable()}
          loading={reminders.loading}
          style={styles.button}
        >
          {reminders.permissionDenied
            ? "Turn on in Settings"
            : "Remind me the night before"}
        </Button>
      )}
    </Pressable>
  );
}

export const homeCardStyles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 16,
  },
  pressed: {
    opacity: 0.85,
  },
  /** The small grey name over a card's headline ("Bin collections"). */
  label: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 18,
    color: theme.colors.neutral700,
  },
  title: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 18,
    lineHeight: 24,
    color: theme.colors.primary,
  },
  titleBelowLabel: {
    marginTop: 2,
  },
  body: {
    fontFamily: theme.fonts.body,
    fontSize: 16,
    lineHeight: 22,
    color: theme.colors.neutral800,
    marginTop: 4,
  },
  button: {
    marginTop: 14,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: "#EFE7DE",
  },
  footerText: {
    flex: 1,
    fontFamily: theme.fonts.body,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.neutral800,
  },
  chevron: {
    marginLeft: "auto",
  },
});

const styles = StyleSheet.create({
  ...homeCardStyles,
  top: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  topText: {
    flex: 1,
  },
  bins: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
  },
  loading: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
