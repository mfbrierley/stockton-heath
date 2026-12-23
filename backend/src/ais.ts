// Ships on the Manchester Ship Canal, from our own AIS receiver.
//
// Ships broadcast their position, speed and heading on marine VHF (AIS)
// every few seconds while moving. A receiver near the canal (an RTL-SDR
// dongle running AIS-catcher) posts what it hears to POST /ais-feed, and this
// keeps track of the ships around Warrington and notes each time one passes
// a swing bridge or Latchford Locks.
//
// For now it only records: nothing here reaches the app or sends a push. The
// passages are logged so they can be compared with the @trafficwarr alerts
// and with buses held at the bridges, to learn how long before a ship
// arrives each bridge closes, and how long after it has passed it reopens,
// before any of it is shown to residents.
//
// AIS-catcher is started with
//
//   AIS-catcher -H https://<AIS_FEED_TOKEN>@stocktonheath.duckdns.org/ais-feed interval 5
//
// which posts a batch every 5 seconds with the token as a Bearer header. With
// no AIS_FEED_TOKEN set the feed is refused and nothing else is affected.

import { PrismaClient } from "./generated/prisma/client";

type Point = { lat: number; lon: number };

// Metres per degree near Warrington, close enough over a few kilometres.
const M_PER_DEG_LAT = 111_250;
const M_PER_DEG_LON = 111_320 * Math.cos((53.375 * Math.PI) / 180);

const toXY = (p: Point) => ({ x: p.lon * M_PER_DEG_LON, y: p.lat * M_PER_DEG_LAT });

export const metresBetween = (a: Point, b: Point): number => {
  const pa = toXY(a);
  const pb = toXY(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
};

// Bridge positions from OpenStreetMap, listed west to east: a ship heading
// for Manchester (eastbound) meets them in this order.
const CHESTER_ROAD = { lat: 53.37076, lon: -2.5962 };
const LONDON_ROAD = { lat: 53.3735, lon: -2.58242 };
const KNUTSFORD_ROAD = { lat: 53.3785, lon: -2.55938 };
const LATCHFORD_LOCKS = { lat: 53.38141, lon: -2.54676 };

type Crossing = {
  id: string;
  name: string;
  at: Point;
  // The way the canal runs at this point, pointing east (towards Manchester).
  // A ship passing goes from one side of the line across the canal here to
  // the other.
  towards: { x: number; y: number };
};

const unit = (from: Point, to: Point) => {
  const a = toXY(from);
  const b = toXY(to);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
};

export const CROSSINGS: Crossing[] = [
  {
    id: "chester-road",
    name: "Chester Road",
    at: CHESTER_ROAD,
    towards: unit(CHESTER_ROAD, LONDON_ROAD),
  },
  {
    id: "london-road",
    name: "London Road",
    at: LONDON_ROAD,
    towards: unit(CHESTER_ROAD, KNUTSFORD_ROAD),
  },
  {
    id: "knutsford-road",
    name: "Knutsford Road",
    at: KNUTSFORD_ROAD,
    towards: unit(LONDON_ROAD, LATCHFORD_LOCKS),
  },
  {
    id: "latchford-locks",
    name: "Latchford Locks",
    at: LATCHFORD_LOCKS,
    towards: unit(KNUTSFORD_ROAD, LATCHFORD_LOCKS),
  },
];

// Ships are tracked anywhere from Runcorn docks to past Thelwall, so one
// heading this way can be seen coming well before the first bridge.
const TRACKED_AREA = { south: 53.32, north: 53.41, west: -2.77, east: -2.44 };
// Positions are only stored for the stretch through Warrington itself.
const STORED_AREA = { south: 53.355, north: 53.395, west: -2.64, east: -2.5 };

const inside = (p: Point, area: typeof TRACKED_AREA) =>
  p.lat >= area.south && p.lat <= area.north && p.lon >= area.west && p.lon <= area.east;

// A passage only counts when the ship was near the crossing on both sides of
// it, so a gap in reception or a bend in the canal further off can't make one.
const PASSAGE_MAX_ALONG_M = 1_000;
const PASSAGE_MAX_ACROSS_M = 250;

// Stored positions: one every 30 seconds while a ship moves, one every 10
// minutes while it is tied up. Enough to see a ship slow and wait for a
// bridge without filling the database with moored ships.
const MOVING_KNOTS = 0.5;
const STORE_MOVING_MS = 30 * 1000;
const STORE_STILL_MS = 10 * 60 * 1000;

const SHIP_FORGET_MS = 6 * 60 * 60 * 1000;
const STATUS_SHIP_MS = 30 * 60 * 1000;
const MAX_MESSAGES_PER_BATCH = 5_000;
// The receiver's clock is used for each fix when it is close to ours, which
// keeps the 5-second batching out of the times; otherwise ours is.
const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

type Fix = Point & {
  at: number;
  speed: number | null;
  course: number | null;
};

type Ship = {
  mmsi: number;
  name: string | null;
  shipType: number | null;
  last: Fix | null;
  lastStoredAt: number;
  // When it was last heard inside the tracked area.
  seenAt: number;
};

export type Passage = {
  mmsi: number;
  shipName: string | null;
  crossing: string;
  direction: "east" | "west";
  passedAt: string;
  speedKnots: number | null;
};

const ships = new Map<number, Ship>();
const recentPassages: Passage[] = [];
const RECENT_PASSAGES = 50;

const feed = {
  lastAt: 0,
  batches: 0,
  messages: 0,
  // Message counts per minute for the last hour, to see reception at a glance.
  perMinute: new Map<number, number>(),
};

let lastWriteWarningAt = 0;
const warnWriteFailed = (what: string, error: unknown) => {
  // Once a minute at most: a missing table would otherwise log every batch.
  if (Date.now() - lastWriteWarningAt < 60_000) return;
  lastWriteWarningAt = Date.now();
  console.warn(
    `AIS: could not record ${what} - has the ais_tracking migration been applied?`,
    error instanceof Error ? error.message : error,
  );
};

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

// AIS-catcher's rxtime is the UTC time of reception as "YYYYMMDDhhmmss".
const parseRxTime = (value: unknown, now: number): number => {
  if (typeof value !== "string" || !/^\d{14}$/.test(value)) return now;
  const at = Date.UTC(
    Number(value.slice(0, 4)),
    Number(value.slice(4, 6)) - 1,
    Number(value.slice(6, 8)),
    Number(value.slice(8, 10)),
    Number(value.slice(10, 12)),
    Number(value.slice(12, 14)),
  );
  return Number.isFinite(at) && Math.abs(at - now) <= MAX_CLOCK_SKEW_MS ? at : now;
};

const cleanName = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  // AIS pads names with "@" and spaces.
  const name = value.replace(/@+$/, "").trim();
  return name.length > 0 && name.length <= 40 ? name : null;
};

