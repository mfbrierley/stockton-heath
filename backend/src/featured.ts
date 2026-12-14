// The Featured spot: one business at the top of the Local businesses page,
// sold as bookings of one or three months paid up front and run back to back
// in the order they were bought - first come, first served.
//
// Pure date arithmetic, kept apart from the routes so it can be read (and
// checked) without a database or Stripe. Every date is a UK calendar day as
// "YYYY-MM-DD", which compares correctly as a plain string.

export const FEATURED_MONTHS = [1, 3] as const;
export type FeaturedMonths = (typeof FEATURED_MONTHS)[number];

// How long Checkout keeps the dates for someone paying. Stripe will not let a
// session expire sooner than 30 minutes after it is made; one more minute so
// a slow clock on either side cannot turn the request away.
export const CHECKOUT_HOLD_MS = 31 * 60 * 1000;
// The dates are kept a little past the session's own expiry, so a payment
// that completes in its final second can never find them already resold.
export const HOLD_MARGIN_MS = 5 * 60 * 1000;

export interface BookingDates {
  startsOn: string;
  endsOn: string;
  status: string;
  heldUntil: string | null;
}

export const isFeaturedMonths = (value: unknown): value is FeaturedMonths =>
  (FEATURED_MONTHS as readonly unknown[]).includes(value);

// Whether a booking still takes up its dates: bought, or being paid for
// right now. A hold whose Checkout has run out frees them by itself, even if
// Stripe's "expired" event never arrives.
export const takesUpDates = (booking: BookingDates, now: Date): boolean => {
  if (booking.status === "paid") return true;
  if (booking.status !== "held" || !booking.heldUntil) return false;
  return new Date(booking.heldUntil).getTime() > now.getTime();
};

// Calendar months, as a business reads "one month": 14 January to
// 14 February. A start on the 31st runs to the last day of a shorter month
// rather than spilling into the one after.
export const addMonths = (day: string, months: number): string => {
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date, lastDay));
  return target.toISOString().slice(0, 10);
};

// The first day nobody has. Today if the spot is empty, otherwise the day
// the last booking in the queue ends - a gap left by a cancellation is not
// offered, so the queue stays in the order people joined it.
export const nextFreeStart = (
  today: string,
  bookings: readonly BookingDates[],
  now: Date,
): string =>
  bookings
    .filter((booking) => takesUpDates(booking, now))
    .reduce((latest, booking) => (booking.endsOn > latest ? booking.endsOn : latest), today);

// The booking showing today, if any.
export const runningOn = <T extends BookingDates>(
  today: string,
  bookings: readonly T[],
): T | null =>
  bookings.find(
    (booking) =>
      booking.status === "paid" && booking.startsOn <= today && booking.endsOn > today,
  ) ?? null;

// "14 January 2027", for emails and the portal.
export const featuredDay = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

// The last day shown, which is the day before endsOn: a booking from
// 14 January for a month "runs to 13 February".
export const lastDayShown = (endsOn: string): string => {
  const [year, month, date] = endsOn.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date - 1)).toISOString().slice(0, 10);
};
