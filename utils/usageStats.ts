import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { AppState, type AppStateStatus, Platform } from "react-native";

// Anonymous usage counts for the owner's Admin > App usage page in the
// portal: visits, how many different phones, which screens and for how long,
// whether a visit started from a notification, and which discounts were on
// screen. Totals only reach the backend (POST /app-stats, src/appUsage.ts).
//
// Nothing that identifies the phone is kept or sent. To count people without
// an id, the phone remembers one thing between visits: the UK date of its last
// one. A visit says whether it is the phone's first of the day, the week or
// the month, and the backend adds those up.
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
const SEND_TIMEOUT_MS = 10_000;

type Platformish = "ios" | "android";

type ScreenTally = { views: number; ms: number };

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
  discountsShown: number[];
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
  };
};

const queueReport = async (report: VisitReport, day: string) => {
  await AsyncStorage.setItem(LAST_VISIT_DAY_KEY, day);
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
  void inOrder(async () => {
    await AsyncStorage.removeItem(CURRENT_KEY);
    if (report) await queueReport(report, visit.day);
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
    const [[, savedEnabled], [, savedDay], [, savedCurrent]] =
      await AsyncStorage.multiGet([ENABLED_KEY, LAST_VISIT_DAY_KEY, CURRENT_KEY]);
    enabled = savedEnabled !== "false";
    lastVisitDay = savedDay;

    // A visit the phone ended without saying so, counted up to when it was
    // last seen.
    if (savedCurrent) {
      await AsyncStorage.removeItem(CURRENT_KEY);
      const visit = JSON.parse(savedCurrent) as Visit;
      if (enabled && typeof visit?.startedAt === "number") {
        const report = finishVisit(visit, visit.lastSeenAt);
        if (report) await queueReport(report, visit.day);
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

/** Counts a discount's card as on screen during this visit. */
export const noteDiscountShown = (listingId: number): void => {
  if (!current || current.discountsShown.includes(listingId)) return;
  current.discountsShown.push(listingId);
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
  await inOrder(async () => {
    await AsyncStorage.setItem(ENABLED_KEY, "false");
    await AsyncStorage.multiRemove([LAST_VISIT_DAY_KEY, QUEUE_KEY, CURRENT_KEY]);
  });
};
