import {
  BusinessListing,
  hasOffer,
  LocalBusinesses,
} from "../app/types/businessListing";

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

export const fetchLocalBusinesses = async (): Promise<LocalBusinesses> => {
  const base = backendUrl();
  const res = await fetch(`${base}/local-businesses`);

  let page: LocalBusinesses;
  if (res.status === 404) {
    const old = await fetch(`${base}/business-listings`);
    if (!old.ok) throw new Error(`${old.status}`);
    const json: unknown = await old.json();
    const listings = Array.isArray(json) ? (json as BusinessListing[]) : [];
    // Every listing in the old list had an offer; A-Z is the order it came in.
    page = { featured: null, listings };
  } else {
    if (!res.ok) throw new Error(`${res.status}`);
    const json = (await res.json()) as Partial<LocalBusinesses>;
    page = {
      featured: json.featured ?? null,
      listings: Array.isArray(json.listings) ? json.listings : [],
    };
  }

  lastSeen.clear();
  if (page.featured) lastSeen.set(page.featured.id, page.featured);
  page.listings.forEach((listing) => lastSeen.set(listing.id, listing));
  return page;
};

// The page split the way it is drawn. The backend already sends offers
// first; split here by the same test rather than trusting the boundary.
export const splitByOffer = (listings: BusinessListing[]) => ({
  offers: listings.filter(hasOffer),
  others: listings.filter((listing) => !hasOffer(listing)),
});
