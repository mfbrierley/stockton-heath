// What's on: the shape of an event and the date logic that turns a list of
// events into the tab's sections. No React Native imports, so it can be
// checked on its own.
//
// Every event, whatever kind, is shown with the same row. What varies is
// carried by a few fields, each with one rule for how it shows:
//
// - `when`: once (optionally over several days), on several dates, or every
//   week. A weekly event is listed once under Every week, and also under
//   Today and Tomorrow so tonight's list is complete. An event on several
//   dates shows under each of its days.
// - `price`: "free", a short price for the row plus an optional full line for
//   the page, or left out when it isn't known - then nothing is shown, never
//   "not listed".
// - `booking`: a link gives the page a Book button; tickets sold at the venue
//   is a line on the page and no button.
// - `ages`: a tag on the row only when the event is for a particular age.
// - `area`: the nearby village, shown after the venue, for anything outside
//   Stockton Heath. Events in the village show the venue alone.
// - `source`: where the details came from, shown at the foot of the page,
//   with a link to the original when there is one.

export type EventType =
  | "music"
  | "quiz"
  | "family"
  | "food"
  | "sport"
  | "outdoors"
  | "community"
  | "classes";

export type EventTime = {
  /** "19:00". Left out when the organiser hasn't said. */
  start?: string;
  end?: string;
};

export type EventWhen =
  | ({ kind: "once"; date: string; endDate?: string } & EventTime)
  | { kind: "dates"; dates: ({ date: string } & EventTime)[] }
  | ({
      kind: "weekly";
      /** 0 Sunday to 6 Saturday, as Date.getDay(). */
      weekday: number;
      /** First and last dates it runs, when it doesn't run for good. */
      from?: string;
      until?: string;
    } & EventTime);

export type LocalEvent = {
  id: string;
  title: string;
  type: EventType;
  when: EventWhen;
  venue: string;
  /** The nearby village, for events outside Stockton Heath. */
  area?: string;
  address?: string;
  price?: "free" | { tag: string; detail?: string };
  booking?:
    | { kind: "link"; url: string; label?: string; ahead?: boolean }
    | { kind: "venue"; text: string };
  ages?: { tag?: string; detail: string };
  runBy?: string;
  description?: string;
  /** Where the details came from. No url when the organiser sent them to
   *  the app themselves: the page then says who sent them and when. */
  source: { label: string; url?: string; checked: string };
};

/** One time an event happens. */
export type Occurrence = {
  event: LocalEvent;
  date: string;
  start?: string;
  end?: string;
  /** The last day of an event that runs over several days. */
  endDate?: string;
  /** Started on an earlier day and still on today. */
  onNow?: boolean;
};

// ─── Dates, as "YYYY-MM-DD" in the phone's own time ─────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

export const dateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fromKey = (key: string): Date => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (key: string, days: number): string => {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return dateKey(d);
};

const weekdayOf = (key: string) => fromKey(key).getDay();

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const dayName = (key: string) => DAYS[weekdayOf(key)];
/** "Monday" from 1, as Date.getDay(). */
export const weekdayName = (weekday: number) => DAYS[weekday];
export const shortDay = (key: string) => dayName(key).slice(0, 3);
export const monthName = (key: string) => MONTHS[fromKey(key).getMonth()];
export const shortMonth = (key: string) => monthName(key).slice(0, 3);
export const dayOfMonth = (key: string) => fromKey(key).getDate();

/** "Thu 1 to Sun 4 Jul", or "Wed 30 Jun to Fri 2 Jul" across a month. */
export const dateSpan = (first: string, last: string) =>
  first.slice(0, 7) === last.slice(0, 7)
    ? `${shortDay(first)} ${dayOfMonth(first)} to ${shortDate(last)}`
    : `${shortDate(first)} to ${shortDate(last)}`;

/** "Mon 21 Dec" */
export const shortDate = (key: string) =>
  `${shortDay(key)} ${dayOfMonth(key)} ${shortMonth(key)}`;

/** "Monday 21 December" */
export const longDate = (key: string) =>
  `${dayName(key)} ${dayOfMonth(key)} ${monthName(key)}`;

