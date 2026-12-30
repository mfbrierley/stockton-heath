import Feather from "@expo/vector-icons/Feather";
import { useMemo, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import EventRow from "../../components/EventRow";
import {
  whatsOnShowsLaterDay,
  whatsOnToday,
} from "../../utils/previewFeatures";
import {
  FILTER_LABELS,
  type Filter,
  buildList,
  longDate,
  nextOccurrences,
} from "../../utils/whatsOn";
import { PREVIEW_EVENTS } from "../../utils/whatsOnEvents";
import { globalStyles } from "../styles/globalStyles";
import { theme } from "../styles/theme";

const CONTACT_EMAIL = "info@stocktonheathapp.com";

// The What's on tab. Each day's events for the next four weeks, then Later,
// by month, then the weekly events once, by day of the week. Weekly events
// also show under Today and Tomorrow, so tonight's list is complete.
//
// Every kind of event uses the same row; what's different about one shows
// in its line, its tags and the section it is in (utils/whatsOn.ts).
export default function WhatsOn() {
  const today = whatsOnToday();
  const [filter, setFilter] = useState<Filter | null>(null);

  const list = useMemo(
    () => buildList(PREVIEW_EVENTS, today, filter),
    [today, filter],
  );
  const active = filter && list.filters.includes(filter) ? filter : null;
  const empty =
    list.days.length === 0 &&
    list.later.length === 0 &&
    list.weekly.length === 0;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      style={styles.screen}
    >
      {/* The filters sit straight under the heading, as the line under
          Shop Local's heading does there (Matt, 30 Dec 2026: too much
          space under the heading). */}
      <View style={styles.header}>
        <Text style={globalStyles.heading}>What&apos;s on</Text>

        {list.filters.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterRow}
            contentContainerStyle={styles.filterRowContent}
          >
            {list.filters.map((option) => {
              const selected = active === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setFilter(selected ? null : option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[styles.filter, selected && styles.filterOn]}
                >
                  <Text
                    style={[styles.filterText, selected && styles.filterTextOn]}
                  >
                    {FILTER_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {whatsOnShowsLaterDay() && (
        <View style={styles.preview}>
          <Feather name="eye" size={16} color={theme.colors.green800} />
          <Text style={styles.previewText}>
            Preview, shown as it will look on {longDate(today)}. This tab
            isn&apos;t in the live app yet.
          </Text>
        </View>
      )}

      {empty && (
        <View style={styles.card}>
          <Text style={globalStyles.cardTitle}>
            {active
              ? `Nothing under ${FILTER_LABELS[active]} just now`
              : "Nothing on just now"}
          </Text>
          {active && (
            <Pressable onPress={() => setFilter(null)}>
              <Text style={[globalStyles.body, globalStyles.bodyLink]}>
                Show everything
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {list.days.map((day) => (
        <View key={day.date} style={styles.section}>
          <View style={styles.label}>
            <Text style={styles.labelText}>{day.label}</Text>
            <Text style={styles.labelSub}>{day.sub}</Text>
          </View>
          <View style={styles.box}>
            {day.items.map((occurrence, index) => (
              <EventRow
                key={`${occurrence.event.id}-${occurrence.date}`}
                occurrence={occurrence}
                today={today}
                first={index === 0}
              />
            ))}
          </View>
        </View>
      ))}

      {list.later.length > 0 && (
        <View style={styles.section}>
          <View style={styles.label}>
            <Text style={styles.labelText}>Later</Text>
          </View>
          {list.later.map((month) => (
            <View key={month.key} style={styles.group}>
              <Text style={styles.groupTitle}>{month.label}</Text>
              <View style={styles.box}>
                {month.items.map((occurrence, index) => (
                  <EventRow
                    key={`${occurrence.event.id}-${occurrence.date}`}
                    occurrence={occurrence}
                    today={today}
                    first={index === 0}
                    compact
                  />
                ))}
              </View>
            </View>
          ))}
        </View>
      )}

      {list.weekly.length > 0 && (
        <View style={styles.section}>
          <View style={styles.label}>
            <Text style={styles.labelText}>Every week</Text>
          </View>
          {list.weekly.map((day) => (
            <View key={day.weekday} style={styles.group}>
              <Text style={styles.groupTitle}>{day.label}</Text>
              <View style={styles.box}>
                {day.events.map((event, index) => {
                  const next = nextOccurrences(event, today, 1)[0];
                  if (!next) return null;
                  return (
                    <EventRow
                      key={event.id}
                      occurrence={next}
                      today={today}
                      first={index === 0}
                      weeklyList
                    />
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={globalStyles.divider} />
      <Pressable
        onPress={() =>
          void Linking.openURL(
            `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("An event for What's on")}`,
          ).catch(() => {})
        }
      >
        <View style={styles.card}>
          <Text style={globalStyles.cardTitle}>
            Running something in the village?
          </Text>
          <Text style={[globalStyles.body, styles.muted]}>
            Tell us about it and we&apos;ll add it to What&apos;s on. It&apos;s
            free.
          </Text>
          <View style={styles.linkRow}>
            <Text style={[globalStyles.body, globalStyles.bodyLink]}>
              {CONTACT_EMAIL}
            </Text>
            <Feather name="mail" size={14} color={theme.colors.green800} />
          </View>
        </View>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.neutral200,
  },
  page: {
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 20,
  },
  header: {
    gap: 6,
  },
  preview: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: theme.colors.green100,
    borderWidth: 1,
    borderColor: theme.colors.green200,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  previewText: {
    flex: 1,
    fontFamily: theme.fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.green1000,
  },
  filterRow: {
    marginHorizontal: -20,
    flexGrow: 0,
  },
  filterRowContent: {
    paddingHorizontal: 20,
    gap: 8,
  },
  filter: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.neutral300,
  },
  filterOn: {
    backgroundColor: theme.colors.green800,
    borderColor: theme.colors.green800,
  },
  filterText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 14,
    lineHeight: 18,
    color: theme.colors.neutral900,
  },
  filterTextOn: {
    color: theme.colors.white,
  },
  section: {
    gap: 10,
  },
  label: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  labelText: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.green1000,
  },
  labelSub: {
    fontFamily: theme.fonts.body,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.neutral700,
  },
  group: {
    gap: 8,
  },
  groupTitle: {
    fontFamily: theme.fonts.bodyBold,
    fontSize: 14,
    lineHeight: 19,
    color: theme.colors.neutral900,
    marginTop: 4,
    marginHorizontal: 2,
  },
  box: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    overflow: "hidden",
  },
  card: {
    backgroundColor: theme.colors.white,
    borderRadius: 16,
    padding: 20,
    gap: 8,
  },
  muted: {
    color: theme.colors.neutral800,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
});
