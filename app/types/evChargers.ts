/** Mirrors `EvCharger` in backend/src/evChargers.ts. */
export interface EvCharger {
  /** Google's place id */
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
    /** How many are free now. Null where the network doesn't say. */
    available: number | null;
    outOfService: number;
    /** Pence per kWh, a range where it depends on the time of day. */
    price?: { from: number; to: number } | null;
  }[];
  /** When the network last reported, for the oldest of its connectors. */
  updatedAt: string | null;
  /** Anyone else Google asks to be credited for this place. */
  credits: { name: string; url: string | null }[];
}

export interface EvChargersResponse {
  data: EvCharger[];
  /** Ask again with this for the places after these. Null at the end. */
  next: string | null;
  fetchedAt: number;
}