/** "7pm", "8.30pm", "noon" */
export const formatTime = (time: string): string => {
  const [h, m] = time.split(":").map(Number);
  if (h === 12 && m === 0) return "noon";
  if (h === 0 && m === 0) return "midnight";
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour}${suffix}` : `${hour}.${pad(m)}${suffix}`;
};

/** "7pm to 10.30pm", "7pm", or "" when there is no time. */
export const timeRange = (start?: string, end?: string): string => {
  if (!start) return "";
  return end ? `${formatTime(start)} to ${formatTime(end)}` : formatTime(start);
};

// ─── Occurrences ────────────────────────────────────────────────────────────

/** Every time `event` happens from `first` to `last`, both included. */
export const occurrencesOf = (
  event: LocalEvent,
  first: string,
  last: string,
): Occurrence[] => {
  const { when } = event;
  if (when.kind === "once") {
    const end = when.endDate ?? when.date;
    if (end < first || when.date > last) return [];
    const onNow = when.date < first;
    return [
      {
        event,
        date: onNow ? first : when.date,
        start: when.start,
        end: when.end,
        endDate: when.endDate,
        onNow,
      },
    ];
  }
  if (when.kind === "dates") {
    return when.dates
      .filter((d) => d.date >= first && d.date <= last)
      .map((d) => ({ event, date: d.date, start: d.start, end: d.end }));
  }
  const out: Occurrence[] = [];
  let day = when.from && when.from > first ? when.from : first;
  const stop = when.until && when.until < last ? when.until : last;
  // Step to the first matching weekday, then a week at a time.
  day = addDays(day, (when.weekday - weekdayOf(day) + 7) % 7);
  while (day <= stop) {
    out.push({ event, date: day, start: when.start, end: when.end });
    day = addDays(day, 7);
  }
  return out;
};

const byTime = (a: Occurrence, b: Occurrence) =>
  a.date.localeCompare(b.date) ||
  (a.start ?? "99").localeCompare(b.start ?? "99") ||
  a.event.title.localeCompare(b.event.title);

/** The next `count` times an event happens, from `today`. */
export const nextOccurrences = (
  event: LocalEvent,
  today: string,
  count: number,
): Occurrence[] =>
  occurrencesOf(event, today, addDays(today, 400)).sort(byTime).slice(0, count);

// ─── The tab's sections ─────────────────────────────────────────────────────

/** Days shown one by one; anything after goes under Later, by month. */
export const DAY_WINDOW = 28;

export type Filter =
  | "weekend"
  | "free"
  | "kids"
  | "quiz"
  | "music"
  | "sport"
  | "weekly";

export const FILTER_LABELS: Record<Filter, string> = {
  weekend: "This weekend",
  free: "Free",
  kids: "Kids",
  quiz: "Quiz nights",
  music: "Music",
  sport: "Sport and outdoors",
  weekly: "Every week",
};

const FILTER_ORDER: Filter[] = [
  "weekend",
  "free",
  "kids",
  "quiz",
  "music",
  "sport",
  "weekly",
];

const isKids = (e: LocalEvent) => e.type === "family" || Boolean(e.ages?.tag);

const matchesType = (e: LocalEvent, filter: Filter): boolean => {
  switch (filter) {
    case "free":
      return e.price === "free";
    case "kids":
      return isKids(e) && e.ages?.tag !== "18+" && e.ages?.tag !== "Over 25s";
    case "quiz":
      return e.type === "quiz";
    case "music":
      return e.type === "music";
    case "sport":
      return e.type === "sport" || e.type === "outdoors";
    default:
      return true;
  }
};

/** The Saturday and Sunday of this weekend: today's, or the next one. */
export const weekendDays = (today: string): [string, string] => {
  const wd = weekdayOf(today);
  if (wd === 0) return [addDays(today, -1), today];
  const saturday = addDays(today, 6 - wd);
  return [saturday, addDays(saturday, 1)];
};

export type DaySection = {
  date: string;
  /** "Today", "Tomorrow" or the day's name. */
  label: string;
  /** "Mon 21 Dec" for today and tomorrow, "24 Dec" for the rest. */
  sub: string;
  items: Occurrence[];
};

export type MonthSection = { key: string; label: string; items: Occurrence[] };

export type WeeklySection = {
  weekday: number;
  label: string;
  events: LocalEvent[];
};

export type WhatsOnList = {
  days: DaySection[];
  later: MonthSection[];
  weekly: WeeklySection[];
  /** The filters worth offering: each one that would show something. */
  filters: Filter[];
};

export const buildList = (
  events: LocalEvent[],
  today: string,
  filter: Filter | null,
): WhatsOnList => {
  const tomorrow = addDays(today, 1);
  const windowEnd = addDays(today, DAY_WINDOW - 1);
  const [sat, sun] = weekendDays(today);

  const weekly = events.filter((e) => e.when.kind === "weekly");
  const dated = events.filter((e) => e.when.kind !== "weekly");

  // Everything dated, a year ahead.
  const allDated = dated
    .flatMap((e) => occurrencesOf(e, today, addDays(today, 365)))
    .sort(byTime);
  // Weekly events on the days they join the day lists: today and tomorrow,
  // and the weekend when that's what is asked for.
  const weeklyOn = (days: string[]) =>
    days.length === 0
      ? []
      : weekly
          .flatMap((e) => occurrencesOf(e, days[0], days[days.length - 1]))
          .filter((o) => days.includes(o.date));

  // This weekend: dated events on Saturday or Sunday (or running through
  // them), and the weekly ones on those days.
  const weekendDates = [sat, sun].filter((d) => d >= today);
  const weekendItems = () => [
    ...allDated.filter(
      (o) =>
        weekendDates.includes(o.date) ||
        (o.endDate !== undefined && o.date < sat && o.endDate >= sat),
    ),
    ...weeklyOn(weekendDates),
  ];

  const filters = FILTER_ORDER.filter((f) => {
    if (f === "weekly") return weekly.length > 0;
    if (f === "weekend") return weekendItems().length > 0;
    return events.some((e) => matchesType(e, f));
  });
  const active = filter && filters.includes(filter) ? filter : null;

  let dayItems: Occurrence[];
  let laterItems: Occurrence[];
  let weeklyEvents: LocalEvent[];

  if (active === "weekly") {
    dayItems = [];
    laterItems = [];
    weeklyEvents = weekly;
  } else if (active === "weekend") {
    dayItems = weekendItems();
    laterItems = [];
    weeklyEvents = [];
  } else {
    const keep = (o: Occurrence) => !active || matchesType(o.event, active);
    dayItems = [
      ...allDated.filter((o) => o.date <= windowEnd),
      ...weeklyOn([today, tomorrow]),
    ].filter(keep);
    laterItems = allDated.filter((o) => o.date > windowEnd).filter(keep);
    weeklyEvents = weekly.filter((e) => !active || matchesType(e, active));
  }

  const days: DaySection[] = [];
  for (const o of [...dayItems].sort(byTime)) {
    let section = days.find((d) => d.date === o.date);
    if (!section) {
      const label =
        o.date === today
          ? "Today"
          : o.date === tomorrow
            ? "Tomorrow"
            : dayName(o.date);
      const sub =
        o.date === today || o.date === tomorrow
          ? shortDate(o.date)
          : `${dayOfMonth(o.date)} ${shortMonth(o.date)}`;
      section = { date: o.date, label, sub, items: [] };
      days.push(section);
    }
    section.items.push(o);
  }

  const thisYear = today.slice(0, 4);
  const later: MonthSection[] = [];
  for (const o of laterItems) {
    const key = o.date.slice(0, 7);
    let section = later.find((m) => m.key === key);
    if (!section) {
      const label =
        o.date.slice(0, 4) === thisYear
          ? monthName(o.date)
          : `${monthName(o.date)} ${o.date.slice(0, 4)}`;
      section = { key, label, items: [] };
      later.push(section);
    }
    section.items.push(o);
  }

  // Monday first, as a week reads.
  const order = [1, 2, 3, 4, 5, 6, 0];
  const weeklySections: WeeklySection[] = order
    .map((weekday) => ({
      weekday,
      label: `${DAYS[weekday]}s`,
      events: weeklyEvents
        .filter((e) => e.when.kind === "weekly" && e.when.weekday === weekday)
        .sort((a, b) =>
          ((a.when as { start?: string }).start ?? "99").localeCompare(
            (b.when as { start?: string }).start ?? "99",
          ),
        ),
    }))
    .filter((s) => s.events.length > 0);

  return { days, later, weekly: weeklySections, filters };
};

// ─── What a row says ────────────────────────────────────────────────────────

/** The venue, with the village after it when it's outside Stockton Heath. */
export const placeLine = (e: LocalEvent) =>
  e.area ? `${e.venue}, ${e.area}` : e.venue;

/** "7pm · Mulberry Tree", "Until Sun 4 Jul · Around the village" */
export const metaLine = (o: Occurrence): string => {
  const when = o.onNow
    ? `Until ${shortDate(o.endDate ?? o.date)}`
    : o.endDate
      ? dateSpan(o.date, o.endDate)
      : timeRange(o.start, o.end);
  return [when, placeLine(o.event)].filter(Boolean).join(" \u00b7 ");
};

export type RowTag = {
  label: string;
  icon?: "repeat" | "users" | "calendar" | "external-link";
};

/**
 * The tags under a row after its price: at most two, in this order - Book
 * ahead, the ages, then how it repeats. Anything else is on the event's page.
 */
export const rowTags = (o: Occurrence, today: string): RowTag[] => {
  const e = o.event;
  const tags: RowTag[] = [];
  if (e.booking?.kind === "link" && e.booking.ahead) {
    tags.push({ label: "Book ahead", icon: "external-link" });
  }
  if (e.ages?.tag) tags.push({ label: e.ages.tag, icon: "users" });
  if (e.when.kind === "weekly") {
    tags.push({ label: `Every ${DAYS[e.when.weekday]}`, icon: "repeat" });
  } else if (e.when.kind === "dates") {
    const other = e.when.dates
      .map((d) => d.date)
      .filter((d) => d >= today && d !== o.date)
      .sort()[0];
    if (other) {
      const near = other <= addDays(today, DAY_WINDOW - 1);
      tags.push({
        label: near
          ? `Also ${shortDay(other)} ${dayOfMonth(other)}`
          : "More dates",
        icon: "calendar",
      });
    }
  }
  return tags.slice(0, 2);
};

/** The price on a row: "Free", "£6", "From £10", or nothing when unknown. */
export const priceTag = (e: LocalEvent): string | null =>
  e.price === "free" ? "Free" : (e.price?.tag ?? null);

/** The price on the page, in full. */
export const priceLine = (e: LocalEvent): string | null =>
  e.price === "free" ? "Free" : (e.price?.detail ?? e.price?.tag ?? null);

/** "19 December" from "2026-12-19", for "checked on". */
export const checkedOn = (key: string) =>
  `${dayOfMonth(key)} ${monthName(key)}`;