// Where a fix sits relative to a crossing: metres along the canal (negative
// to the west of it) and metres across it.
const relativeTo = (crossing: Crossing, p: Point) => {
  const c = toXY(crossing.at);
  const q = toXY(p);
  const dx = q.x - c.x;
  const dy = q.y - c.y;
  return {
    along: dx * crossing.towards.x + dy * crossing.towards.y,
    across: Math.abs(dx * -crossing.towards.y + dy * crossing.towards.x),
  };
};

export const findPassages = (
  ship: { mmsi: number; name: string | null },
  before: Fix,
  after: Fix,
): Passage[] => {
  const passages: Passage[] = [];
  for (const crossing of CROSSINGS) {
    const a = relativeTo(crossing, before);
    const b = relativeTo(crossing, after);
    if (Math.abs(a.along) > PASSAGE_MAX_ALONG_M || Math.abs(b.along) > PASSAGE_MAX_ALONG_M) continue;
    if (a.across > PASSAGE_MAX_ACROSS_M || b.across > PASSAGE_MAX_ACROSS_M) continue;

    const east = a.along < 0 && b.along >= 0;
    const west = a.along > 0 && b.along <= 0;
    if (!east && !west) continue;

    // Interpolated between the two fixes, which are seconds apart when
    // reception is good.
    const fraction = a.along === b.along ? 1 : a.along / (a.along - b.along);
    const passedAt = before.at + fraction * (after.at - before.at);

    passages.push({
      mmsi: ship.mmsi,
      shipName: ship.name,
      crossing: crossing.id,
      direction: east ? "east" : "west",
      passedAt: new Date(passedAt).toISOString(),
      speedKnots: after.speed ?? before.speed,
    });
  }
  return passages;
};

type Batch = { msgs: unknown[] };

const readBatch = (body: unknown): Batch | null => {
  if (!body || typeof body !== "object") return null;
  const msgs = (body as { msgs?: unknown }).msgs;
  if (!Array.isArray(msgs)) return null;
  // The batch's station id and receiver details are not kept: AIS-catcher
  // can fill them from the computer's name, and /ais/status is public.
  return { msgs: msgs.slice(0, MAX_MESSAGES_PER_BATCH) };
};

