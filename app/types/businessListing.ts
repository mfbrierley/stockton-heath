// One approved, paid-for business, as the app receives it.
//
// Mirrors LOCAL_BUSINESS_FIELDS in backend/src/index.ts by hand - there is no
// shared types package between the app and the backend, and the backend picks
// its columns explicitly so that a column added to BusinessListing later
// cannot leak into a response anyone with the app can read.
//
// Every optional text field arrives as "" rather than null when the business
// left it blank. The fields after `imageUrl` are only sent by
// GET /local-businesses; a backend from before Local businesses sends the
// first six alone, so they are optional here and every screen copes without
// them.
export type BusinessListing = {
  id: number;
  businessName: string;
  // One of the eight the backend allows. Not narrowed to a union here on
  // purpose: the app is shipped separately from the backend, and a listing
  // filed under a category added after this build went out should still
  // appear rather than fail to type. The filters are built from whatever
  // comes back, so a new one needs no change here.
  category: string;
  // The offer, or "" for a listing without one. The backend only sends it
  // when it is to be shown, so "" is the whole test.
  discountText: string;
  description: string;
  imageUrl: string | null;
  businessType?: string;
  address?: string;
  phone?: string;
  website?: string;
  // The plain-text line under the name on the Featured card.
  tagline?: string;
  // The wide picture across the top of the Featured card, if the business
  // gave one. Otherwise the card uses `imageUrl`.
  featuredImageUrl?: string | null;
};

// GET /local-businesses: the Featured business, then everyone else in the
// order they are drawn - offers A-Z, then the rest A-Z.
export type LocalBusinesses = {
  featured: BusinessListing | null;
  listings: BusinessListing[];
};

export const hasOffer = (listing: BusinessListing): boolean =>
  listing.discountText.trim().length > 0;
