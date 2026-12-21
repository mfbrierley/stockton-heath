// Anonymous app usage counts: visits, people, screens, time in the app and
// how often each discount was on screen, for the portal's Admin > App usage.
// And, for each business's monthly report: how many different phones saw its
// listing, how often through Offers, and how often its page was opened and
// each of its buttons tapped; and the bin collections advert seen and tapped.
//
// The app keeps a tally of each visit and posts it here when it goes to the
// background (`utils/usageStats.ts` in the app). Only daily totals are kept:
// no IP address, device id or anything else that could tell one phone from
// another is read or stored. People are counted without an id - the phone
// remembers the date of its last visit and says when a visit is its first of
// the day, week or month, and this adds one to that day's total.
//
// The totals live in AppMeta, the key/value table the download link counts
// use, so this needed no migration. Keys look like
//
//   usage|2026-12-14|screen-views|ios|discounts
//   usage|<UK day>|<metric>|<platform>|<detail>
//
// The business counts (`listing-*`, `advert-*`) are kept with the platform
// "all": nothing reads them by phone, and splitting them would double the
// rows.
//
// and the value is a running count. Keys sort by day, so a day's rows (or a
// run of days) are read as a range of the primary key rather than a scan.

import { Prisma, PrismaClient } from "./generated/prisma/client";

const PREFIX = "usage|";
// Every key starts "usage|", and "}" sorts straight after "|", so this is the
// first key past the last usage row.
const PREFIX_END = "usage}";

export const USAGE_PLATFORMS = new Set(["ios", "android"]);
const SOURCES = new Set(["notification", "direct"]);

// The same as App Store Connect: a visit is the app in front for at least two
// seconds. Shorter ones are dropped by the app too.
const MIN_VISIT_MS = 2_000;
// A phone left open on a screen for hours would swamp the average.
const MAX_VISIT_MS = 3 * 60 * 60 * 1000;

// A phone that can't reach the backend keeps its visits and sends them later.
// Past this, they are dropped rather than credited to the wrong day.
const MAX_VISIT_AGE_MS = 8 * 24 * 60 * 60 * 1000;
const MAX_CLOCK_AHEAD_MS = 10 * 60 * 1000;

const MAX_VISITS_PER_REQUEST = 50;
const MAX_SCREENS_PER_VISIT = 60;
const MAX_DISCOUNTS_PER_VISIT = 200;
const MAX_LISTING_ACTIONS_PER_VISIT = 200;
const MAX_ADVERTS_PER_VISIT = 10;

// What can be done with a business, each its own measure `listing-<action>`:
// its own page opened, or its Call, Website, Directions or booking button
// tapped, on its card or its page. Counted once a visit.
export const LISTING_ACTIONS = [
  "page",
  "call",
  "website",
  "directions",
  "book",
] as const;
export type ListingAction = (typeof LISTING_ACTIONS)[number];
const LISTING_ACTION_SET = new Set<string>(LISTING_ACTIONS);

// Anyone can call POST /app-stats, so two ceilings keep a script inventing
// screen names or visits from costing anything much: new rows a day (real use
// was around 150 before the business counts, which add up to a few per listing
// a day), and visits a day (real use is hundreds), which also bounds the
// writes against Turso's monthly allowance.
const MAX_ROWS_PER_DAY = 1_500;
const MAX_VISITS_PER_DAY = 10_000;

const VISIT_LENGTHS: Array<{ name: string; underMs: number }> = [
  { name: "under-10s", underMs: 10_000 },
  { name: "10-30s", underMs: 30_000 },
  { name: "30-60s", underMs: 60_000 },
  { name: "1-3m", underMs: 3 * 60_000 },
  { name: "over-3m", underMs: Number.POSITIVE_INFINITY },
];

const SCREEN_NAME = /^[a-z0-9-]{1,40}$/;
const APP_VERSION = /^\d{1,3}(\.\d{1,3}){1,3}$/;

export const getUKDay = (date: Date): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isListingId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

/** A visit's list of listing ids, each once, anything else dropped. */
const listingIds = (value: unknown): Set<number> => {
  const ids = new Set<number>();
  if (!Array.isArray(value)) return ids;
  for (const id of value.slice(0, MAX_DISCOUNTS_PER_VISIT)) {
    if (isListingId(id)) ids.add(id);
  }
  return ids;
};

/** A visit's list of advert names, each once, anything else dropped. */
const advertNames = (value: unknown): Set<string> => {
  const names = new Set<string>();
  if (!Array.isArray(value)) return names;
  for (const name of value.slice(0, MAX_ADVERTS_PER_VISIT)) {
    if (typeof name === "string" && SCREEN_NAME.test(name)) names.add(name);
  }
  return names;
};

