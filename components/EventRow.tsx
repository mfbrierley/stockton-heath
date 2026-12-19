import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "../app/styles/theme";
import {
  type EventType,
  type Occurrence,
  dayOfMonth,
  metaLine,
  placeLine,
  priceTag,
  rowTags,
  shortDay,
  shortMonth,
  timeRange,
} from "../utils/whatsOn";

// The colour and icon for each type of event: the square at the start of a
// row and the band at the top of its page. The same eight everywhere, so a
// quiz always looks like a quiz.
export const EVENT_LOOK: Record<
  EventType,
  { colors: [string, string]; ink: string; icon: keyof typeof Feather.glyphMap }
> = {
  music: { colors: ["#EEE6F2", "#D8C8E2"], ink: "#6B4C80", icon: "music" },
  quiz: { colors: ["#F5EBE0", "#DFD5CA"], ink: "#5B5146", icon: "award" },
  family: { colors: ["#E1ECF4", "#BCD3E5"], ink: "#3C6A8C", icon: "smile" },
  food: { colors: ["#F7E6E3", "#EBC9C4"], ink: "#9B4A45", icon: "coffee" },
  sport: { colors: ["#E0F0EE", "#B9DCD7"], ink: "#2F6E66", icon: "activity" },
  outdoors: { colors: ["#EAF2EE", "#CBDFD5"], ink: "#2D6A4F", icon: "sun" },
  community: { colors: ["#F6EDD9", "#E6D3AA"], ink: "#8A6A21", icon: "users" },
  classes: {
    colors: ["#E1ECF4", "#BCD3E5"],
    ink: "#3C6A8C",
    icon: "book-open",
  },
};

export const eventHref = (o: Occurrence): Href =>
  `/whats-on/${o.event.id}?date=${o.date}` as Href;

/**
 * One event in a list. The full row has the type's square, the name, when and
 * where, and the price with at most two tags. The compact row, used under
 * Later, has a date in place of the square and the price in the line.
 */
export default function EventRow({
  occurrence,
  today,
  first = false,
  compact = false,
  weeklyList = false,
}: {
  occurrence: Occurrence;
  today: string;
  first?: boolean;
  compact?: boolean;
  /** Under Every week: the day is the heading, so no repeat tag. */
  weeklyList?: boolean;
}) {
  const { event } = occurrence;
  const look = EVENT_LOOK[event.type];
  const price = priceTag(event);
  const tags = weeklyList ? [] : rowTags(occurrence, today);

  const meta = weeklyList
    ? [timeRange(occurrence.start, occurrence.end), placeLine(event)]
        .filter(Boolean)
        .join(" \u00b7 ")
    : metaLine(occurrence);

  return (
    <Pressable
      onPress={() => router.push(eventHref(occurrence))}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${meta}${price ? `, ${price}` : ""}`}
      style={({ pressed }) => [
        styles.row,
        compact && styles.rowCompact,
        !first && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      {compact ? (
        <View style={styles.dateTile}>
          <Text style={styles.dateTop}>
            {occurrence.endDate
              ? shortMonth(occurrence.date)
              : shortDay(occurrence.date)}
          </Text>
          <Text style={styles.dateNum}>
            {occurrence.endDate
              ? `${dayOfMonth(occurrence.date)}\u2013${dayOfMonth(occurrence.endDate)}`
              : dayOfMonth(occurrence.date)}
          </Text>
        </View>
      ) : (
        <LinearGradient
          colors={look.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.tile}
        >
          <Feather name={look.icon} size={22} color={look.ink} />
        </LinearGradient>
      )}

      <View style={styles.text}>
        <Text style={styles.title}>{event.title}</Text>
        <Text style={styles.meta} numberOfLines={2}>
          {compact && price ? `${meta} \u00b7 ${price}` : meta}
        </Text>
        {!compact && (price || tags.length > 0) && (
          <View style={styles.tags}>
            {price && (
              <View
                style={[
                  styles.price,
                  price === "Free" ? styles.priceFree : styles.pricePaid,
                ]}
              >
                <Text
                  style={[
                    styles.priceText,
                    price === "Free"
                      ? styles.priceTextFree
                      : styles.priceTextPaid,
                  ]}
                >
                  {price}
                </Text>
              </View>
            )}
            {tags.map((tag) => (
              <View key={tag.label} style={styles.tag}>
                {tag.icon && (
                  <Feather
                    name={tag.icon}
                    size={11}
                    color={theme.colors.neutral800}
                  />
                )}
                <Text style={styles.tagText}>{tag.label}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <Feather name="chevron-right" size={18} color={theme.colors.neutral400} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    backgroundColor: theme.colors.white,
  },
  rowCompact: {
    paddingVertical: 10,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.neutral300,
  },
  pressed: {
    opacity: 0.7,
  },
  tile: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  dateTile: {
    width: 48,
    height: 50,
    borderRadius: 10,
    backgroundColor: theme.colors.green100,
    alignItems: "center",
    justifyContent: "center",
  },
  dateTop: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 10.5,
    lineHeight: 13,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: theme.colors.green800,
  },
  dateNum: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 17,
    lineHeight: 22,
    color: theme.colors.green1000,
  },
  text: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: theme.colors.green1000,
  },
  meta: {
    fontFamily: theme.fonts.body,
    fontSize: 13.5,
    lineHeight: 18,
    color: theme.colors.neutral800,
  },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 5,
  },
  price: {
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  priceFree: {
    backgroundColor: theme.colors.green100,
  },
  pricePaid: {
    backgroundColor: theme.colors.neutral200,
  },
  priceText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 12.5,
    lineHeight: 17,
  },
  priceTextFree: {
    color: theme.colors.green800,
  },
  priceTextPaid: {
    color: theme.colors.neutral900,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.neutral300,
    paddingLeft: 7,
    paddingRight: 8,
    paddingVertical: 1,
  },
  tagText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.neutral800,
  },
});
