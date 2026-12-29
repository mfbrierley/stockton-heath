/** Mirrors `EvCharger` in backend/src/evChargers.ts and `Place` in evFeeds.ts. */
export interface EvCharger {
  id: string;
  name: string;
  /** Who runs it. Null where the network's feed doesn't say. */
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
    /** Pence per kWh, a range where it depends on the time of day. */
    price: { from: number; to: number } | null;
  }[];
}

export interface EvChargersResponse {
  data: EvCharger[];
  /** When the networks were last asked. Null with no live status at all. */
  checkedAt: number | null;
}
