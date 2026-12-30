import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import BackHeader from "../../components/BackHeader";
import { EVENT_LOOK } from "../../components/EventRow";
import { whatsOnToday } from "../../utils/previewFeatures";
import {
  type LocalEvent,
  type Occurrence,
  checkedOn,
  dateSpan,
  longDate,
  nextOccurrences,
  placeLine,
  priceLine,
  shortDate,
  timeRange,
  weekdayName,
} from "../../utils/whatsOn";
import { previewEvent } from "../../utils/whatsOnEvents";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";

// A map search for the venue, in the phone's own maps app, as on a
// business's page.
const directionsUrl = (event: LocalEvent): string => {
  const query = encodeURIComponent(
    [event.venue, event.address ?? event.area ?? "Stockton Heath"].join(", "),
  );
  return Platform.OS === "ios"
    ? `https://maps.apple.com/?q=${query}`
    : `https://www.google.com/maps/search/?api=1&query=${query}`;
};

// The date line at the top of the page. A weekly event says which day; any
// other says the date it was opened from (or its next one).
const whenLine = (event: LocalEvent, shown: Occurrence | undefined) => {
  const { when } = event;
  if (when.kind === "weekly") {
    return [
      `Every ${weekdayName(when.weekday)}`,
      timeRange(when.start, when.end),
    ]
      .filter(Boolean)
      .join(", ");
  }
  if (!shown) return "No dates coming up";
  if (when.kind === "once" && when.endDate) {
    return dateSpan(when.date, when.endDate);
  }
  return [longDate(shown.date), timeRange(shown.start, shown.end)]
    .filter(Boolean)
    .join(", ");
};

type Line = { icon: keyof typeof Feather.glyphMap; text: string; sub?: string };

