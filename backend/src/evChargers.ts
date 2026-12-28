// Public EV chargers within three miles of Stockton Heath, with how many are
// free right now, read from Google's Places API (Text Search).
//
// Unlike fuel, weather and dentists, nothing here is polled or kept. Google's
// terms don't allow its places data to be stored (only the place ids), so
// every open of the app's EV charging page is a request to Google.
//
// Asking for live availability puts each request in Google's dearest group:
// 1,000 a month are free, then they are charged for. MONTHLY_LIMIT stops short
// of that, and the page then links to Google Maps until the month turns over.
// Google returns 20 places at a time, so the app shows those first and only
// asks for the rest on a tap, which halves what most visits use.

import type { PrismaClient } from "./generated/prisma/client";

const TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

// The same point the fuel, weather and NHS dentists are read for.
const STOCKTON_HEATH = { latitude: 53.3705, longitude: -2.5811 };
const RADIUS_MILES = 3;
const MILES_PER_DEGREE = 69.1;

// Below Google's 1,000 so that its count and ours can differ a little.
const MONTHLY_LIMIT = 950;

const REQUEST_TIMEOUT_MS = 15_000;

// Google bills for the fields asked for. All of these are covered by
// evChargeOptions, the dearest, so none of them adds to the cost.
const FIELDS = [
  "nextPageToken",
  "places.id",
  "places.displayName",
  "places.shortFormattedAddress",
  "places.location",
  "places.businessStatus",
  "places.attributions",
  "places.evChargeOptions",
].join(",");

/**
 * What locals would call each place, keyed by Google's place id. Google names
 * every one after its network ("Connected Kerb Charging Station" is five
 * different streets), so the place has to come from here. These are the app's
 * own labels, checked against Google Maps in December 2026. One that isn't
 * listed is shown as Google names it.
 */
const PLACES: Record<string, { name: string; network?: string }> = {
  "ChIJOWHRZAUCe0gRsWJ9TJxXQGU": { name: "The Forge car park", network: "Be.EV" },
  "ChIJBQoQ7BQCe0gRXf84AUsObd4": { name: "Lakeview, Lakeside Drive", network: "Evolt" },
  "ChIJw82qzm0Ce0gRCNCiBdw19Ls": { name: "Swanick Way", network: "Engie" },
  "ChIJk27tdRUCe0gRI5U2zaUA8io": { name: "Centre Park", network: "Jolt" },
  "ChIJk27tdRUCe0gRlIhy5EGu07o": { name: "Village Hotel, Centre Park", network: "IONITY" },
  "ChIJO2AlawADe0gRBzcSr4yluKw": { name: "Time Square car park", network: "Zest" },
  "ChIJb1anDwsDe0gR09ARLkHrzdc": { name: "White Street", network: "Connected Kerb" },
  "ChIJGZUEGiMDe0gRZZ1B4xIonV8": { name: "Bewsey Street", network: "Connected Kerb" },
  "ChIJv2QGTTgCe0gRKokJUe7_iD0": { name: "The Base car park", network: "bp pulse" },
  "ChIJpShHtzkCe0gR0RSE1zhG7O4": { name: "Dallam Lane", network: "bp pulse" },
  "ChIJpfQ6GzoCe0gRgInOfzEufNs": { name: "Lidl, Pinners Brow" },
  "ChIJWWD8wNkDe0gR6CzIw_bDZZM": { name: "Gladstone Street", network: "Connected Kerb" },
  "ChIJaw1adQUBe0gR5zqMbWBk41E": { name: "Manchester Road", network: "Connected Kerb" },
  "ChIJ5YMvCTcCe0gRBDRKFj_b2AI": { name: "Tesco, Winwick Road", network: "Pod Point" },
  "ChIJo6vW2ykCe0gRecxOV-sSS0g": { name: "Steel Street", network: "Tap Electric" },
  "ChIJOWA96jYCe0gRQqxvNUVQE1Y": { name: "Pentagon Ford, Winwick Road", network: "Mer" },
  "ChIJ0VkLLIgDe0gRPs0UYYKNRwA": { name: "Wellfield Street", network: "Connected Kerb" },
  "ChIJuQd4aZoBe0gRd-YmyEQ9I2g": { name: "425 Manchester Road", network: "bp pulse" },
  "ChIJp5XMTWUDe0gR1Ht8Yu357dA": { name: "McDonald's, Winwick Road", network: "InstaVolt" },
  "ChIJnVsftd_9ekgRGfDFvD34G0E": { name: "Park Royal Hotel, Stretton", network: "Tesla" },
  "ChIJ88ohdQf9ekgR819Om6f-plg": { name: "Park Royal Hotel, Stretton", network: "Roam" },
  "ChIJhS4sv3n9ekgRp_7AG0qtRbI": { name: "Hobb Lane", network: "Tap Electric" },
  "ChIJbaBt4coDe0gR8zAe6ILnqr4": { name: "Ryders Hyundai, Athlone Road" },
  "ChIJrzxl03gBe0gR6ig-gtLVMNk": { name: "Hilden Road", network: "Tap Electric" },
  "ChIJ7dbI0awDe0gRjE6qREo3UjA": { name: "Shackleton Close", network: "Clenergy EV" },
  "ChIJe6maDmIDe0gRhVh-nKN9MyI": { name: "Warrington West station", network: "Zest" },
  "ChIJhwe0uvoCe0gR9OdH7onn59w": { name: "Warrington West station", network: "bp pulse" },
  "ChIJLWN4KvsCe0gRpI0qlLpXdvQ": { name: "Sainsbury's, Chapelford", network: "evyve" },
};

