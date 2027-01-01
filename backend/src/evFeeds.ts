// The charging networks' own open data, turned into one shape for
// evChargers.ts. The Public Charge Point Regulations 2023 (regulation 10) make
// every network publish its locations, live status and prices free of charge.
// There is no single list of them all, so each network, or company that runs
// several networks' data, is an entry in FEEDS, added as it replies.

const REQUEST_TIMEOUT_MS = 30_000;

/** In use covers reserved, blocked and just finished: not free to plug in to. */
export type Status = "available" | "inUse" | "outOfService";

/** Pence per kWh, a range where it depends on the time of day. */
export type Price = { from: number; to: number };

/** One charging bay, which charges one car however many connectors it has. */
export type Bay = {
  /** Unique within its feed. */
  id: string;
  connectors: { type: string; kw: number | null; price: Price | null }[];
};

export type Place = {
  id: string;
  name: string;
  /** Who runs it. Null where the feed doesn't say. */
  network: string | null;
  /** Null where `name` is the address. */
  address: string | null;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  bays: Bay[];
};

export type Feed = {
  name: string;
  /** The environment variable its key is in, if it needs one. Off without it. */
  keyName?: string;
  /** Where its chargers near us are and what they cost. A big read. */
  readPlaces: () => Promise<Place[]>;
  /** Status by bay id. A bay whose status isn't known is left out. */
  readStatuses: (places: Place[]) => Promise<Map<string, Status>>;
};

// The same point the fuel, weather and NHS dentists are read for.
const STOCKTON_HEATH = { latitude: 53.3705, longitude: -2.5811 };
const RADIUS_MILES = 3;

const milesAway = (latitude: number, longitude: number): number => {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(latitude - STOCKTON_HEATH.latitude) / 2) ** 2 +
    Math.cos(rad(STOCKTON_HEATH.latitude)) *
      Math.cos(rad(latitude)) *
      Math.sin(rad(longitude - STOCKTON_HEATH.longitude) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
};

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

const readJson = async <T>(
  url: string,
  headers: Record<string, string> = {},
): Promise<{ body: T; headers: Headers }> => {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "(unreadable)");
    throw new Error(`${res.status} from ${url} - ${body.slice(0, 200)}`);
  }
  return { body: (await res.json()) as T, headers: res.headers };
};

/** Null where it isn't known. The words are OCPI's and OCPP's. */
const toStatus = (word: string | undefined): Status | null => {
  switch (word?.toUpperCase()) {
    case undefined:
    case "UNKNOWN":
      return null;
    case "AVAILABLE":
      return "available";
    case "UNAVAILABLE":
    case "FAULTED":
    case "INOPERATIVE":
    case "OUTOFORDER":
    case "PLANNED":
    case "REMOVED":
      return "outOfService";
    default:
      return "inUse";
  }
};

// ── Networks that publish in the Open Charge Point Interface (OCPI) format

// Only the fields read here, and none can be relied on.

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
  /** A string in the standard, but a number from some networks. */
  id?: string | number;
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
 * In pence, with VAT added where the feed gives it separately. Null where the
 * price isn't simply per kWh because there is a charge to start as well, and
 * for a price of nothing: feeds send 0 where no price has been set, and telling
 * someone a charger is free when it isn't is worse than showing no price.
 */
const ocpiPrice = (tariffs: OcpiTariff[]): Price | null => {
  // Where a network prices members separately, what anyone pays by card.
  const card = tariffs.filter((tariff) => tariff.type === "AD_HOC_PAYMENT");
  const components = (card.length > 0 ? card : tariffs)
    .filter((tariff) => tariff.currency === "GBP")
    .flatMap((tariff) => tariff.elements ?? [])
    .flatMap((element) => element.price_components ?? []);
  if (components.some((c) => c.type === "FLAT" && (c.price ?? 0) > 0)) {
    return null;
  }
  const pence = components
    .filter((c) => c.type === "ENERGY" && typeof c.price === "number")
    .map((c) => Math.round(c.price! * (1 + (c.vat ?? 0) / 100) * 100));
  const to = Math.max(0, ...pence);
  return to > 0 ? { from: Math.min(...pence), to } : null;
};