const wholeNumber = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(Math.max(Math.round(value), min), max)
    : null;

// In-memory, so a restart starts the count again - it is a ceiling against
// abuse, not a statistic.
let acceptedDay = "";
let acceptedToday = 0;

const takeVisitAllowance = (today: string): boolean => {
  if (acceptedDay !== today) {
    acceptedDay = today;
    acceptedToday = 0;
  }
  if (acceptedToday >= MAX_VISITS_PER_DAY) return false;
  acceptedToday += 1;
  return true;
};

/**
 * Turns the app's batch of visits into increments, one per key. Anything
 * malformed is skipped rather than rejected, so one bad visit can't hold up
 * the rest. Returns null when the body isn't a batch at all.
 */
export const tallyVisits = (
  body: unknown,
  now = new Date(),
): Map<string, number> | null => {
  if (!isRecord(body) || !Array.isArray(body.visits)) return null;

  const increments = new Map<string, number>();
  const add = (
    day: string,
    metric: string,
    platform: string,
    detail: string,
    amount: number,
  ) => {
    if (amount <= 0) return;
    const key = `${PREFIX}${day}|${metric}|${platform}|${detail}`;
    increments.set(key, (increments.get(key) ?? 0) + amount);
  };

  const today = getUKDay(now);

  for (const visit of body.visits.slice(0, MAX_VISITS_PER_REQUEST)) {
    if (!isRecord(visit)) continue;

    const startedAt = wholeNumber(visit.startedAt, 0, Number.MAX_SAFE_INTEGER);
    if (startedAt === null) continue;
    if (startedAt < now.getTime() - MAX_VISIT_AGE_MS) continue;
    if (startedAt > now.getTime() + MAX_CLOCK_AHEAD_MS) continue;

    const durationMs = wholeNumber(visit.durationMs, 0, MAX_VISIT_MS);
    if (durationMs === null || durationMs < MIN_VISIT_MS) continue;

    const platform = typeof visit.platform === "string" ? visit.platform : "";
    if (!USAGE_PLATFORMS.has(platform)) continue;

    if (!takeVisitAllowance(today)) break;

    // A visit just after midnight on a phone a few seconds fast still lands
    // on today, never tomorrow.
    const day = getUKDay(new Date(Math.min(startedAt, now.getTime())));
    const source =
      typeof visit.source === "string" && SOURCES.has(visit.source)
        ? visit.source
        : "direct";
    const appVersion =
      typeof visit.appVersion === "string" && APP_VERSION.test(visit.appVersion)
        ? visit.appVersion
        : "unknown";
    const length = VISIT_LENGTHS.find(({ underMs }) => durationMs < underMs);

    add(day, "visits", platform, "all", 1);
    add(day, "visit-ms", platform, "all", durationMs);
    add(day, "visit-length", platform, length?.name ?? "over-3m", 1);
    add(day, "source", platform, source, 1);
    add(day, "version", platform, appVersion, 1);

    // The phone's own word that this is its first visit of the day, week,
    // month, or since it started counting. Summed over a day, week or month,
    // each gives the number of different phones in it.
    if (visit.firstToday === true) add(day, "people-day", platform, "all", 1);
    if (visit.firstThisWeek === true) add(day, "people-week", platform, "all", 1);
    if (visit.firstThisMonth === true) add(day, "people-month", platform, "all", 1);
    if (visit.firstEver === true) add(day, "people-new", platform, "all", 1);

    if (Array.isArray(visit.screens)) {
      for (const screen of visit.screens.slice(0, MAX_SCREENS_PER_VISIT)) {
        if (!isRecord(screen)) continue;
        const name = typeof screen.name === "string" ? screen.name : "";
        if (!SCREEN_NAME.test(name)) continue;
        const views = wholeNumber(screen.views, 0, 500) ?? 0;
        const ms = wholeNumber(screen.ms, 0, durationMs) ?? 0;
        add(day, "screen-views", platform, name, views);
        add(day, "screen-ms", platform, name, ms);
      }
    }

    // Once per visit, however many times the card scrolled past.
    for (const id of listingIds(visit.discountsShown)) {
      add(day, "discount-shown", platform, String(id), 1);
    }

    // The business counts, for each listing's monthly report. People the
    // same way as the app's: the phone says which listings this visit is its
    // first sighting of this month, so a month's total is different phones.
    for (const id of listingIds(visit.listingsNewThisMonth)) {
      add(day, "listing-people", "all", String(id), 1);
    }
    for (const id of listingIds(visit.offersShown)) {
      add(day, "listing-offers", "all", String(id), 1);
    }
    if (Array.isArray(visit.listingActions)) {
      const done = new Set<string>();
      for (const note of visit.listingActions.slice(0, MAX_LISTING_ACTIONS_PER_VISIT)) {
        if (!isRecord(note) || !isListingId(note.id)) continue;
        if (typeof note.action !== "string" || !LISTING_ACTION_SET.has(note.action)) {
          continue;
        }
        const key = `${note.action}|${note.id}`;
        if (done.has(key)) continue;
        done.add(key);
        add(day, `listing-${note.action}`, "all", String(note.id), 1);
      }
    }
    for (const name of advertNames(visit.advertsShown)) {
      add(day, "advert-shown", "all", name, 1);
    }
    for (const name of advertNames(visit.advertTaps)) {
      add(day, "advert-tap", "all", name, 1);
    }
  }

  return increments;
};

