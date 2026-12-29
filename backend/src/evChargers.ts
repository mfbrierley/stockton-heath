// Public EV chargers within three miles of Stockton Heath, with which are
// available and the price per kWh, read from the networks in evFeeds.ts.
//
// Where the chargers are and what they cost changes rarely and is a big read
// (a network's feed is the whole country), so that is once a day, keeping only
// what is near. Which are available is read when someone opens the page, and at
// most once a minute however many people do.

import { type Bay, type Feed, FEEDS, type Place, type Status } from "./evFeeds";

const PLACES_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How often the day-old check runs, and so how soon a failed read is retried. */
export const EV_PLACES_CHECK_MS = 60 * 60 * 1000;

const STATUS_FRESH_MS = 60 * 1000;
// Someone is looking at the page, so after this they get what there is, and a
// slow read carries on for whoever is next.
const STATUS_WAIT_MS = 6_000;
// Past this a charger is shown without a live status, rather than one that
// has probably changed.
const STATUS_MAX_AGE_MS = 10 * 60 * 1000;

/** Mirrored by app/types/evChargers.ts in the app. */
export type EvCharger = Omit<Place, "bays"> & {
  /** Fastest first. */
  connectors: (Bay["connectors"][number] & {
    count: number;
    /** How many can be used now. Null where there is no live status. */
    available: number | null;
    outOfService: number;
  })[];
};

type FeedState = {
  places: Place[];
  placesReadAt: number;
  statuses: Map<string, Status>;
  statusesReadAt: number;
  /** When a read was last started, so a failing feed isn't asked again at once. */
  statusesTriedAt: number;
  reading: Promise<void> | null;
};

const states = new Map<Feed, FeedState>();

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : error;

const secondsSince = (startedAt: number) =>
  `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;

/**
 * Reads the places of any feed not read in the last day. Never throws: this
 * runs on a timer inside the same process as the fuel, bins and bridge alerts.
 * A failed read keeps the last good one.
 */
export const syncEvChargers = async (): Promise<void> => {
  for (const feed of FEEDS) {
    if (feed.keyName && !process.env[feed.keyName]) continue;
    const readAt = states.get(feed)?.placesReadAt ?? 0;
    if (Date.now() - readAt < PLACES_MAX_AGE_MS - EV_PLACES_CHECK_MS / 2) {
      continue;
    }
    const startedAt = Date.now();
    try {
      const places = await feed.readPlaces();
      // Changed in place, since a status read may be part way through with it.
      const state = states.get(feed) ?? {
        places,
        placesReadAt: 0,
        statuses: new Map(),
        statusesReadAt: 0,
        statusesTriedAt: 0,
        reading: null,
      };
      state.places = places;
      state.placesReadAt = Date.now();
      states.set(feed, state);
      console.log(
        `EV chargers: ${places.length} near from ${feed.name}, read in ${secondsSince(startedAt)}`,
      );
    } catch (error) {
      console.error(
        `EV charger places error (${feed.name}):`,
        errorText(error),
      );
    }
  }
};

const readStatuses = async (feed: Feed, state: FeedState): Promise<void> => {
  const startedAt = Date.now();
  state.statusesTriedAt = startedAt;
  try {
    state.statuses = await feed.readStatuses(state.places);
    state.statusesReadAt = Date.now();
    if (Date.now() - startedAt > STATUS_WAIT_MS) {
      console.log(
        `EV charger statuses from ${feed.name} took ${secondsSince(startedAt)}`,
      );
    }
  } catch (error) {
    console.error(`EV charger status error (${feed.name}):`, errorText(error));
  }
};

const isLive = (state: FeedState) =>
  Date.now() - state.statusesReadAt <= STATUS_MAX_AGE_MS;

const toCharger = (state: FeedState, { bays, ...place }: Place): EvCharger => {
  const live = isLive(state);
  const groups = new Map<
    string,
    {
      connector: Bay["connectors"][number];
      statuses: (Status | undefined)[];
    }
  >();
  for (const bay of bays) {
    // A bay with two of the same connector still only charges one car.
    const kinds = new Map(
      bay.connectors.map((c) => [JSON.stringify([c.type, c.kw, c.price]), c]),
    );
    for (const [kind, connector] of kinds) {
      const group = groups.get(kind) ?? { connector, statuses: [] };
      group.statuses.push(live ? state.statuses.get(bay.id) : undefined);
      groups.set(kind, group);
    }
  }
  return {
    ...place,
    connectors: [...groups.values()]
      .map(({ connector, statuses }) => {
        const available = statuses.filter((s) => s === "available").length;
        return {
          ...connector,
          count: statuses.length,
          // None available is only certain when every one of them is known.
          available:
            available === 0 && statuses.includes(undefined) ? null : available,
          outOfService: statuses.filter((s) => s === "outOfService").length,
        };
      })
      .sort((a, b) => (b.kw ?? 0) - (a.kw ?? 0)),
  };
};

/**
 * Every charger near, nearest first, with its status as of a minute ago at
 * most. Null until a feed has been read. `checkedAt` is the oldest status read
 * of those shown, and null if there is no live status at all.
 */
export const getEvChargers = async (): Promise<{
  data: EvCharger[];
  checkedAt: number | null;
} | null> => {
  const near = [...states].filter(([, state]) => state.places.length > 0);
  if (near.length === 0) return null;

  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.all(
      near.map(([feed, state]) => {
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
    ),
    new Promise((resolve) => {
      timer = setTimeout(resolve, STATUS_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);

  const readAt = near
    .filter(([, state]) => isLive(state))
    .map(([, state]) => state.statusesReadAt);
  return {
    data: near
      .flatMap(([, state]) =>
        state.places.map((place) => toCharger(state, place)),
      )
      .sort((a, b) => a.distanceMiles - b.distanceMiles),
    checkedAt: readAt.length > 0 ? Math.min(...readAt) : null,
  };
};
