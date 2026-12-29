import { BusinessListing, LocalBusinesses } from "../app/types/businessListing";

// One place that fetches the Local businesses page, shared by the tab, the
// business page and the check that decides whether the tab shows.
//
// GET /local-businesses is the source. A backend from before it answers 404,
// and then the old list of discounts is read instead and drawn the same way,
// so this build can go out before or after the backend without a gap.

const backendUrl = (): string => {
  const url = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!url) throw new Error("EXPO_PUBLIC_BACKEND_URL is not set");
  return url;
};

// The last answer, by id, so tapping a card opens its page at once rather
// than fetching what is already on screen. Never written to storage: a
// business that changes or withdraws its offer must disappear from the app
// the next time anyone looks, not linger in a saved copy.
const lastSeen = new Map<number, BusinessListing>();

export const cachedBusiness = (id: number): BusinessListing | null =>
  lastSeen.get(id) ?? null;

// The same answer in the backend's order, for what shows listings without
// asking for them itself: the Shop Local tab's own visibility and Home's
// offers. Empty until the first answer. Whoever fetches, they all hear.
let latest: BusinessListing[] = [];
const listeners = new Set<() => void>();

export const latestBusinesses = (): BusinessListing[] => latest;

export const subscribeToBusinesses = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// Fetches are numbered so that a slow early one landing after a quick later
// one can't put back an offer that has since been withdrawn.
let asked = 0;
let answered = 0;

export const fetchLocalBusinesses = async (): Promise<LocalBusinesses> => {
  const request = ++asked;
  const base = backendUrl();
  const res = await fetch(`${base}/local-businesses`);

  let page: LocalBusinesses;
  if (res.status === 404) {
    const old = await fetch(`${base}/business-listings`);
    if (!old.ok) throw new Error(`${old.status}`);
    const json: unknown = await old.json();
    const listings = Array.isArray(json) ? (json as BusinessListing[]) : [];
    // Every listing in the old list was a paid one with an offer; A-Z is the
    // order it came in.
    page = {
      listings: listings.map((listing) => ({
        ...listing,
        plan: "premium" as const,
      })),
    };
  } else {
    if (!res.ok) throw new Error(`${res.status}`);
    const json = (await res.json()) as Partial<LocalBusinesses>;
    page = { listings: Array.isArray(json.listings) ? json.listings : [] };
  }

  if (request > answered) {
    answered = request;
    latest = page.listings;
    lastSeen.clear();
    latest.forEach((listing) => lastSeen.set(listing.id, listing));
    listeners.forEach((listener) => listener());
  }
  return page;
};

// The first listed business that passes `test`: from the last answer if it
// is there, otherwise from a fresh one. null if no listing passes. For the
// places that know a business by something other than its id - the bin
// collections sponsor's advert knows its website.
export const findBusiness = async (
  test: (listing: BusinessListing) => boolean,
): Promise<BusinessListing | null> => {
  const known = [...lastSeen.values()].find(test);
  if (known) return known;
  const page = await fetchLocalBusinesses();
  return page.listings.find(test) ?? null;
};

// A free listing: a name, what the business does and its phone number, in
// the directory, with no card or page of its own.
export const isFree = (listing: BusinessListing): boolean =>
  listing.plan === "free";

// The page split the way it is drawn: Premium (with an offer first, then
// A-Z), then the free directory A-Z. The backend already sends them in that
// order and this keeps it; split here by the same test rather than trusting
// the boundary.
export const splitByTier = (listings: BusinessListing[]) => ({
  premium: listings.filter((listing) => !isFree(listing)),
  free: listings.filter(isFree),
});