/** Adds a batch of increments to the stored totals. */
export const recordIncrements = async (
  prisma: PrismaClient,
  increments: Map<string, number>,
): Promise<void> => {
  if (increments.size === 0) return;

  const keys = [...increments.keys()];
  const existing = new Set(
    (
      await prisma.appMeta.findMany({
        where: { key: { in: keys } },
        select: { key: true },
      })
    ).map((row) => row.key),
  );

  // New rows are where the daily ceiling bites: an existing total can always
  // go up, a new screen name only while the day has room.
  const newKeysByDay = new Map<string, string[]>();
  for (const key of keys) {
    if (existing.has(key)) continue;
    const day = key.slice(PREFIX.length, PREFIX.length + 10);
    newKeysByDay.set(day, [...(newKeysByDay.get(day) ?? []), key]);
  }
  for (const [day, newKeys] of newKeysByDay) {
    const rowsThatDay = await prisma.appMeta.count({
      where: { key: { gte: `${PREFIX}${day}|`, lt: `${PREFIX}${day}}` } },
    });
    const room = Math.max(MAX_ROWS_PER_DAY - rowsThatDay, 0);
    for (const key of newKeys.slice(room)) increments.delete(key);
  }
  if (increments.size === 0) return;

  const rows = [...increments].map(
    ([key, amount]) => Prisma.sql`(${key}, ${String(amount)})`,
  );

  // One statement, so two phones reporting at once both count.
  await prisma.$executeRaw`
    INSERT INTO "AppMeta" ("key", "value") VALUES ${Prisma.join(rows)}
    ON CONFLICT ("key") DO UPDATE
    SET "value" = CAST("value" AS INTEGER) + CAST(excluded."value" AS INTEGER)
  `;
};

type MonthTotal = {
  month: string;
  metric: string;
  platform: string;
  detail: string;
  count: number;
};

/**
 * The totals for some measures, per calendar month (YYYY-MM), phone and
 * detail, since counting began. Reads every usage row - the day comes first in
 * the key, so there is no narrower range - but returns only the measures
 * asked for, added up by month: a few dozen rows a month.
 */
const readMonthTotals = async (
  prisma: PrismaClient,
  metrics: readonly string[],
): Promise<MonthTotal[]> => {
  const rows = await prisma.appMeta.findMany({
    where: {
      key: { gte: PREFIX, lt: PREFIX_END },
      OR: metrics.map((metric) => ({ key: { contains: `|${metric}|` } })),
    },
  });

  const totals = new Map<string, MonthTotal>();
  for (const row of rows) {
    const [, day, metric, platform, detail] = row.key.split("|");
    const count = Number.parseInt(row.value, 10);
    if (!day || !metric || !platform || detail === undefined) continue;
    if (!metrics.includes(metric) || !Number.isFinite(count)) continue;
    const month = day.slice(0, 7);
    const key = `${month}|${metric}|${platform}|${detail}`;
    const entry = totals.get(key) ?? { month, metric, platform, detail, count: 0 };
    entry.count += count;
    totals.set(key, entry);
  }

  return [...totals.values()].sort((a, b) => b.month.localeCompare(a.month));
};

export type DiscountMonth = {
  month: string;
  listingId: number;
  platform: string;
  count: number;
};

/** How often each discount was on screen, per month and phone. */
export const readDiscountMonths = async (
  prisma: PrismaClient,
): Promise<DiscountMonth[]> => {
  const totals = await readMonthTotals(prisma, ["discount-shown"]);
  return totals.flatMap(({ month, platform, detail, count }) => {
    const listingId = Number.parseInt(detail, 10);
    return Number.isInteger(listingId) ? [{ month, listingId, platform, count }] : [];
  });
};

