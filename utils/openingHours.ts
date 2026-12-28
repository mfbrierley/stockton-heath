import { todayUKDateKey } from "./greenBinSeason";

/**
 * Opening hours of the places on the Village tab. Each place's own page shows
 * its table from here and Village says whether it's open now, so the two
 * can't disagree.
 */

/** 24-hour times, "HH:MM". */
type Hours = { open: string; close: string };

/** null is closed all day. */
type Day = Hours | null;

type Place = {
  /** Usual hours, Monday first. */
  week: [Day, Day, Day, Day, Day, Day, Day];
  /**
   * Bank holidays with no published hours. "closed" where the place is known
   * to shut; "unknown" where it might open, so the app says to check rather
   * than guess.
   */
  bankHolidays: "closed" | "unknown";
  /** Hours published for particular dates, such as Christmas. */
  special?: {
    /** By UK date, "YYYY-MM-DD". Dates not listed keep the usual hours. */
    days: Record<string, Day>;
    /** Shown under the usual hours on the place's page... */
    text: string;
    /** ...up to and including this date. */
    until: string;
  };
};

const hours = (open: string, close: string): Hours => ({ open, close });

const GP_DAY = hours("08:00", "18:30");

/** GP surgeries: weekdays only, and shut on bank holidays. */
const GP_SURGERY: Place = {
  week: [GP_DAY, GP_DAY, GP_DAY, GP_DAY, GP_DAY, null, null],
  bankHolidays: "closed",
};

export const STOCKTON_HEATH_MC_HOURS = GP_SURGERY;
export const LATCHFORD_MC_HOURS = GP_SURGERY;
export const STRETTON_MC_HOURS = GP_SURGERY;

export const POST_OFFICE_HOURS: Place = {
  week: [
    hours("07:30", "17:30"),
    hours("07:30", "17:30"),
    hours("07:30", "12:00"),
    hours("07:30", "17:30"),
    hours("07:30", "17:30"),
    hours("07:30", "14:00"),
    null,
  ],
  bankHolidays: "unknown",
};

/**
 * Broomfields' `special` dates come from LiveWire's Christmas and New Year
 * 2026 timetable poster; its news post says 27 to 30 December are reduced
 * hours, and the poster has Broomfields shut on the 28th. Replace them each
 * December.
 */
export const BROOMFIELDS_HOURS: Place = {
  week: [
    hours("06:00", "22:00"),
    hours("06:00", "22:00"),
    hours("06:00", "22:00"),
    hours("06:00", "22:00"),
    hours("06:00", "18:00"),
    hours("07:30", "17:00"),
    hours("07:30", "17:00"),
  ],
  bankHolidays: "unknown",
  special: {
    days: {
      "2026-12-24": null,
      "2026-12-25": null,
      "2026-12-26": null,
      "2026-12-27": hours("08:00", "16:00"),
      "2026-12-28": null,
      "2026-12-29": hours("08:00", "16:00"),
      "2026-12-30": hours("08:00", "16:00"),
      "2026-12-31": null,
      "2027-01-01": null,
    },
    text: "Christmas and New Year: closed 24, 25, 26, 28 and 31 December and 1 January. Open 8am – 4pm on 27, 29 and 30 December. Usual hours again from Saturday 2 January.",
    until: "2027-01-01",
  },
};

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** Holidays whichever day of the week they fall on (MM-DD). */
const CHRISTMAS_AND_NEW_YEAR = new Set(["12-25", "12-26", "01-01"]);

/** Days many places close early, so the usual hours can't be relied on. */
const EVES = new Set(["12-24", "12-31"]);

/** "18:30" as "6:30pm", and "08:00" as "8am", or "8:00am" when `full`. */
function formatTime(time: string, full = false): string {
  const [h, m] = time.split(":").map(Number);
  const minutes = full || m > 0 ? `:${String(m).padStart(2, "0")}` : "";
  return `${h % 12 || 12}${minutes}${h < 12 ? "am" : "pm"}`;
}

/** The usual week for a place's page: "Monday", "8:00am – 6:30pm". */
export function openingHoursTable(
  place: Place,
): { label: string; hours: string | null }[] {
  return place.week.map((day, i) => ({
    label: WEEKDAYS[i],
    hours:
      day && `${formatTime(day.open, true)} – ${formatTime(day.close, true)}`,
  }));
}

/** The note about holiday hours, while it still matters. */
export function specialHoursText(
  place: Place,
  now = new Date(),
): string | null {
  const { special } = place;
  return special && todayUKDateKey(now) <= special.until ? special.text : null;
}

/** Minutes since midnight, UK time. */
function ukMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  // Some engines write midnight as 24.
  return (get("hour") % 24) * 60 + get("minute");
}

const toMinutes = (time: string): number => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** `days` after a date. At noon UTC, so a clock change can't skip a day. */
function dayAfter(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return {
    dateKey: date.toISOString().slice(0, 10),
    weekday: (date.getUTCDay() + 6) % 7, // Monday is 0
  };
}

/** A place's hours on a date, or "unknown" when they may not be the usual. */
function hoursOn(
  place: Place,
  { dateKey, weekday }: { dateKey: string; weekday: number },
  bankHolidays: Set<string>,
): Day | "unknown" {
  const special = place.special?.days;
  if (special && dateKey in special) return special[dateKey];
  const usual = place.week[weekday];
  if (!usual) return null;
  const monthDay = dateKey.slice(5);
  if (bankHolidays.has(dateKey) || CHRISTMAS_AND_NEW_YEAR.has(monthDay)) {
    return place.bankHolidays === "closed" ? null : "unknown";
  }
  // Somewhere that keeps bank holidays strictly keeps its hours on the eves.
  if (EVES.has(monthDay) && place.bankHolidays === "unknown") return "unknown";
  return usual;
}

/**
 * Whether a place is open, for its row on Village: "Open until 6:30pm",
 * "Closed until 8am", "Closed until 8am tomorrow", "Closed until 8am on
 * Tuesday". On a holiday nobody has published hours for it says so instead.
 */
export function openingText(
  place: Place,
  now: Date,
  bankHolidays: Set<string>,
): string {
  const dateKey = todayUKDateKey(now);
  const minutes = ukMinutes(now);
  const today = hoursOn(place, dayAfter(dateKey, 0), bankHolidays);
  if (today === "unknown") {
    return bankHolidays.has(dateKey)
      ? "Bank holiday, hours may differ"
      : "Hours may differ today";
  }
  if (today && minutes < toMinutes(today.open)) {
    return `Closed until ${formatTime(today.open)}`;
  }
  if (today && minutes < toMinutes(today.close)) {
    return `Open until ${formatTime(today.close)}`;
  }
  // Under a week ahead, so naming the weekday is enough.
  for (let days = 1; days < 7; days++) {
    const day = dayAfter(dateKey, days);
    const next = hoursOn(place, day, bankHolidays);
    if (next === "unknown") break;
    if (next) {
      const when = days === 1 ? "tomorrow" : `on ${WEEKDAYS[day.weekday]}`;
      return `Closed until ${formatTime(next.open)} ${when}`;
    }
  }
  return "Closed now";
}
