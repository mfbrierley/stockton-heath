import { useEffect, useState } from "react";
import { theme } from "../app/styles/theme";

type Status =
  | "open"
  | "closing-soon"
  | "opening-soon"
  | "closed"
  | "closed-for-good";

/** The council's three community recycling centres. */
export type RecyclingCentre = "stocktonHeath" | "woolston" | "gatewarth";

type Hours = { open: number; close: number };

/** Every centre is shut on these days (MM-DD). */
const FIXED_CLOSURE_DATES = new Set(["12-25", "12-26", "01-01"]);

/** Every centre closes at 4pm on these days (MM-DD), whatever its usual time. */
const EARLY_CLOSE_DATES = new Set(["12-24", "12-31"]);
const EARLY_CLOSE_HOUR = 16;

/**
 * Stockton Heath (Sandy Lane) closes for good on 31 January 2027, after a
 * council Cabinet decision in September 2026. The council's page says it
 * "will close permanently on 31 January 2027"; read here as its last day,
 * so it shows as closed for good from 1 February.
 */
export const STOCKTON_HEATH_LAST_DAY = "2027-01-31";

const SOON_THRESHOLD_MINS = 30;

function getUKTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "long",
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = get("weekday");

  return {
    month: parseInt(get("month"), 10),
    hour: parseInt(get("hour"), 10),
    minute: parseInt(get("minute"), 10),
    isWeekend: weekday === "Saturday" || weekday === "Sunday",
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
    mmdd: `${get("month")}-${get("day")}`,
  };
}

type DayParts = ReturnType<typeof getUKTimeParts>;

function getTomorrowUKParts() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return getUKTimeParts(tomorrow);
}

/** True once Stockton Heath (Sandy Lane) has shut for good, in UK time. */
export function isStocktonHeathClosedForGood(date = new Date()): boolean {
  return getUKTimeParts(date).dateKey > STOCKTON_HEATH_LAST_DAY;
}

/** A centre's usual hours on a day, before Christmas and closures are applied. */
function usualHours(
  centre: RecyclingCentre,
  day: DayParts,
  isBankHoliday: boolean,
): Hours {
  const weekendOrBankHoliday = day.isWeekend || isBankHoliday;
  switch (centre) {
    case "stocktonHeath": {
      // 10am-6pm at weekends and on bank holidays from April to September,
      // 10am-4pm otherwise.
      const isSummer = day.month >= 4 && day.month <= 9;
      return isSummer && weekendOrBankHoliday
        ? { open: 10, close: 18 }
        : { open: 10, close: 16 };
    }
    case "woolston":
      return weekendOrBankHoliday
        ? { open: 8, close: 18 }
        : { open: 10, close: 16 };
    case "gatewarth":
      return { open: 8, close: 18 };
  }
}

export function getDayHours(
  centre: RecyclingCentre,
  day: DayParts,
  isBankHoliday: boolean,
): Hours | null {
  if (centre === "stocktonHeath" && day.dateKey > STOCKTON_HEATH_LAST_DAY) {
    return null;
  }
  if (FIXED_CLOSURE_DATES.has(day.mmdd)) return null;
  const hours = usualHours(centre, day, isBankHoliday);
  if (EARLY_CLOSE_DATES.has(day.mmdd)) {
    return { open: hours.open, close: Math.min(hours.close, EARLY_CLOSE_HOUR) };
  }
  return hours;
}

function computeStatus(
  hour: number,
  minute: number,
  hours: Hours | null,
): Status {
  if (!hours) return "closed";
  const current = hour * 60 + minute;
  const open = hours.open * 60;
  const close = hours.close * 60;
  if (current >= close) return "closed";
  if (current >= close - SOON_THRESHOLD_MINS) return "closing-soon";
  if (current >= open) return "open";
  if (current >= open - SOON_THRESHOLD_MINS) return "opening-soon";
  return "closed";
}

export function formatHour(h: number): string {
  if (h === 0) return "12am";
  if (h === 12) return "12pm";
  return h > 12 ? `${h - 12}pm` : `${h}am`;
}

export type StatusConfig = {
  label: string;
  color: string;
  bg: string;
  icon: string;
};

export const STATUS_CONFIG: Record<Status, StatusConfig> = {
  open: {
    label: "Open now",
    color: theme.colors.statusGreen,
    bg: "#DCFCE7",
    icon: "checkmark-circle",
  },
  "closing-soon": {
    label: "Closing soon",
    color: theme.colors.statusAmber,
    bg: "#FEF3C7",
    icon: "time",
  },
  "opening-soon": {
    label: "Opening soon",
    color: theme.colors.statusAmber,
    bg: "#FEF3C7",
    icon: "time",
  },
  closed: {
    label: "Closed",
    color: theme.colors.statusRed,
    bg: "#FEE2E2",
    icon: "close-circle",
  },
  "closed-for-good": {
    label: "Closed permanently",
    color: theme.colors.statusRed,
    bg: "#FEE2E2",
    icon: "close-circle",
  },
};

/** England and Wales bank holidays from GOV.UK, fetched once per screen. */
function useBankHolidays(): Set<string> {
  const [bankHolidays, setBankHolidays] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("https://www.gov.uk/bank-holidays.json")
      .then((r) => r.json())
      .then((data) => {
        const dates = new Set<string>(
          (data["england-and-wales"].events as { date: string }[]).map(
            (e) => e.date,
          ),
        );
        setBankHolidays(dates);
      })
      .catch(() => {});
  }, []);

  return bankHolidays;
}

export function useRecyclingCentreHours(centre: RecyclingCentre) {
  const bankHolidays = useBankHolidays();
  const [timeParts, setTimeParts] = useState(getUKTimeParts);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimeParts(getUKTimeParts());
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  const closedForGood =
    centre === "stocktonHeath" &&
    timeParts.dateKey > STOCKTON_HEATH_LAST_DAY;

  const todayHours = getDayHours(
    centre,
    timeParts,
    bankHolidays.has(timeParts.dateKey),
  );
  const status: Status = closedForGood
    ? "closed-for-good"
    : computeStatus(timeParts.hour, timeParts.minute, todayHours);
  const statusConfig = STATUS_CONFIG[status];

  const isPostClose =
    status === "closed" &&
    todayHours !== null &&
    timeParts.hour * 60 + timeParts.minute >= todayHours.close * 60;

  const tomorrowParts = getTomorrowUKParts();
  const tomorrowHours = getDayHours(
    centre,
    tomorrowParts,
    bankHolidays.has(tomorrowParts.dateKey),
  );

  return { todayHours, tomorrowHours, statusConfig, isPostClose, closedForGood };
}