const CONNECTOR_NAMES: Record<string, string> = {
  EV_CONNECTOR_TYPE_TYPE_2: "Type 2",
  EV_CONNECTOR_TYPE_CCS_COMBO_1: "CCS",
  EV_CONNECTOR_TYPE_CCS_COMBO_2: "CCS",
  EV_CONNECTOR_TYPE_CHADEMO: "CHAdeMO",
  EV_CONNECTOR_TYPE_J1772: "Type 1",
  EV_CONNECTOR_TYPE_TESLA: "Tesla",
  EV_CONNECTOR_TYPE_NACS: "Tesla",
  EV_CONNECTOR_TYPE_UNSPECIFIED_WALL_OUTLET: "3-pin socket",
};

/** A place as Google sends it - only the fields read here. */
type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  shortFormattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  businessStatus?: string;
  attributions?: { provider?: string; providerUri?: string }[];
  evChargeOptions?: {
    connectorAggregation?: {
      type?: string;
      maxChargeRateKw?: number;
      count?: number;
      availableCount?: number;
      outOfServiceCount?: number;
      availabilityLastUpdateTime?: string;
    }[];
  };
};

/** Mirrored by app/types/evChargers.ts in the app. */
export type EvCharger = {
  id: string;
  name: string;
  /** Who runs it. Null where `name` already says. */
  network: string | null;
  /** Only where `name` is Google's, since those don't say where it is. */
  address: string | null;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  /** Fastest first. Empty where Google knows only that it is there. */
  connectors: {
    type: string;
    kw: number | null;
    count: number;
    /** How many are free now. Null where the network doesn't tell Google. */
    available: number | null;
    outOfService: number;
  }[];
  /** When the network last told Google, for the oldest of its connectors. */
  updatedAt: string | null;
  /** Anyone else Google asks to be credited for this place. */
  credits: { name: string; url: string | null }[];
};

export type EvChargersResult =
  | {
      ok: true;
      data: EvCharger[];
      /** Ask again with this for the places after these. Null at the end. */
      next: string | null;
      fetchedAt: number;
    }
  | { ok: false; reason: "limit" | "unavailable" };

const milesBetween = (
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
};

// Text Search only takes a box, so this is the one the circle fits in. Its
// corners are up to 4.2 miles away and are dropped in toCharger.
const searchBox = () => {
  const lat = RADIUS_MILES / MILES_PER_DEGREE;
  const lng = lat / Math.cos((STOCKTON_HEATH.latitude * Math.PI) / 180);
  return {
    low: {
      latitude: STOCKTON_HEATH.latitude - lat,
      longitude: STOCKTON_HEATH.longitude - lng,
    },
    high: {
      latitude: STOCKTON_HEATH.latitude + lat,
      longitude: STOCKTON_HEATH.longitude + lng,
    },
  };
};

