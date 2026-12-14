// Anonymous app usage counts: visits, people, screens, time in the app and
// how often each discount was on screen, for the portal's Admin > App usage.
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

// Anyone can call POST /app-stats, so two ceilings keep a script inventing
// screen names or visits from costing anything much: new rows a day (real use
// is around 150), and visits a day (real use is hundreds), which also bounds
// the writes against Turso's monthly allowance.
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
    if (Array.isArray(visit.discountsShown)) {
      const ids = new Set<number>();
      for (const id of visit.discountsShown.slice(0, MAX_DISCOUNTS_PER_VISIT)) {
        if (typeof id === "number" && Number.isInteger(id) && id > 0) ids.add(id);
      }
      for (const id of ids) add(day, "discount-shown", platform, String(id), 1);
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
