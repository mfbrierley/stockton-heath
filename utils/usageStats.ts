import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { AppState, type AppStateStatus, Platform } from "react-native";

// Anonymous usage counts for the owner's Admin > App usage page in the
// portal: visits, how many different phones, which screens and for how long,
// whether a visit started from a notification, and which discounts were on
// screen. Totals only reach the backend (POST /app-stats, src/appUsage.ts).
//
// For each business's monthly report, too: how often its listing was on
// screen, by how many different phones, how often through Offers, and who
// opened its page or tapped its Call, Website, Directions or booking button.
// Each of those counts once a visit, however many times it happens in it. The
// bin collections advert's sponsor gets the same: seen, and tapped.
//
// Nothing that identifies the phone is kept or sent. To count people without
// an id, the phone remembers the UK date of its last visit. A visit says
// whether it is the phone's first of the day, the week or the month, and the
// backend adds those up. Businesses are counted the same way: the phone
// remembers which listings it has seen this month, and a visit says which of
// its listings it is the first sighting of. That list never leaves the phone
// and starts again each month.
//
// A visit is the app in front for at least two seconds - App Store Connect's
// rule for a session, so the two can be compared. Each tally is saved before
// it is sent and sent again on the next visit if the backend can't be
// reached.
//
// Under the UK's statistics exception to the cookie rules (Data (Use and
// Access) Act 2025) this needs no consent pop-up, but it does need a simple
// way to say no: the switch on the About screen, on by default. Turning it off
// stops the counting there and then and forgets the date and anything unsent.
// The privacy policy on the website describes all of this; keep the two in
// step.

const ENABLED_KEY = "usageStats.enabled";
const LAST_VISIT_DAY_KEY = "usageStats.lastVisitDay";
const QUEUE_KEY = "usageStats.queue";
// The listings this phone has seen this month: { month: "YYYY-MM", ids }.
const LISTINGS_SEEN_KEY = "usageStats.listingsSeen";
// The visit in progress, saved as it goes, so one ended by the phone closing
// the app (swiped away from the app switcher on an iPhone sends no
// "background") is still counted, up to the last moment saved, on the next
// launch.
const CURRENT_KEY = "usageStats.current";

const MIN_VISIT_MS = 2_000;
// A notification tap and the app coming to the front arrive in either order,
// a moment apart.
const NOTIFICATION_WINDOW_MS = 30_000;
// Visits waiting to be sent. Past this the oldest go: the backend drops
// anything over eight days old anyway.
const MAX_QUEUE = 50;
// Far more listings than the app has; a ceiling on what is kept, not a limit
// anyone should reach.
const MAX_LISTINGS_SEEN = 1_000;
const SEND_TIMEOUT_MS = 10_000;

type Platformish = "ios" | "android";

type ScreenTally = { views: number; ms: number };

/** Something done with a business, for its monthly report: its own page
 * opened, or one of its buttons tapped (on its card or its page). */
export type ListingAction = "page" | "call" | "website" | "directions" | "book";

type ListingActionNote = { id: number; action: ListingAction };

type Visit = {
  startedAt: number;
  lastSeenAt: number;
  day: string;
  platform: Platformish;
  appVersion: string;
  source: "notification" | "direct";
  firstToday: boolean;
  firstThisWeek: boolean;
  firstThisMonth: boolean;
  firstEver: boolean;
  screens: Record<string, ScreenTally>;
  // Every listing at least half on screen on Shop Local, Free rows included,
  // or among Home's offers.
  // Called discounts from before Local businesses; the backend's name too.
  discountsShown: number[];
  // Those seen while Offers was switched on.
  offersShown: number[];
  // Those this visit is the phone's first sighting of this month.
  listingsNewThisMonth: number[];
  listingActions: ListingActionNote[];
  // Adverts at least half on screen, and tapped, by the advert's name.
  advertsShown: string[];
  advertTaps: string[];
};

// What the backend receives for each visit.
type VisitReport = Omit<Visit, "lastSeenAt" | "day" | "screens"> & {
  durationMs: number;
  screens: ({ name: string } & ScreenTally)[];
};

const platform: Platformish | null =
  Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : null;
