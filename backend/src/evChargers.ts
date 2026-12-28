// Public EV chargers within three miles of Stockton Heath, with which are
// available and the price per kWh, read from the charging networks themselves.
//
// The Public Charge Point Regulations 2023 (regulation 10) make every network
// publish its locations, live status and prices free of charge, in the Open
// Charge Point Interface (OCPI) format. There is no single list of them all, so
// each network is a feed of its own in FEEDS, added as it gives us access.
//
// Where the chargers are and what they cost changes rarely and is a big read
// (a network's feed is the whole country), so that is once a day, keeping only
// what is near. Which are available is read when someone opens the page, and at
// most once a minute however many people do.

/** Where one feed is read from. Off until its key is in the environment. */
type Feed = {
  name: string;
  /** The environment variable its access key is in. */
  keyName: string;
  locations: string;
  tariffs: string;
  /** Left out where a network has no list of just the statuses. */
  statuses?: string;
};

const FEEDS: Feed[] = [
  {
    // Runs the feeds of IONITY, bp pulse, Pod Point and evyve. One key covers
    // whichever of them it has been granted. It allows 30 tariff requests an
    // hour and one status request every 30 seconds.
    name: "Eco-Movement",
    keyName: "ECO_MOVEMENT_API_KEY",
    locations: "https://open-chargepoints.com/api/ocpi/cpo/2.2.1/locations",
    tariffs: "https://open-chargepoints.com/api/ocpi/cpo/2.2.1/tariffs",
    statuses: "https://open-chargepoints.com/api/statuses",
  },
];

// The same point the fuel, weather and NHS dentists are read for.
const STOCKTON_HEATH = { latitude: 53.3705, longitude: -2.5811 };
const RADIUS_MILES = 3;

const LOCATIONS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How often the day-old check runs, and so how soon a failed read is retried. */
export const EV_LOCATIONS_CHECK_MS = 60 * 60 * 1000;

const STATUS_FRESH_MS = 60 * 1000;
// Past this a charger is shown without a live status, rather than one that
// has probably changed.
const STATUS_MAX_AGE_MS = 10 * 60 * 1000;

const PAGE_SIZE = 1000;
// Far more than any network has. Stops a feed that never ends from being read
// for ever.
const MAX_PAGES = 100;
const REQUEST_TIMEOUT_MS = 30_000;
// Shorter, because someone is looking at the page while it is read.
const STATUS_TIMEOUT_MS = 10_000;

const CONNECTOR_NAMES: Record<string, string> = {
  IEC_62196_T1: "Type 1",
  IEC_62196_T1_COMBO: "CCS",
  IEC_62196_T2: "Type 2",
  IEC_62196_T2_COMBO: "CCS",
  CHADEMO: "CHAdeMO",
  TESLA_R: "Tesla",
  TESLA_S: "Tesla",
  DOMESTIC_G: "3-pin socket",
};

// ── What the feeds send. Only the fields read here, and none can be relied on.

type OcpiConnector = {
  standard?: string;
  power_type?: string;
  max_voltage?: number;
  max_amperage?: number;
  /** Watts. Often left out, for the volts and amps to be worked out from. */
  max_electric_power?: number | null;
  tariff_ids?: string[] | null;
  /** Eco-Movement's name for it, one tariff and not a list. */
  tariff_id?: string | null;
};

type OcpiEvse = {
  uid?: string;
  status?: string;
  connectors?: OcpiConnector[];
};

type OcpiLocation = {
  id?: string;
  name?: string | null;
  address?: string;
  publish?: boolean;
  coordinates?: { latitude?: string | number; longitude?: string | number };
  operator?: { name?: string } | null;
  evses?: OcpiEvse[];
};

type OcpiTariff = {
  id?: string;
  currency?: string;
  type?: string | null;
  elements?: {
    price_components?: { type?: string; price?: number; vat?: number | null }[];
  }[];
};

// ── What the app gets

/** Pence per kWh, a range where it depends on the time of day. */
type Price = { from: number; to: number };

/** Mirrored by app/types/evChargers.ts in the app. */
export type EvCharger = {
  id: string;
  name: string;
  /** Who runs it. Null where the feed doesn't say. */
  network: string | null;
  /** Null where `name` is the address. */
  address: string | null;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  /** Fastest first. */
  connectors: {
    type: string;
    kw: number | null;
    count: number;
    /** How many can be used now. Null where there is no live status. */
    available: number | null;
    outOfService: number;
    price: Price | null;
  }[];
};

// ── What is kept between reads

/** One charging bay, which charges one car however many connectors it has. */
type Bay = {
  uid: string;
  connectors: { type: string; kw: number | null; price: Price | null }[];
};

type Place = Omit<EvCharger, "connectors"> & { bays: Bay[] };