const ocpiFeed = ({
  name,
  network = null,
  keyName,
  locations,
  tariffs,
  statuses,
  pageSize,
}: {
  name: string;
  /** Who runs its chargers, where the feed itself doesn't say. */
  network?: string | null;
  keyName?: string;
  locations: string;
  tariffs: string;
  /** Left out where there is no list of just the statuses. */
  statuses?: string;
  /** Left out where everything comes in one reply. */
  pageSize?: number;
}): Feed => {
  /** Reads page by page, so that the whole country is never held at once. */
  async function* pages<T>(url: string): AsyncGenerator<T[]> {
    const key = keyName && process.env[keyName];
    let offset = 0;
    for (;;) {
      const { body, headers } = await readJson<{ data?: T[] }>(
        pageSize ? `${url}?limit=${pageSize}&offset=${offset}` : url,
        key ? { Authorization: `Token ${key}` } : {},
      );
      if (!Array.isArray(body.data)) {
        throw new Error(`No data in the reply from ${url}`);
      }
      yield body.data;
      // Moves on by what came, since a feed can send fewer than asked for.
      offset += body.data.length;
      const total = Number(headers.get("x-total-count"));
      if (!pageSize || body.data.length === 0 || offset >= total) return;
    }
  }

  const bayId = (location: OcpiLocation, evse: OcpiEvse) =>
    `${location.id}/${evse.uid}`;

  const toPlace = (
    location: OcpiLocation,
    prices: Map<string, OcpiTariff>,
  ): Place | null => {
    const latitude = Number(location.coordinates?.latitude);
    const longitude = Number(location.coordinates?.longitude);
    if (!location.id || !latitude || !longitude) return null;
    const miles = milesAway(latitude, longitude);
    if (miles > RADIUS_MILES) return null;

    // Networks list some that only a site's own staff can use, by name.
    const title = location.name?.trim() || null;
    if (location.publish === false || /restricted access/i.test(title ?? "")) {
      return null;
    }

    const bays = (location.evses ?? [])
      .filter(
        ({ status }) =>
          !["PLANNED", "REMOVED"].includes(status?.toUpperCase() ?? ""),
      )
      .map((evse) => ({
        id: bayId(location, evse),
        connectors: (evse.connectors ?? []).map((connector) => ({
          type: CONNECTOR_NAMES[connector.standard ?? ""] ?? "Other connector",
          kw: powerKw(connector),
          price: ocpiPrice(
            [...(connector.tariff_ids ?? []), connector.tariff_id]
              .map((id) => (id ? prices.get(id) : undefined))
              .filter((tariff) => tariff !== undefined),
          ),
        })),
      }));
    if (bays.length === 0) return null;

    const address = location.address?.trim() || null;
    return {
      id: `${name}/${location.id}`,
      name: title ?? address ?? "EV charger",
      network: location.operator?.name?.trim() || network,
      address: title === address ? null : title && address,
      latitude,
      longitude,
      distanceMiles: oneDecimal(miles),
      bays,
    };
  };

  return {
    name,
    keyName,

    readPlaces: async () => {
      const prices = new Map<string, OcpiTariff>();
      for await (const page of pages<OcpiTariff>(tariffs)) {
        for (const tariff of page) if (tariff.id) prices.set(tariff.id, tariff);
      }
      const places: Place[] = [];
      for await (const page of pages<OcpiLocation>(locations)) {
        for (const location of page) {
          const place = toPlace(location, prices);
          if (place) places.push(place);
        }
      }
      return places;
    },

    readStatuses: async (places) => {
      const near = new Set(places.flatMap(({ bays }) => bays.map((b) => b.id)));
      const found = new Map<string, Status>();
      for await (const page of pages<OcpiLocation>(statuses ?? locations)) {
        for (const location of page) {
          for (const evse of location.evses ?? []) {
            const id = bayId(location, evse);
            const status = near.has(id) ? toStatus(evse.status) : null;
            if (status) found.set(id, status);
          }
        }
      }
      return found;
    },
  };
};

// ── Tap Electric, which has an API of its own

const TAP_API = "https://api.tapelectric.app/api/v1";

/**
 * Tap Electric's chargers near us, by hand and not by distance: its list has
 * chargers at people's own homes in it, one of them within 3 miles, which the
 * app must not send anyone to. Checked in December 2026.
 */
