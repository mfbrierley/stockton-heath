import AsyncStorage from "@react-native-async-storage/async-storage";
import { isGreenBinSeason, jobDateKey, todayUKDateKey } from "./greenBinSeason";

/**
 * Home's bins card: the next collection day for the saved address, read from
 * the council's bin API the same way the Services tab reads it, and sharing
 * its cache (one copy per address per day), so opening either after the
 * other costs no second request.
 */

export type BinKind = "black" | "blue" | "green" | "food";

const JOB_NAMES: Record<string, BinKind> = {
  "empty bin black 240l": "black",
  "empty bin blue 240l": "blue",
  "empty bin green 240l": "green",
  "empty bin food waste caddy": "food",
};

const ORDER: BinKind[] = ["black", "blue", "green", "food"];

export const BIN_LABELS: Record<BinKind, string> = {
  black: "black bin",
  blue: "blue bin",
  green: "green bin",
  food: "food caddy",
};

export type CollectionDay = {
  /** "YYYY-MM-DD", UK. */
  dateKey: string;
  bins: BinKind[];
};

type CouncilJob = { Name?: string; ScheduledStart?: string };

/** The same key the Services tab caches the council's answer under. */
const cacheKey = (uprn: string) =>
  `binCollections_${uprn}_${new Date().toISOString().slice(0, 10)}`;

/**
 * Whether the council's answer lists any collections. When its systems are
 * down it can answer with an error message or an empty list, and keeping
 * that for the day would hide the bin days after it recovers.
 */
export const hasJobs = (data: any): boolean =>
  Array.isArray(data?.schedule) && data.schedule.length > 0;

/** The council's jobs for an address: today's cached copy, or fetched. */
export async function loadBinSchedule(uprn: string): Promise<CouncilJob[]> {
  try {
    const cached = await AsyncStorage.getItem(cacheKey(uprn));
    const data = cached ? JSON.parse(cached) : null;
    if (hasJobs(data)) return data.schedule;
  } catch {
    // A cache that can't be read is fetched again.
  }
  const response = await fetch(
    `https://www.warrington.gov.uk/bin-collections/get-jobs/${uprn}`,
    { headers: { Referer: "https://www.warrington.gov.uk/" } },
  );
  if (!response.ok) throw new Error(`Bin API ${response.status}`);
  const data = await response.json();
  if (!hasJobs(data)) return [];
  await AsyncStorage.setItem(cacheKey(uprn), JSON.stringify(data));
  return data.schedule;
}

/**
 * Collection days from today on, soonest first, each with its bins. Green bin
 * jobs out of season are left out: the council lists them through the winter
 * but empties none of them (utils/greenBinSeason.ts).
 */
export function upcomingCollectionDays(
  schedule: CouncilJob[],
  todayKey = todayUKDateKey(),
): CollectionDay[] {
  const byDay = new Map<string, Set<BinKind>>();
  for (const job of schedule ?? []) {
    const kind = JOB_NAMES[String(job?.Name ?? "").toLowerCase()];
    if (!kind) continue;
    const dateKey = jobDateKey(job);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey < todayKey) continue;
    if (kind === "green" && !isGreenBinSeason(dateKey)) continue;
    const bins = byDay.get(dateKey) ?? new Set<BinKind>();
    bins.add(kind);
    byDay.set(dateKey, bins);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, bins]) => ({
      dateKey,
      bins: ORDER.filter((kind) => bins.has(kind)),
    }));
}

/** "black bin", "black bin and food caddy", "black bin, blue bin and food caddy". */
export function binList(bins: BinKind[]): string {
  const labels = bins.map((kind) => BIN_LABELS[kind]);
  if (labels.length <= 1) return labels[0] ?? "bins";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

// Date keys are calendar days, so they are worked on at noon UTC, where no
// clock change can move them to another day.
const noon = (dateKey: string) => new Date(`${dateKey}T12:00:00Z`);

export const daysBetween = (fromKey: string, toKey: string) =>
  Math.round((noon(toKey).getTime() - noon(fromKey).getTime()) / 86_400_000);

const addDays = (dateKey: string, days: number) =>
  new Date(noon(dateKey).getTime() + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

const weekday = (dateKey: string) =>
  noon(dateKey).toLocaleDateString("en-GB", {
    weekday: "long",
    timeZone: "UTC",
  });

/** "Mon 28 Dec". */
export const shortDate = (dateKey: string) =>
  noon(dateKey).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/**
 * The parts of a calendar tile: "Wed" over "23", and "Wednesday 23 December"
 * for screen readers.
 */
export function calendarTile(dateKey: string) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    noon(dateKey).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  return {
    weekday: part({ weekday: "short" }),
    day: part({ day: "numeric" }),
    spoken: part({ weekday: "long", day: "numeric", month: "long" }),
  };
}

/** The hour in the UK, 0 to 23. */
const ukHour = (date: Date) =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: "Europe/London",
    }).format(date),
  ) % 24;

/**
 * When the next reminder comes: the backend sends it at 6pm the evening
 * before each collection day. "Reminder at 6pm today", "... tomorrow",
 * "... on Sunday", or null when no collection is listed far enough ahead.
 */
export function nextReminderText(
  days: CollectionDay[],
  now = new Date(),
): string | null {
  const todayKey = todayUKDateKey(now);
  for (const day of days) {
    const eveningKey = addDays(day.dateKey, -1);
    if (eveningKey < todayKey) continue;
    if (eveningKey === todayKey && ukHour(now) >= 18) continue;
    const gap = daysBetween(todayKey, eveningKey);
    if (gap === 0) return "Reminder at 6pm today";
    if (gap === 1) return "Reminder at 6pm tomorrow";
    if (gap < 7) return `Reminder at 6pm on ${weekday(eveningKey)}`;
    return `Reminder at 6pm on ${shortDate(eveningKey)}`;
  }
  return null;
}