// Takes one batch from AIS-catcher. Returns false if it isn't one, so the
// route can answer 400. Database writes are not waited for: the receiver
// doesn't resend a batch, so there is nothing to gain from making it wait.
export const ingestAisBatch = (db: PrismaClient, body: unknown): boolean => {
  const batch = readBatch(body);
  if (!batch) return false;

  const now = Date.now();
  feed.lastAt = now;
  feed.batches += 1;
  feed.messages += batch.msgs.length;
  const minute = Math.floor(now / 60_000);
  feed.perMinute.set(minute, (feed.perMinute.get(minute) ?? 0) + batch.msgs.length);
  for (const key of feed.perMinute.keys()) {
    if (key < minute - 60) feed.perMinute.delete(key);
  }

  const positions: Array<{
    mmsi: number;
    shipName: string | null;
    lat: number;
    lon: number;
    speedKnots: number | null;
    course: number | null;
    receivedAt: string;
  }> = [];
  const passages: Passage[] = [];

  for (const raw of batch.msgs) {
    if (!raw || typeof raw !== "object") continue;
    const msg = raw as Record<string, unknown>;
    const mmsi = num(msg.mmsi);
    if (mmsi === null || !Number.isInteger(mmsi) || mmsi <= 0 || mmsi > 999_999_999) continue;

    let ship = ships.get(mmsi);
    const name = cleanName(msg.shipname);
    const shipType = num(msg.shiptype);

    const lat = num(msg.lat);
    const lon = num(msg.lon);
    // 91 and 181 are AIS for "no position".
    const hasPosition =
      lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    const tracked = hasPosition && inside({ lat, lon }, TRACKED_AREA);

    // Static messages (names) arrive for ships anywhere in range; only keep
    // them for ships we are already following, or are about to.
    if (!ship) {
      if (!tracked) continue;
      ship = { mmsi, name: null, shipType: null, last: null, lastStoredAt: 0, seenAt: now };
      ships.set(mmsi, ship);
    }
    if (name) ship.name = name;
    if (shipType !== null) ship.shipType = shipType;
    if (!hasPosition) continue;
    if (!tracked) {
      // Gone out of the area: forget the last fix so a return later can't be
      // joined to it as one long jump.
      ship.last = null;
      continue;
    }

    ship.seenAt = now;
    const speed = num(msg.speed);
    const course = num(msg.course);
    const fix: Fix = {
      lat,
      lon,
      at: parseRxTime(msg.rxtime, now),
      // 102.3 knots is AIS for "not available", as is 360 for course.
      speed: speed !== null && speed < 102.2 ? speed : null,
      course: course !== null && course < 360 ? course : null,
    };

    // Out-of-order or repeated fixes (two receivers, or a resend) are skipped.
    if (ship.last && fix.at <= ship.last.at) continue;

    if (ship.last && fix.at - ship.last.at < 15 * 60 * 1000) {
      passages.push(...findPassages(ship, ship.last, fix));
    }
    ship.last = fix;

    if (inside(fix, STORED_AREA)) {
      const moving = (fix.speed ?? 0) >= MOVING_KNOTS;
      const due = fix.at - ship.lastStoredAt >= (moving ? STORE_MOVING_MS : STORE_STILL_MS);
      if (due) {
        ship.lastStoredAt = fix.at;
        positions.push({
          mmsi,
          shipName: ship.name,
          lat: fix.lat,
          lon: fix.lon,
          speedKnots: fix.speed,
          course: fix.course,
          receivedAt: new Date(fix.at).toISOString(),
        });
      }
    }
  }

  for (const [mmsi, ship] of ships) {
    if (now - ship.seenAt > SHIP_FORGET_MS) ships.delete(mmsi);
  }

  for (const passage of passages) {
    console.log(
      `AIS: ${passage.shipName ?? passage.mmsi} passed ${passage.crossing} heading ${passage.direction} at ${passage.passedAt}`,
    );
    recentPassages.unshift(passage);
  }
  recentPassages.splice(RECENT_PASSAGES);

  if (positions.length > 0) {
    db.aisPosition
      .createMany({ data: positions })
      .catch((error: unknown) => warnWriteFailed("ship positions", error));
  }
  if (passages.length > 0) {
    db.bridgePassage
      .createMany({ data: passages })
      .catch((error: unknown) => warnWriteFailed("bridge passages", error));
  }

  return true;
};

// What the receiver is hearing right now, for checking the feed works: when
// the last batch came, how many messages a minute, the ships around
// Warrington with how far each is from every crossing, and recent passages.
export const aisStatus = () => {
  const now = Date.now();
  const minute = Math.floor(now / 60_000);
  let lastHour = 0;
  for (const [key, count] of feed.perMinute) {
    if (key > minute - 60) lastHour += count;
  }

  const current = [...ships.values()]
    .filter((ship) => ship.last && now - ship.last.at <= STATUS_SHIP_MS)
    .map((ship) => {
      const last = ship.last as Fix;
      return {
        mmsi: ship.mmsi,
        name: ship.name,
        shipType: ship.shipType,
        lat: last.lat,
        lon: last.lon,
        speedKnots: last.speed,
        course: last.course,
        seenAt: new Date(last.at).toISOString(),
        metresFrom: Object.fromEntries(
          CROSSINGS.map((crossing) => [crossing.id, Math.round(metresBetween(last, crossing.at))]),
        ),
      };
    })
    .sort(
      (a, b) =>
        Math.min(...Object.values(a.metresFrom)) - Math.min(...Object.values(b.metresFrom)),
    );

  return {
    feedConfigured: Boolean(process.env.AIS_FEED_TOKEN),
    lastFeedAt: feed.lastAt ? new Date(feed.lastAt).toISOString() : null,
    secondsSinceFeed: feed.lastAt ? Math.round((now - feed.lastAt) / 1000) : null,
    batchesSinceStart: feed.batches,
    messagesLastHour: lastHour,
    ships: current,
    recentPassages,
  };
};

// The logged passages, newest first, for comparing with the alerts and the
// bus data. Throws if the table is missing; the route answers 503.
export const readPassages = async (db: PrismaClient, sinceIso: string) =>
  db.bridgePassage.findMany({
    where: { passedAt: { gte: sinceIso } },
    orderBy: { passedAt: "desc" },
    take: 2_000,
  });
