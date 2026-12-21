// Green bins (garden waste) are a paid, seasonal service: Warrington Borough
// Council empties them from early March to early December and not at all in
// the winter. Its bin API doesn't say so. For an address that subscribes it
// carries on listing a green bin job every fortnight through the winter,
// "Not Started" like every real job, with nothing to tell them apart. Left
// alone, the 6pm reminder would tell subscribers to put out a green bin that
// nobody is coming for (December 2026: one was listed for 23 December, after
// the season had ended on 4 December).
//
// Mirrors the app's `utils/greenBinSeason.ts`, which keeps the green bin
// tile from showing those dates; keep the two in step. Add each year's dates
// when the council publishes them; it opens the next year's subscriptions in
// December.
export const GREEN_BIN_SEASONS: Record<number, { start: string; end: string }> =
  {
    // Council news, 24 February 2026: "from 3 March until 4 December 2026".
    2026: { start: "2026-03-03", end: "2026-12-04" },
    // Subscriptions opened 16 December 2026 for 2 March to 3 December 2027.
    2027: { start: "2027-03-02", end: "2027-12-03" },
  };

// A year not listed above: "March to December", in the council's words,
// ending no later than the latest it has used (8 December, in 2023) plus a
// couple of days. Better a stray reminder in early December than a missed
// collection.
const DEFAULT_SEASON = { start: "03-01", end: "12-10" };

/** Whether green bins are emptied at all on a date ("YYYY-MM-DD", UK). */
export const isGreenBinSeason = (dateKey: string): boolean => {
  const year = Number(dateKey.slice(0, 4));
  const { start, end } = GREEN_BIN_SEASONS[year] ?? {
    start: `${year}-${DEFAULT_SEASON.start}`,
    end: `${year}-${DEFAULT_SEASON.end}`,
  };
  return dateKey >= start && dateKey <= end;
};

/** Whether a council job is a green bin one ("Empty Bin GREEN 240L"). */
export const isGreenBinJob = (name: string): boolean =>
  name.toLowerCase().includes("green");