const TAP_SITES = [
  {
    id: "loc_968378f491fa4f8a84112f06ab69395c",
    name: "Cogent Energy, The Barn",
    address: "Hobb Lane",
    latitude: 53.3524671,
    longitude: -2.6262927,
  },
  {
    id: "loc_1424052f5b1a4b3f92eb4c8b765c10e4",
    name: "Oakwood Avenue Primary School",
    address: "Oakwood Avenue",
    latitude: 53.3988936,
    longitude: -2.5738653,
  },
  {
    id: "loc_0912d8084e7f481d8151f2da4967eec0",
    name: "Woolston Primary School",
    address: "Barnfield Road",
    latitude: 53.3996627,
    longitude: -2.5395799,
  },
  {
    id: "loc_c8b522c8a20f4347aea16f0e479d7a8f",
    name: "Brook Acre Primary School",
    address: "Hilden Road",
    latitude: 53.4085969,
    longitude: -2.5675969,
  },
];

// Its prices leave out VAT, and the 10% Tap adds for anyone paying as they go
// (tapelectric.app/subscription-pricing-drivers). With both, they match what
// Zapmap gives for the same chargers.
const TAP_VAT = 1.2;
const TAP_FEE = 1.1;

type TapCharger = {
  connectors?: {
    evseUid?: string;
    status?: string;
    powerWatt?: number;
    tariffId?: string | null;
  }[];
};

type TapTariff = {
  costPerKwh?: number;
  costPerStart?: number;
  costPerHour?: number;
  currency?: string;
};

const readTapConnectors = async (siteId: string) =>
  (
    await readJson<TapCharger[]>(
      `${TAP_API}/public-locations/${siteId}/chargers`,
    )
  ).body.flatMap(({ connectors }) => connectors ?? []);

const readTapPrice = async (tariffId: string): Promise<Price | null> => {
  const { body: tariff } = await readJson<TapTariff>(
    `${TAP_API}/public-tariffs?tariffId=${encodeURIComponent(tariffId)}`,
  );
  if (!tariff.costPerKwh || tariff.currency !== "GBP") return null;
  if (tariff.costPerStart || tariff.costPerHour) return null;
  const pence = Math.round(tariff.costPerKwh * TAP_VAT * TAP_FEE * 100);
  return { from: pence, to: pence };
};

const tapElectric: Feed = {
  name: "Tap Electric",

  readPlaces: async () => {
    const places: Place[] = [];
    const prices = new Map<string, Price | null>();
    for (const site of TAP_SITES) {
      const connectors = await readTapConnectors(site.id);
      for (const { tariffId } of connectors) {
        if (tariffId && !prices.has(tariffId)) {
          prices.set(tariffId, await readTapPrice(tariffId));
        }
      }
      if (connectors.length === 0) continue;
      places.push({
        ...site,
        network: "Tap Electric",
        distanceMiles: oneDecimal(milesAway(site.latitude, site.longitude)),
        bays: connectors.map((connector) => ({
          id: connector.evseUid ?? "",
          connectors: [
            {
              // Not in what it sends. All are 22 kW, and Type 2 on Zapmap for
              // the three it lists.
              type: "Type 2",
              kw: connector.powerWatt
                ? Math.round(connector.powerWatt / 1000)
                : null,
              price: prices.get(connector.tariffId ?? "") ?? null,
            },
          ],
        })),
      });
    }
    return places;
  },

  readStatuses: async (places) => {
    const found = new Map<string, Status>();
    await Promise.all(
      places.map(async ({ id }) => {
        for (const { evseUid, status: word } of await readTapConnectors(id)) {
          const status = toStatus(word);
          if (evseUid && status) found.set(evseUid, status);
        }
      }),
    );
    return found;
  },
};

// ── Every feed there is

export const FEEDS: Feed[] = [
  tapElectric,
  ocpiFeed({
    name: "Evolt",
    network: "Evolt",
    locations: "https://info-ecp.smartcharging.uk/locations/1",
    tariffs: "https://info-ecp.smartcharging.uk/locations/1/tariffs",
  }),
  // Runs the feeds of IONITY, bp pulse, Pod Point and evyve. One key covers
  // whichever of them it has been granted. It allows 30 tariff requests an hour
  // and one status request every 30 seconds.
  ocpiFeed({
    name: "Eco-Movement",
    keyName: "ECO_MOVEMENT_API_KEY",
    locations: "https://open-chargepoints.com/api/ocpi/cpo/2.2.1/locations",
    tariffs: "https://open-chargepoints.com/api/ocpi/cpo/2.2.1/tariffs",
    statuses: "https://open-chargepoints.com/api/statuses",
    pageSize: 1000,
  }),
];