type FeedState = {
  places: Place[];
  placesReadAt: number;
  /** Bay status by "location id/bay uid". */
  statuses: Map<string, string>;
  statusesReadAt: number;
  /** When a read was last started, so a failing feed isn't asked again at once. */
  statusesTriedAt: number;
  reading: Promise<void> | null;
};

const states = new Map<string, FeedState>();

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

/**
 * Hands over a feed a page at a time, so that the whole country is never held
 * at once. A feed that ignores `limit` and `offset` sends everything each time,
 * which shows as the same first item twice.
 */
async function* pages<T extends { id?: string }>(
  url: string,
  key: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
): AsyncGenerator<T[]> {
  let firstId: string | undefined;
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetch(`${url}?limit=${PAGE_SIZE}&offset=${offset}`, {
      headers: { Authorization: `Token ${key}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "(unreadable)");
      throw new Error(`${res.status} from ${url} - ${body.slice(0, 200)}`);
    }
    const { data } = (await res.json()) as { data?: T[] };
    if (!Array.isArray(data))
      throw new Error(`No data in the reply from ${url}`);
    if (data.length === 0 || (page > 0 && data[0]?.id === firstId)) return;
    firstId ??= data[0]?.id;
    yield data;

    // The count is the feed's own, since it can send fewer than asked for.
    offset += data.length;
    const total = Number(res.headers.get("x-total-count"));
    if (total ? offset >= total : !res.headers.get("link")) return;
  }
}

const statusOf = (evse: OcpiEvse): string =>
  evse.status?.toUpperCase() ?? "UNKNOWN";

const powerKw = (connector: OcpiConnector): number | null => {
  const { max_voltage: volts = 0, max_amperage: amps = 0 } = connector;
  // OCPI wants a three-phase voltage as the 230V of one phase. Some networks
  // give the 400V between two, which already has some of the three in it.
  const phases =
    connector.power_type !== "AC_3_PHASE" ? 1 : volts > 300 ? Math.sqrt(3) : 3;
  const watts = connector.max_electric_power || volts * amps * phases;
  return watts ? Math.round(watts / 1000) : null;
};

/**
 * In pence, with VAT added where the feed gives it separately. Null for a price
 * of nothing: feeds send 0 where no price has been set, and telling someone a
 * charger is free when it isn't is worse than showing no price.
 */
const priceOf = (tariffs: OcpiTariff[]): Price | null => {
  // Where a network prices members separately, what anyone pays by card.
  const card = tariffs.filter((tariff) => tariff.type === "AD_HOC_PAYMENT");
  const pence = (card.length > 0 ? card : tariffs)
    .filter((tariff) => tariff.currency === "GBP")
    .flatMap((tariff) => tariff.elements ?? [])
    .flatMap((element) => element.price_components ?? [])
    .filter((c) => c.type === "ENERGY" && typeof c.price === "number")
    .map((c) => Math.round(c.price! * (1 + (c.vat ?? 0) / 100) * 100));
  const to = Math.max(0, ...pence);
  return to > 0 ? { from: Math.min(...pence), to } : null;
};

const toPlace = (
  location: OcpiLocation,
  tariffs: Map<string, OcpiTariff>,
): Place | null => {
  const latitude = Number(location.coordinates?.latitude);
  const longitude = Number(location.coordinates?.longitude);
  if (!location.id || !latitude || !longitude) return null;
  if (location.publish === false) return null;
  const miles = milesBetween(STOCKTON_HEATH, { latitude, longitude });
  if (miles > RADIUS_MILES) return null;

  const bays = (location.evses ?? [])
    .filter((evse) => !["PLANNED", "REMOVED"].includes(statusOf(evse)))
    .map((evse) => ({
      uid: evse.uid ?? "",
      connectors: (evse.connectors ?? []).map((connector) => ({
        type: CONNECTOR_NAMES[connector.standard ?? ""] ?? "Other connector",
        kw: powerKw(connector),
        price: priceOf(
          [...(connector.tariff_ids ?? []), connector.tariff_id]
            .map((id) => (id ? tariffs.get(id) : undefined))
            .filter((tariff) => tariff !== undefined),
        ),
      })),
    }));
  if (bays.length === 0) return null;

  const address = location.address?.trim() || null;
  const name = location.name?.trim() || address || "EV charger";
  return {
    id: location.id,
    name,
    network: location.operator?.name?.trim() || null,
    address: address === name ? null : address,
    latitude,
    longitude,
    distanceMiles: Math.round(miles * 10) / 10,
    bays,
  };
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : error;

const readPlaces = async (feed: Feed, key: string): Promise<void> => {
  const tariffs = new Map<string, OcpiTariff>();
  for await (const page of pages<OcpiTariff>(feed.tariffs, key)) {
    for (const tariff of page) if (tariff.id) tariffs.set(tariff.id, tariff);
  }
  const places: Place[] = [];
  for await (const page of pages<OcpiLocation>(feed.locations, key)) {
    for (const location of page) {
      const place = toPlace(location, tariffs);
      if (place) places.push(place);
    }
  }
  // Changed in place, since a status read may be part way through with it.
  const state = states.get(feed.name) ?? {
    places,
    placesReadAt: 0,
    statuses: new Map(),
    statusesReadAt: 0,
    statusesTriedAt: 0,
    reading: null,
  };
  state.places = places;
  state.placesReadAt = Date.now();
  states.set(feed.name, state);
  console.log(`EV chargers: ${places.length} near from ${feed.name}`);
};

let configWarned = false;

/**
 * Reads the places of any feed not read in the last day. Never throws: this
 * runs on a timer inside the same process as the fuel, bins and bridge alerts.
 * A failed read keeps the last good one.
 */
export const syncEvChargers = async (): Promise<void> => {
  const ready = FEEDS.filter((feed) => process.env[feed.keyName]);
  if (ready.length === 0 && !configWarned) {
    console.error(
      "No EV charging feed has a key set - EV charging is disabled",
    );
    configWarned = true;
  }
  for (const feed of ready) {
    const readAt = states.get(feed.name)?.placesReadAt ?? 0;
    if (Date.now() - readAt < LOCATIONS_MAX_AGE_MS - EV_LOCATIONS_CHECK_MS / 2)
      continue;
    try {
      await readPlaces(feed, process.env[feed.keyName]!);
    } catch (error) {
      console.error(
        `EV charger places error (${feed.name}):`,
        errorText(error),
      );
    }
  }
};

const readStatuses = async (feed: Feed, state: FeedState): Promise<void> => {
  state.statusesTriedAt = Date.now();
  try {
    const near = new Set(state.places.map(({ id }) => id));
    const statuses = new Map<string, string>();
    for await (const page of pages<OcpiLocation>(
      feed.statuses ?? feed.locations,
      process.env[feed.keyName] ?? "",
      STATUS_TIMEOUT_MS,
    )) {
      for (const { id, evses } of page) {
        if (!id || !near.has(id)) continue;
        for (const evse of evses ?? [])
          statuses.set(`${id}/${evse.uid}`, statusOf(evse));
      }
    }
    state.statuses = statuses;
    state.statusesReadAt = Date.now();
  } catch (error) {
    console.error(`EV charger status error (${feed.name}):`, errorText(error));
  }
};

const toCharger = (state: FeedState, { bays, ...place }: Place): EvCharger => {
  const live = Date.now() - state.statusesReadAt <= STATUS_MAX_AGE_MS;
  const groups = new Map<
    string,
    { connector: Bay["connectors"][number]; statuses: string[] }
  >();
  for (const bay of bays) {
    const status =
      (live && state.statuses.get(`${place.id}/${bay.uid}`)) || "UNKNOWN";
    // A bay with two of the same connector still only charges one car.
    const kinds = new Map(
      bay.connectors.map((c) => [JSON.stringify([c.type, c.kw, c.price]), c]),
    );
    for (const [kind, connector] of kinds) {
      const group = groups.get(kind) ?? { connector, statuses: [] };
      group.statuses.push(status);
      groups.set(kind, group);
    }
  }
  return {
    ...place,
    connectors: [...groups.values()]
      .map(({ connector, statuses }) => {
        const available = statuses.filter((s) => s === "AVAILABLE").length;
        return {
          ...connector,
          count: statuses.length,
          // None available is only certain when every one of them is known.
          available:
            available === 0 && statuses.includes("UNKNOWN") ? null : available,
          outOfService: statuses.filter(
            (s) => s === "OUTOFORDER" || s === "INOPERATIVE",
          ).length,
        };
      })
      .sort((a, b) => (b.kw ?? 0) - (a.kw ?? 0)),
  };
};

/**
 * Every charger near, nearest first, with its status as of a minute ago at
 * most. Null until a feed has been read. `checkedAt` is the oldest of the
 * feeds' last status reads, and null if one has none that is still live.
 */
export const getEvChargers = async (): Promise<{
  data: EvCharger[];
  checkedAt: number | null;
} | null> => {
  const near = FEEDS.flatMap((feed) => {
    const state = states.get(feed.name);
    return state && state.places.length > 0 ? [{ feed, state }] : [];
  });
  if (near.length === 0) return null;

  await Promise.all(
    near.map(({ feed, state }) => {
      if (
        !state.reading &&
        Date.now() - state.statusesTriedAt >= STATUS_FRESH_MS
      ) {
        state.reading = readStatuses(feed, state).finally(() => {
          state.reading = null;
        });
      }
      return state.reading;
    }),
  );

  const oldest = Math.min(...near.map(({ state }) => state.statusesReadAt));
  return {
    data: near
      .flatMap(({ state }) =>
        state.places.map((place) => toCharger(state, place)),
      )
      .sort((a, b) => a.distanceMiles - b.distanceMiles),
    checkedAt: Date.now() - oldest <= STATUS_MAX_AGE_MS ? oldest : null,
  };
};