// One event's own page: when, where, the price and ages in full, its other
// dates, a Book button when there's a link, then the write-up and where the
// details came from. Opened from its row on the What's on tab.
export default function WhatsOnEvent() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const event = previewEvent(String(id));
  const today = whatsOnToday();

  if (!event) {
    return (
      <View style={styles.screen}>
        <BackHeader />
        <View style={styles.content}>
          <Text style={globalStyles.body}>
            This event isn&apos;t listed any more.
          </Text>
        </View>
      </View>
    );
  }

  const look = EVENT_LOOK[event.type];
  const upcoming = nextOccurrences(event, today, 5);
  // The date the row was tapped on, or else the next one.
  const shown =
    upcoming.find((o) => o.date === date) ??
    upcoming.find((o) => o.onNow) ??
    upcoming[0];
  const repeats = event.when.kind !== "once" && upcoming.length > 1;

  const lines: Line[] = [
    {
      icon: "calendar",
      text: whenLine(event, shown),
      sub:
        shown && !shown.start && !shown.endDate
          ? "Time not given yet"
          : undefined,
    },
    { icon: "map-pin", text: placeLine(event), sub: event.address },
  ];
  if (event.ages) lines.push({ icon: "users", text: event.ages.detail });
  const price = priceLine(event);
  if (price) lines.push({ icon: "tag", text: price });
  if (event.booking?.kind === "venue") {
    lines.push({ icon: "info", text: event.booking.text });
  }

  const booking = event.booking?.kind === "link" ? event.booking : null;
  // Directions need somewhere to go: not for "Around the village".
  const hasPlace = Boolean(event.address || event.area);
  const bookingLabel = booking?.label ?? "Book";
  const sourceUrl = event.source.url;

  const share = () => {
    const when = shown ? shortDate(shown.date) : "";
    void Share.share({
      message: [
        `${event.title}, ${[when, placeLine(event)].filter(Boolean).join(", ")}`,
        booking?.url ?? event.source.url,
      ]
        .filter(Boolean)
        .join("\n"),
    });
  };

  return (
    <View style={styles.screen}>
      <BackHeader />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        <LinearGradient
          colors={look.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.band}
        >
          <Feather name={look.icon} size={44} color={look.ink} />
        </LinearGradient>

        <View>
          <Text style={globalStyles.heading}>{event.title}</Text>
          {event.runBy &&
            event.runBy !== event.venue &&
            event.runBy !== event.title && (
              <Text
                style={[
                  globalStyles.body,
                  globalStyles.bodyMuted,
                  styles.runBy,
                ]}
              >
                Run by {event.runBy}
              </Text>
            )}
        </View>

        <View style={styles.card}>
          {lines.map((line, index) => (
            <View
              key={line.icon}
              style={[styles.line, index > 0 && styles.lineDivider]}
            >
              <Feather
                name={line.icon}
                size={18}
                color={theme.colors.green800}
                style={styles.lineIcon}
              />
              <View style={styles.lineBody}>
                <Text style={styles.lineText}>{line.text}</Text>
                {line.sub && <Text style={styles.lineSub}>{line.sub}</Text>}
              </View>
            </View>
          ))}
        </View>

        {repeats && (
          <View style={styles.dates}>
            <Text style={styles.datesLabel}>
              {event.when.kind === "weekly" ? "Next few weeks" : "Coming dates"}
            </Text>
            <View style={styles.dateChips}>
              {upcoming.slice(0, 4).map((o) => {
                const selected = o.date === shown?.date;
                return (
                  <Pressable
                    key={o.date}
                    onPress={() => router.setParams({ date: o.date })}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.dateChip, selected && styles.dateChipOn]}
                  >
                    <Text
                      style={[
                        styles.dateChipText,
                        selected && styles.dateChipTextOn,
                      ]}
                    >
                      {shortDate(o.date)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {booking && (
          <Pressable
            onPress={() => void Linking.openURL(booking.url)}
            accessibilityRole="link"
            accessibilityLabel={`${bookingLabel}, ${event.title}`}
            style={({ pressed }) => [styles.book, pressed && styles.pressed]}
          >
            <Feather
              name="external-link"
              size={18}
              color={theme.colors.white}
            />
            <Text style={styles.bookText}>{bookingLabel}</Text>
          </Pressable>
        )}

        <View style={styles.actions}>
          {hasPlace && (
            <Pressable
              onPress={() => void Linking.openURL(directionsUrl(event))}
              accessibilityRole="link"
              accessibilityLabel={`Directions to ${event.venue}`}
              style={({ pressed }) => [
                styles.action,
                pressed && styles.pressed,
              ]}
            >
              <Feather name="map-pin" size={20} color={theme.colors.green800} />
              <Text style={styles.actionText}>Directions</Text>
            </Pressable>
          )}
          <Pressable
            onPress={share}
            accessibilityRole="button"
            accessibilityLabel={`Share ${event.title}`}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <Feather name="share" size={20} color={theme.colors.green800} />
            <Text style={styles.actionText}>Share</Text>
          </Pressable>
        </View>

        {event.description && (
          <Text style={styles.description}>{event.description}</Text>
        )}

        {sourceUrl ? (
          <Pressable
            onPress={() => void Linking.openURL(sourceUrl)}
            accessibilityRole="link"
            style={styles.source}
          >
            <Feather name="info" size={14} color={theme.colors.neutral700} />
            <Text style={styles.sourceText}>
              From {event.source.label}, checked{" "}
              {checkedOn(event.source.checked)}.{" "}
              <Text style={styles.sourceLink}>See the original</Text>
            </Text>
          </Pressable>
        ) : (
          <View style={styles.source}>
            <Feather name="info" size={14} color={theme.colors.neutral700} />
            <Text style={styles.sourceText}>
              Sent by {event.source.label} on {checkedOn(event.source.checked)}.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.neutral200,
  },
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  band: {
    height: 120,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  runBy: {
    marginTop: 4,
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    paddingHorizontal: 16,
  },
  line: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 13,
  },
  lineDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.neutral300,
  },
  lineIcon: {
    marginTop: 2,
  },
  lineBody: {
    flex: 1,
    gap: 1,
  },
  lineText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15.5,
    lineHeight: 22,
    color: theme.colors.green1000,
  },
  lineSub: {
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.neutral800,
  },
  dates: {
    gap: 8,
  },
  datesLabel: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 14,
    lineHeight: 19,
    color: theme.colors.neutral900,
  },
  dateChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  dateChip: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.neutral300,
    backgroundColor: theme.colors.white,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  dateChipOn: {
    backgroundColor: theme.colors.green800,
    borderColor: theme.colors.green800,
  },
  dateChipText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: theme.colors.neutral1000,
  },
  dateChipTextOn: {
    color: theme.colors.white,
  },
  book: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: theme.colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  bookText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 16,
    lineHeight: 22,
    color: theme.colors.white,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  action: {
    flex: 1,
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    paddingVertical: 12,
  },
  pressed: {
    opacity: 0.8,
  },
  actionText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 13,
    lineHeight: 17,
    color: theme.colors.green800,
  },
  description: {
    fontFamily: theme.fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: theme.colors.neutral1000,
  },
  source: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  sourceText: {
    flex: 1,
    fontFamily: theme.fonts.body,
    fontSize: 13.5,
    lineHeight: 19,
    color: theme.colors.neutral700,
  },
  sourceLink: {
    fontFamily: theme.fonts.bodyBold,
    color: theme.colors.green800,
    textDecorationLine: "underline",
  },
});