/** One listing's month: everything its monthly report counts. */
export type ListingMonth = {
  month: string;
  listingId: number;
  // On screen, once a visit (both phones; `discount-shown`).
  seen: number;
  // Different phones that saw it.
  people: number;
  // Seen while Offers was switched on.
  offers: number;
} & Record<ListingAction, number>;

const LISTING_METRICS = [
  "discount-shown",
  "listing-people",
  "listing-offers",
  ...LISTING_ACTIONS.map((action) => `listing-${action}`),
];

/** A listing's month with nothing counted in it. */
export const emptyListingMonth = (month: string, listingId: number): ListingMonth => ({
  month,
  listingId,
  seen: 0,
  people: 0,
  offers: 0,
  page: 0,
  call: 0,
  website: 0,
  directions: 0,
  book: 0,
});

/** Every listing's report counts, per calendar month, newest month first. */
export const readListingMonths = async (
  prisma: PrismaClient,
): Promise<ListingMonth[]> => {
  const totals = await readMonthTotals(prisma, LISTING_METRICS);
  const listings = new Map<string, ListingMonth>();
  for (const { month, metric, detail, count } of totals) {
    const listingId = Number.parseInt(detail, 10);
    if (!Number.isInteger(listingId)) continue;
    const key = `${month}|${listingId}`;
    const entry = listings.get(key) ?? emptyListingMonth(month, listingId);
    if (metric === "discount-shown") entry.seen += count;
    else if (metric === "listing-people") entry.people += count;
    else if (metric === "listing-offers") entry.offers += count;
    else {
      const action = metric.slice("listing-".length);
      if (LISTING_ACTION_SET.has(action)) entry[action as ListingAction] += count;
    }
    listings.set(key, entry);
  }
  return [...listings.values()].sort((a, b) => b.month.localeCompare(a.month));
};

export type AdvertMonth = {
  month: string;
  advert: string;
  shown: number;
  taps: number;
};

/** Each advert seen and tapped, per calendar month, newest month first. */
export const readAdvertMonths = async (
  prisma: PrismaClient,
): Promise<AdvertMonth[]> => {
  const totals = await readMonthTotals(prisma, ["advert-shown", "advert-tap"]);
  const adverts = new Map<string, AdvertMonth>();
  for (const { month, metric, detail, count } of totals) {
    const key = `${month}|${detail}`;
    const entry = adverts.get(key) ?? { month, advert: detail, shown: 0, taps: 0 };
    if (metric === "advert-shown") entry.shown += count;
    else entry.taps += count;
    adverts.set(key, entry);
  }
  return [...adverts.values()].sort((a, b) => b.month.localeCompare(a.month));
};

export type ScreenMonth = {
  month: string;
  screen: string;
  views: number;
  ms: number;
};

/** Views of each screen and the time spent on it, per month, both phones. */
export const readScreenMonths = async (
  prisma: PrismaClient,
): Promise<ScreenMonth[]> => {
  const totals = await readMonthTotals(prisma, ["screen-views", "screen-ms"]);
  const screens = new Map<string, ScreenMonth>();
  for (const { month, metric, detail, count } of totals) {
    const key = `${month}|${detail}`;
    const entry = screens.get(key) ?? { month, screen: detail, views: 0, ms: 0 };
    if (metric === "screen-views") entry.views += count;
    else entry.ms += count;
    screens.set(key, entry);
  }
  return [...screens.values()].sort((a, b) => b.month.localeCompare(a.month));
};

export type UsageCount = {
  day: string;
  metric: string;
  platform: string;
  detail: string;
  count: number;
};

/**
 * Every usage total from `since` (a UK day, YYYY-MM-DD) to today, newest day
 * first.
 */
export const readUsage = async (
  prisma: PrismaClient,
  since: string,
): Promise<UsageCount[]> => {
  const rows = await prisma.appMeta.findMany({
    where: { key: { gte: `${PREFIX}${since}`, lt: PREFIX_END } },
  });

  return rows
    .flatMap((row) => {
      const [, day, metric, platform, detail] = row.key.split("|");
      const count = Number.parseInt(row.value, 10);
      if (!day || !metric || !platform || !detail) return [];
      if (!Number.isFinite(count)) return [];
      return [{ day, metric, platform, detail, count }];
    })
    .sort((a, b) => b.day.localeCompare(a.day));
};