const appVersion = Constants.expoConfig?.version ?? "unknown";

let started = false;
let enabled = false;
let lastVisitDay: string | null = null;
let current: Visit | null = null;
// The screen on show, followed even between visits so that a visit starting
// on it counts it.
let screen: { name: string; since: number } | null = null;
let notificationTapAt = 0;
let listingsSeen: { month: string; ids: Set<number> } = {
  month: "",
  ids: new Set(),
};

// Storage and sending happen one at a time, in order, so a quick trip to the
// background and back can't interleave two writes of the queue.
let chain: Promise<void> = Promise.resolve();
const inOrder = (task: () => Promise<void>): Promise<void> => {
  chain = chain.then(task).catch((error) => {
    console.warn("Usage stats:", error);
  });
  return chain;
};

/** The UK calendar date of a moment, as YYYY-MM-DD. */
export const ukDay = (time: number): string => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(time));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

/** The Monday starting the week a YYYY-MM-DD date is in. The portal groups
 * weeks the same way. */
export const weekOf = (day: string): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
};

/** Which of the day, week and month a visit on `day` is the phone's first of,
 * given the day of its last visit. */
export const firstOf = (day: string, last: string | null) => ({
  firstToday: last !== day,
  firstThisWeek: last === null || weekOf(last) !== weekOf(day),
  firstThisMonth: last === null || last.slice(0, 7) !== day.slice(0, 7),
  firstEver: last === null,
});

/** Whether at least half of something is on screen, given where it sits on a
 * scrolling page, where the page is scrolled to and how tall the screen is.
 * What "seen" means for a listing or an advert. */
export const halfOnScreen = (
  itemTop: number,
  itemHeight: number,
  viewTop: number,
  viewHeight: number,
): boolean => {
  if (itemHeight <= 0 || viewHeight <= 0) return false;
  const onScreen =
    Math.min(itemTop + itemHeight, viewTop + viewHeight) -
    Math.max(itemTop, viewTop);
  return onScreen >= itemHeight / 2;
};

/** The name a screen is counted under: the first part of its path, so every
 * fuel station counts as "fuel-station", and "home" for the Home tab. */
export const screenName = (pathname: string): string => {
  const first = pathname.split("/").find((part) => part.length > 0) ?? "home";
  return (
    first
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .slice(0, 40) || "home"
  );
};

