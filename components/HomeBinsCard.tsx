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
  calendarTile,
  CollectionDay,
  loadBinSchedule,
  nextReminderText,
  upcomingCollectionDays,
} from "@/utils/binSchedule";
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

// The bin pictures are 69 x 91. A wheelie bin stands 40 pt tall here and the
// food caddy 30, as it does beside them in real life.
const binSize = (kind: BinKind) => {
  const height = kind === "food" ? 30 : 40;
  return { width: Math.round((height * 69) / 91), height };
};

const openServices = () => router.push("/(tabs)/services");

/**
 * Home's bins card, under the Zap Digital card: the next bin day for the
 * saved address as a calendar tile ("Wed" over "23") beside which bins go
 * out, kept to that so it reads at a glance (Matt, 28 December 2026), and,
 * until they are on, a button that turns the 6pm reminders on there and then. With no address yet it asks for one and opens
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

  const days =
    address && schedule?.uprn === address.uprn ? schedule.days : null;

  const content = useMemo(() => {
    if (!days) return null;
    const next = days[0];
    if (!next) return { empty: true as const };
    const list = binList(next.bins);
    return {
      empty: false as const,
      tile: calendarTile(next.dateKey),
      title: `${list[0].toUpperCase()}${list.slice(1)}`,
      bins: next.bins,
    };
  }, [days]);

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
      {content?.empty ? (
        <>
          <Text style={styles.label}>Bin collections</Text>
          <Text style={[styles.title, styles.titleBelowLabel]}>
            No bin days listed
          </Text>
          <Text style={styles.body}>
            The council hasn&apos;t listed your next collection yet.
          </Text>
        </>
      ) : content ? (
        <View style={[styles.top, styles.topCentred]}>
          <View
            style={styles.tile}
            accessible
            accessibilityLabel={content.tile.spoken}
          >
            <Text style={styles.dateWeekday}>{content.tile.weekday}</Text>
            <Text style={styles.dateDay}>{content.tile.day}</Text>
          </View>
          <View style={styles.topText}>
            <Text style={styles.label}>Bin collections</Text>
            <Text style={[styles.title, styles.titleBelowLabel]}>
              {content.title}
            </Text>
          </View>
          <View style={styles.bins}>
            {content.bins.map((kind) => {
              const Icon = BIN_ICONS[kind];
              return <Icon key={kind} {...binSize(kind)} />;
            })}
          </View>
        </View>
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
  /**
   * The pale green square on the left: the date on the bins card, the bridge
   * on the other. One size for both (Matt, 28 December 2026).
   */
  tile: {
    width: 58,
    height: 62,
    borderRadius: 14,
    backgroundColor: theme.colors.green100,
    alignItems: "center",
    justifyContent: "center",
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
  topCentred: {
    alignItems: "center",
  },
  topText: {
    flex: 1,
  },
  dateWeekday: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13,
    lineHeight: 16,
    color: theme.colors.green800,
  },
  dateDay: {
    fontFamily: theme.fonts.headingBold,
    fontSize: 26,
    lineHeight: 30,
    color: theme.colors.primary,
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