const toCharger = (place: GooglePlace): EvCharger | null => {
  const latitude = place.location?.latitude;
  const longitude = place.location?.longitude;
  if (!place.id || latitude === undefined || longitude === undefined) return null;
  if (place.businessStatus && place.businessStatus !== "OPERATIONAL") return null;

  const miles = milesBetween(STOCKTON_HEATH, { latitude, longitude });
  if (miles > RADIUS_MILES) return null;

  const groups = (place.evChargeOptions?.connectorAggregation ?? []).filter(
    (group) => (group.count ?? 0) > 0,
  );
  const updateTimes = groups
    .map((group) => group.availabilityLastUpdateTime)
    .filter((time): time is string => typeof time === "string")
    .sort();
  const known = PLACES[place.id];

  return {
    id: place.id,
    name: known?.name ?? place.displayName?.text ?? "EV charger",
    network: known?.network ?? null,
    address: known ? null : (place.shortFormattedAddress ?? null),
    latitude,
    longitude,
    distanceMiles: Math.round(miles * 10) / 10,
    connectors: groups
      .map((group) => ({
        type: CONNECTOR_NAMES[group.type ?? ""] ?? "Other connector",
        kw: group.maxChargeRateKw ? Math.round(group.maxChargeRateKw) : null,
        count: group.count ?? 0,
        available: group.availableCount ?? null,
        outOfService: group.outOfServiceCount ?? 0,
      }))
      .sort((a, b) => (b.kw ?? 0) - (a.kw ?? 0)),
    updatedAt: updateTimes[0] ?? null,
    credits: (place.attributions ?? [])
      .filter((credit) => credit.provider)
      .map((credit) => ({
        name: credit.provider!,
        url: credit.providerUri ?? null,
      })),
  };
};

/** "2026-12". Google's free allowance starts again at midnight Pacific time. */
const googleMonth = (now = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
  })
    .format(now)
    .slice(0, 7);

/**
 * Counts one request before it is made, and says whether it is within the
 * month's allowance. Kept in the database so a restart or a deploy doesn't
 * start the count again.
 */
const withinMonthlyLimit = async (prisma: PrismaClient): Promise<boolean> => {
  const rows = await prisma.$queryRaw<{ value: string }[]>`
    INSERT INTO "AppMeta" ("key", "value")
    VALUES (${`evChargers:requests:${googleMonth()}`}, '1')
    ON CONFLICT ("key") DO UPDATE SET "value" = CAST("value" AS INTEGER) + 1
    RETURNING "value"
  `;
  return Number(rows[0]?.value) <= MONTHLY_LIMIT;
};

let configWarned = false;

// Never throws: a failure here is this page's alone. If the count can't be
// kept, Google isn't asked, so a database fault can't run up a bill.
export const readEvChargers = async (
  prisma: PrismaClient,
  pageToken?: string,
): Promise<EvChargersResult> => {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) {
    if (!configWarned) {
      console.error("GOOGLE_PLACES_API_KEY is not set - EV charging is disabled");
      configWarned = true;
    }
    return { ok: false, reason: "unavailable" };
  }

  try {
    if (!(await withinMonthlyLimit(prisma))) {
      return { ok: false, reason: "limit" };
    }

    const res = await fetch(TEXT_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": FIELDS,
      },
      // Everything but pageToken has to be the same for each page.
      body: JSON.stringify({
        textQuery: "EV charging stations",
        includedType: "electric_vehicle_charging_station",
        strictTypeFiltering: true,
        locationRestriction: { rectangle: searchBox() },
        rankPreference: "DISTANCE",
        languageCode: "en-GB",
        regionCode: "GB",
        pageSize: 20,
        ...(pageToken ? { pageToken } : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "(unreadable)");
      console.error(`Google Places request failed: ${res.status} - ${body}`);
      return { ok: false, reason: "unavailable" };
    }

    const json = (await res.json()) as {
      places?: GooglePlace[];
      nextPageToken?: string;
    };
    return {
      ok: true,
      data: (json.places ?? [])
        .map(toCharger)
        .filter((charger): charger is EvCharger => charger !== null)
        .sort((a, b) => a.distanceMiles - b.distanceMiles),
      next: json.nextPageToken || null,
      fetchedAt: Date.now(),
    };
  } catch (error) {
    console.error(
      "EV chargers error:",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, reason: "unavailable" };
  }
};