const readQueue = async (): Promise<VisitReport[]> => {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

const countView = (visit: Visit, name: string) => {
  const tally = (visit.screens[name] ??= { views: 0, ms: 0 });
  tally.views += 1;
};

// Adds the time on the current screen so far to the visit, and starts that
// screen's clock again from now.
const closeScreenTime = (now: number) => {
  if (!screen) return;
  if (current) {
    const tally = (current.screens[screen.name] ??= { views: 0, ms: 0 });
    tally.ms += Math.max(now - screen.since, 0);
  }
  screen.since = now;
};

const saveCurrent = () => {
  const snapshot = current ? JSON.stringify(current) : null;
  void inOrder(async () => {
    if (snapshot) await AsyncStorage.setItem(CURRENT_KEY, snapshot);
    else await AsyncStorage.removeItem(CURRENT_KEY);
  });
};

const beginVisit = (now: number) => {
  if (!enabled || !platform || current) return;
  const day = ukDay(now);
  current = {
    startedAt: now,
    lastSeenAt: now,
    day,
    platform,
    appVersion,
    source:
      now - notificationTapAt < NOTIFICATION_WINDOW_MS ? "notification" : "direct",
    ...firstOf(day, lastVisitDay),
    screens: {},
    discountsShown: [],
    offersShown: [],
    listingsNewThisMonth: [],
    listingActions: [],
    advertsShown: [],
    advertTaps: [],
  };
  if (screen) {
    screen.since = now;
    countView(current, screen.name);
  }
  saveCurrent();
};

// The report for a finished visit, or null if it was too short to count. A
// visit that counts becomes the phone's last one straight away, before
// anything is saved, so a visit starting a moment later already knows it is
// not the first of the day.
const finishVisit = (visit: Visit, endedAt: number): VisitReport | null => {
  const durationMs = endedAt - visit.startedAt;
  if (durationMs < MIN_VISIT_MS) return null;
  lastVisitDay = visit.day;
  // A visit saved by an older copy of the app has none of these.
  const listingsNewThisMonth = visit.listingsNewThisMonth ?? [];
  const month = visit.day.slice(0, 7);
  if (listingsSeen.month !== month) listingsSeen = { month, ids: new Set() };
  for (const id of listingsNewThisMonth) listingsSeen.ids.add(id);
  return {
    startedAt: visit.startedAt,
    durationMs,
    platform: visit.platform,
    appVersion: visit.appVersion,
    source: visit.source,
    firstToday: visit.firstToday,
    firstThisWeek: visit.firstThisWeek,
    firstThisMonth: visit.firstThisMonth,
    firstEver: visit.firstEver,
    screens: Object.entries(visit.screens).map(([name, tally]) => ({
      name,
      ...tally,
    })),
    discountsShown: visit.discountsShown,
    offersShown: visit.offersShown ?? [],
    listingsNewThisMonth,
    listingActions: visit.listingActions ?? [],
    advertsShown: visit.advertsShown ?? [],
    advertTaps: visit.advertTaps ?? [],
  };
};

// The listings seen this month as they stand now, to save with a report.
// Taken when the visit ends, not when the save gets its turn.
const listingsSeenSnapshot = (): string =>
  JSON.stringify({
    month: listingsSeen.month,
    ids: [...listingsSeen.ids].slice(-MAX_LISTINGS_SEEN),
  });

const readListingsSeen = (saved: string | null) => {
  try {
    const parsed = JSON.parse(saved ?? "null");
    if (typeof parsed?.month === "string" && Array.isArray(parsed.ids)) {
      return {
        month: parsed.month,
        ids: new Set<number>(
          parsed.ids.filter((id: unknown) => typeof id === "number"),
        ),
      };
    }
  } catch {
    // Unreadable: start the month's list again.
  }
  return { month: "", ids: new Set<number>() };
};

const queueReport = async (
  report: VisitReport,
  day: string,
  seenThisMonth: string,
) => {
  await AsyncStorage.multiSet([
    [LAST_VISIT_DAY_KEY, day],
    [LISTINGS_SEEN_KEY, seenThisMonth],
  ]);
  const queue = await readQueue();
  queue.push(report);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE)));
};

const endVisit = (now: number) => {
  if (!current) return;
  closeScreenTime(now);
  const visit = current;
  current = null;
  const report = finishVisit(visit, now);
  const seenThisMonth = listingsSeenSnapshot();
  void inOrder(async () => {
    await AsyncStorage.removeItem(CURRENT_KEY);
    if (report) await queueReport(report, visit.day, seenThisMonth);
  });
  void send();
};

