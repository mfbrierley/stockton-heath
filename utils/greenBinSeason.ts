/**
 * Green bins (garden waste) are a paid, seasonal service: Warrington Borough
 * Council empties them from early March to early December and not at all in
 * the winter. Its bin API doesn't say so. For an address that subscribes it
 * carries on listing a green bin job every fortnight through the winter,
 * "Not Started" like every real job, with nothing to tell them apart (in
 * December 2026 a resident was shown a green bin collection on 23 December,
 * after the season had ended on 4 December). So the app knows the season
 * itself and ignores green bin jobs outside it.
 *
 * Add each year's dates when the council publishes them; it opens the next
 * year's subscriptions in December. Keep in step with
 * `backend/src/greenBinSeason.ts`, which keeps the 6pm reminders quiet.
 */
export const GREEN_BIN_SEASONS: Record<number, { start: string; end: string }> =
  {
    // Council news, 24 February 2026: "from 3 March until 4 December 2026".
    2026: { start: "2026-03-03", end: "2026-12-04" },
    // Subscriptions opened 16 December 2026 for 2 March to 3 December 2027.
    2027: { start: "2027-03-02", end: "2027-12-03" },
  };

/**
 * A year not listed above: "March to December", in the council's words,
 * ending no later than the latest it has used (8 December, in 2023) plus a
 * couple of days. Better to show a stray date in early December than to hide
 * a real collection.
 */
const DEFAULT_SEASON = { start: "03-01", end: "12-10" };

function seasonFor(year: number) {
  return (
    GREEN_BIN_SEASONS[year] ?? {
      start: `${year}-${DEFAULT_SEASON.start}`,
      end: `${year}-${DEFAULT_SEASON.end}`,
    }
  );
}

/** Whether green bins are emptied at all on a date ("YYYY-MM-DD", UK). */
export function isGreenBinSeason(dateKey: string): boolean {
  const { start, end } = seasonFor(Number(dateKey.slice(0, 4)));
  return dateKey >= start && dateKey <= end;
}

/**
 * The date of a council job as the council wrote it ("YYYY-MM-DD"). Its
 * `ScheduledStart` is UK local time with no offset, such as
 * "2026-12-23T07:00:00", so the first ten characters are the UK date
 * whatever time zone this runs in.
 */
export function jobDateKey(job: { ScheduledStart?: string }): string {
  return String(job?.ScheduledStart ?? "").slice(0, 10);
}

/** Today's date in the UK, "YYYY-MM-DD". */
export function todayUKDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
