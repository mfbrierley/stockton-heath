// One approved business, as the app receives it.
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
  // The offer, or "" for a listing without one. Only Premium listings carry
  // one, and the backend only sends it when it is to be shown, so "" is the
  // whole test.
  discountText: string;
  description: string;
  imageUrl: string | null;
  businessType?: string;
  // The tier it is shown at. "free": its name, what it does and its phone
  // number, in the directory, and nothing else is sent. "premium": a card
  // with photos, words and ways to get in touch, and a page of its own.
  // Missing from a backend before the tiers, whose every listing was a paid
  // discount, so missing reads as premium.
  plan?: "free" | "premium";
  // More photos for the business's own page, after imageUrl.
  photos?: string[];
  address?: string;
  // On a free listing this can be an email address instead, for a business
  // with no number to give. Never on premium, where it is the Call button.
  phone?: string;
  website?: string;
  // The booking button on the business's own page, and its words ("Book a
  // table"). Both "" when the business has no booking link: no button.
  bookingUrl?: string;
  bookingLabel?: string;
};

// GET /local-businesses: every listing in the order it is drawn - premium
// A-Z, then free A-Z.
export type LocalBusinesses = {
  listings: BusinessListing[];
};

export const hasOffer = (listing: BusinessListing): boolean =>
  listing.discountText.trim().length > 0;