const send = () =>
  inOrder(async () => {
    const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
    if (!enabled || !backendUrl) return;
    const queue = await readQueue();
    if (queue.length === 0) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    let status: number;
    try {
      const response = await fetch(`${backendUrl}/app-stats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visits: queue }),
        signal: controller.signal,
      });
      status = response.status;
    } catch {
      return; // Offline or timed out: kept for next time.
    } finally {
      clearTimeout(timer);
    }

    // Recorded, or a batch the backend will never take (400, 413): either way
    // it goes. Anything else - a 500, or a 404 from a backend not yet
    // updated - is kept and tried again on the next visit.
    if (status < 300 || status === 400 || status === 413) {
      await AsyncStorage.removeItem(QUEUE_KEY);
    }
  });

const onAppStateChange = (state: AppStateStatus) => {
  const now = Date.now();
  if (state === "active") {
    beginVisit(now);
    void send();
  } else if (state === "background") {
    endVisit(now);
  } else if (current) {
    // iPhone's "inactive": Control Centre, a call, the app switcher. Still the
    // same visit, but the app can be closed from here without warning.
    closeScreenTime(now);
    current.lastSeenAt = now;
    saveCurrent();
  }
};

/** Starts counting. Called once, as the app starts. */
export const startUsageStats = async (): Promise<void> => {
  if (started || !platform) return;
  started = true;

  try {
    const [[, savedEnabled], [, savedDay], [, savedCurrent], [, savedSeen]] =
      await AsyncStorage.multiGet([
        ENABLED_KEY,
        LAST_VISIT_DAY_KEY,
        CURRENT_KEY,
        LISTINGS_SEEN_KEY,
      ]);
    enabled = savedEnabled !== "false";
    lastVisitDay = savedDay;
    listingsSeen = readListingsSeen(savedSeen);

    // A visit the phone ended without saying so, counted up to when it was
    // last seen.
    if (savedCurrent) {
      await AsyncStorage.removeItem(CURRENT_KEY);
      const visit = JSON.parse(savedCurrent) as Visit;
      if (enabled && typeof visit?.startedAt === "number") {
        const report = finishVisit(visit, visit.lastSeenAt);
        if (report) {
          await queueReport(report, visit.day, listingsSeenSnapshot());
        }
      }
    }
  } catch (error) {
    console.warn("Usage stats could not start:", error);
    return;
  }

  AppState.addEventListener("change", onAppStateChange);
  if (AppState.currentState === "active") beginVisit(Date.now());
  void send();
};

/** Counts a screen as seen. Called whenever the route changes. */
export const trackScreen = (name: string): void => {
  if (screen?.name === name) return;
  const now = Date.now();
  closeScreenTime(now);
  screen = { name, since: now };
  if (current) {
    countView(current, name);
    current.lastSeenAt = now;
    saveCurrent();
  }
};

/** Marks the visit as started by tapping a notification. */
export const noteNotificationTap = (): void => {
  notificationTapAt = Date.now();
  if (current && notificationTapAt - current.startedAt < NOTIFICATION_WINDOW_MS) {
    current.source = "notification";
  }
};

/** Counts a listing as on screen during this visit: a Premium card or a Free
 * row on Shop Local, or an offer on Home. `viaOffers` when Offers is switched
 * on on Shop Local. */
export const noteDiscountShown = (listingId: number, viaOffers = false): void => {
  if (!current) return;
  if (!current.discountsShown.includes(listingId)) {
    current.discountsShown.push(listingId);
    const seenThisMonth =
      listingsSeen.month === current.day.slice(0, 7) &&
      listingsSeen.ids.has(listingId);
    if (!seenThisMonth) current.listingsNewThisMonth.push(listingId);
  }
  if (viaOffers && !current.offersShown.includes(listingId)) {
    current.offersShown.push(listingId);
  }
};

/** Counts a business's page opened, or one of its buttons tapped, during this
 * visit. Call it before the button opens anything: the phone leaving the app
 * for the dialler or the browser ends the visit. */
export const noteListingAction = (
  listingId: number,
  action: ListingAction,
): void => {
  if (!current) return;
  const done = current.listingActions.some(
    (note) => note.id === listingId && note.action === action,
  );
  if (!done) current.listingActions.push({ id: listingId, action });
};

/** Counts an advert as at least half on screen during this visit. */
export const noteAdvertShown = (advert: string): void => {
  if (!current || current.advertsShown.includes(advert)) return;
  current.advertsShown.push(advert);
};

/** Counts a tap on an advert during this visit. */
export const noteAdvertTap = (advert: string): void => {
  if (!current || current.advertTaps.includes(advert)) return;
  current.advertTaps.push(advert);
};

export const getUsageStatsEnabled = async (): Promise<boolean> =>
  (await AsyncStorage.getItem(ENABLED_KEY)) !== "false";

/** The About screen's switch. Off forgets everything kept for counting. */
export const setUsageStatsEnabled = async (on: boolean): Promise<void> => {
  enabled = on;
  if (on) {
    await AsyncStorage.setItem(ENABLED_KEY, "true");
    if (started && AppState.currentState === "active") beginVisit(Date.now());
    return;
  }
  current = null;
  lastVisitDay = null;
  listingsSeen = { month: "", ids: new Set() };
  await inOrder(async () => {
    await AsyncStorage.setItem(ENABLED_KEY, "false");
    await AsyncStorage.multiRemove([
      LAST_VISIT_DAY_KEY,
      QUEUE_KEY,
      CURRENT_KEY,
      LISTINGS_SEEN_KEY,
    ]);
  });
};
