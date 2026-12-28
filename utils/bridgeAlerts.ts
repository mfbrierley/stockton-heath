import { todayUKDateKey } from "./greenBinSeason";

const MONTHS: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12",
};

/** X's date format, "Sun Apr 19 18:19:05 +0000 2026", as a Date. */
export function parseTwitterDate(dateStr: string): Date {
  const parts = dateStr.split(" ");
  const month = MONTHS[parts[1]] ?? "01";
  const day = (parts[2] ?? "1").padStart(2, "0");
  return new Date(`${parts[5]}-${month}-${day}T${parts[3]}Z`);
}

/** "8:30am", UK time. */
export function shortTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Europe/London",
  })
    .format(date)
    .replace(/\s/g, "")
    .toLowerCase();
}

/**
 * Home's bridge card: "Last closure today at 8:30am", "... yesterday at
 * 5:10pm", or "... on Sat 19 Dec at 8:30am".
 */
export function lastClosureText(alertTime: Date, now = new Date()): string {
  const day = todayUKDateKey(alertTime);
  const today = todayUKDateKey(now);
  const yesterday = todayUKDateKey(new Date(now.getTime() - 86_400_000));
  const when =
    day === today
      ? "today"
      : day === yesterday
        ? "yesterday"
        : `on ${alertTime.toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "Europe/London",
          })}`;
  return `Last closure ${when} at ${shortTime(alertTime)}`;
}
