// Notification email for Local businesses (formerly Local Offers).
//
// Sent through Resend's HTTP API from info@stocktonheathapp.com, rather than
// SMTP. DigitalOcean blocks outbound SMTP (ports 25, 465 and 587) on every
// droplet and declined to lift it, so neither nodemailer nor the IONOS mailbox
// itself can send from here. Resend runs on 443, signs the mail for
// stocktonheathapp.com (its records are on the domain at IONOS), and replies
// go to the IONOS inbox like any other mail to info@. Until October 2026 this
// went through the Gmail API from stocktonheathapp@gmail.com.
//
// Hand-rolled against fetch rather than pulling in Resend's SDK: the droplet
// has 1GB of RAM and a history of deploys failing on disk, and one POST needs
// no dependency at all.
//
// Configured lazily like the other integrations: nothing here throws at boot,
// because a missing mail setting must not take weather, bins, fuel and bridge
// alerts down with it. If email isn't configured the send is skipped and
// logged, and whatever the business was doing still succeeds.

import { randomUUID } from "node:crypto";
import { freeMonthTrialEnd, FREE_UNTIL, isLaunched, launchAt, ukDate } from "./launch";

const SEND_URL = "https://api.resend.com/emails";

// The sender everything goes out as. Overridable, but the domain has to be
// the one verified in Resend or every send is refused.
const DEFAULT_FROM = "Stockton Heath <info@stocktonheathapp.com>";

interface Message {
  to: string;
  subject: string;
  body: string;
  // Makes sending the same message again a no-op at Resend for 24 hours.
  // Set for everything a Stripe webhook sends: Stripe delivers an event again
  // when our answer is slow or lost, and without this the business would get
  // its VAT invoice email twice.
  key?: string;
}

let configWarned = false;

const apiKey = (): string | null => {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (!configWarned) {
      console.error("RESEND_API_KEY is not set - email is disabled");
      configWarned = true;
    }
    return null;
  }
  return key;
};

const fromHeader = (): string => process.env.MAIL_FROM ?? DEFAULT_FROM;

// Where the app's owner hears about new accounts, listings and payments. The
// same variable decides who may approve from the portal (index.ts), so the
// owner's login address and the address these go to are one setting.
const ownerAddress = (): string | null => process.env.OWNER_EMAIL ?? null;

const MAX_ATTEMPTS = 4;

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// How long to wait before trying again. Resend says when, for rate limits;
// otherwise a growing pause with some jitter, so the hourly reminder sweep's
// burst of sends doesn't retry in lockstep and hit the limit again.
const backoff = (attempt: number, retryAfter: string | null): number => {
  const seconds = Number(retryAfter);
  if (retryAfter && Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds, 30) * 1000;
  }
  return attempt * 1000 + Math.floor(Math.random() * 500);
};

// Never rejects. Notification is a side effect of someone's action, so a mail
// failure must not turn their successful save into an error. Failures are
// logged loudly enough to find later.
//
// Retried on network errors, server errors and rate limits. Every attempt
// carries the same idempotency key - the caller's, or one made up here - so a
// retry after a request that did get through can't send the email twice.
export const send = async (message: Message): Promise<void> => {
  const key = apiKey();
  if (!key) return;

  const idempotencyKey = message.key ?? randomUUID();
  const label = `"${message.subject}" to ${message.to}`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const last = attempt === MAX_ATTEMPTS;
    try {
      const response = await fetch(SEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          from: fromHeader(),
          to: [message.to],
          subject: message.subject,
          text: message.body,
        }),
      });

      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          id?: string;
        };
        console.log(`Sent "${message.subject}" (${data.id ?? "no id"})`);
        return;
      }

      const text = await response.text();
      let name = "";
      try {
        name = (JSON.parse(text) as { name?: string }).name ?? "";
      } catch {
        // Not JSON: logged as it is below.
      }

      // The same key with a different body: an earlier delivery of this
      // event already sent its email, and the listing has changed since.
      // That is the duplicate the key exists to stop, not a failure.
      if (name === "invalid_idempotent_request") {
        console.log(
          `Not resending ${label}: already sent under ${idempotencyKey}`,
        );
        return;
      }

      // Worth another go: Resend's side, a per-second rate limit, or the
      // same send still in flight. A daily or monthly quota is not - it
      // won't have reset in a few seconds.
      const retryable =
        response.status >= 500 ||
        name === "rate_limit_exceeded" ||
        name === "concurrent_idempotent_requests";

      if (!retryable || last) {
        console.error(`Failed to send ${label} (${response.status}): ${text}`);
        return;
      }
      await wait(backoff(attempt, response.headers.get("retry-after")));
    } catch (error) {
      if (last) {
        console.error(
          `Failed to send ${label}:`,
          error instanceof Error ? error.message : error,
        );
        return;
      }
      await wait(backoff(attempt, null));
    }
  }
};

// Deliberately not awaited by callers: the business's request shouldn't wait
// on Resend. `send` swallows its own errors, so there is no unhandled
// rejection.
export const notify = (message: Message): void => {
  void send(message);
};

export const notifyOwner = (
  subject: string,
  body: string,
  key?: string,
): void => {
  const to = ownerAddress();
  if (!to) {
    console.error("OWNER_EMAIL is not set - owner not notified");
    return;
  }
  notify({ to, subject, body, key });
};

// ── Templates ─────────────────────────────────────────────────────────────────

const PORTAL = (): string =>
  process.env.PORTAL_BASE_URL ?? "https://stockton-heath-support.vercel.app/business";

const SIGN_OFF = "\n\nStockton Heath\nThe community app for the village";

// Whether VAT is added on top of the advertised price. The same switch the
// checkout reads, so what we tell someone the price is and what Stripe
// actually charges them can never disagree: one variable decides both.
const vatAdded = (): boolean => Boolean(process.env.STRIPE_TAX_RATE_ID);

// A price as it is advertised. VAT is not ours, it just passes through us -
// so the only thing that changes is whether we say so.
const plusVat = (pounds: number, per: string): string =>
  vatAdded() ? `£${pounds} ${per} plus VAT` : `£${pounds} ${per}`;

// The subscription price for a plan, as someone deciding now is charged it:
// £10 a month for a listing, £15 with an offer. (The first businesses, who
// pay £10 with an offer, are never sent a price - they have already paid.)
const PRICE = (plan: string | undefined): string =>
  plusVat(plan === "listing" ? 10 : 15, "a month");

// Pence to "£24.00". Stripe reports every amount in the smallest unit, and a
// receipt that says "2400" is not a receipt.
const money = (amount: number, currency: string): string => {
  const prefix = currency.toLowerCase() === "gbp" ? "£" : `${currency.toUpperCase()} `;
  return `${prefix}${(amount / 100).toFixed(2)}`;
};

interface ListingSummary {
  businessName: string;
  plan?: string;
  discountText: string;
  description: string;
  contactEmail: string;
  active: boolean;
  subscriptionStatus?: string;
}

// The offer, when the listing has one - "" for a listing without.
const offerOf = (listing: ListingSummary): string =>
  listing.plan !== "listing" && listing.discountText ? listing.discountText : "";

// "Your offer: £1 coffee all day\n\n", or nothing for a listing without one.
const offerLine = (listing: ListingSummary, label = "Your offer"): string =>
  offerOf(listing) ? `${label}: ${offerOf(listing)}\n\n` : "";

// Before launch nothing is in the app yet, so "live" and "residents can see
// it" are untrue however approved and paid-for a listing is. Every email that
// would say so says when instead.
const opensOn = (): string => ukDate(launchAt());

// The offer as it stands for someone deciding now, or "" once it has gone:
// subscribing after launch is charged straight away.
const freeMonthOffer = (plan: string | undefined): string =>
  freeMonthTrialEnd() === null
    ? ""
    : `Start it before ${opensOn()} and your first month is free - nothing ` +
      `to pay until ${ukDate(FREE_UNTIL)}, then it's ${PRICE(plan)}. `;

// The parts of a listing residents see. Changing any of them sends the listing
// back to be read.
export type ReviewedField =
  | "businessName"
  | "discountText"
  | "description"
  | "imageUrl"
  | "businessType"
  | "address"
  | "phone"
  | "website"
  | "tagline"
  | "featuredImageUrl";

const FIELD_WORDS: Record<ReviewedField, string> = {
  businessName: "business name",
  discountText: "offer",
  description: "description",
  imageUrl: "photo",
  businessType: "type of business",
  address: "address",
  phone: "phone number",
  website: "website",
  tagline: "Featured tagline",
  featuredImageUrl: "Featured banner",
};

// "offer", "offer and photo", "business name, offer and photo".
const listWords = (words: string[]): string =>
  words.length <= 1
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

const capitalise = (value: string): string =>
  value.charAt(0).toUpperCase() + value.slice(1);

// Sent once, the first time a new account is seen - which is the first
// authenticated request, made the moment the listing page loads. So it goes
// out seconds before someone writes their listing, and is read minutes
// after: it says where things live, which is true on the day they sign up
// and still true a year later.
export const welcomeUser = (email: string, name: string | null): void => {
  const greeting = name ? `Hello ${name},` : "Hello,";
  notify({
    to: email,
    subject: "Welcome to Local businesses on the Stockton Heath app",
    body:
      `${greeting}\n\n` +
      `Thanks for signing up. Local businesses puts your business in front ` +
      `of residents using the Stockton Heath app - with an offer for them, ` +
      `if you'd like one.\n\n` +
      `You can manage your account and change your listing any time ` +
      `here:\n${PORTAL()}/listing\n\n` +
      `Any questions, just reply to this email.` +
      SIGN_OFF,
  });
};

// The owner's copy. Sent at the same moment, so a signup is visible without
// having to go and look.
export const userSignedUp = (email: string, name: string | null): void => {
  notifyOwner(
    `New account: ${name ?? email}`,
    `${name ?? "Someone"} has signed up for Local businesses.\n\n` +
      `Email: ${email}\n\n` +
      `They have not written a listing yet - this is the account only. ` +
      `You'll get a separate note if they subscribe.\n\n` +
      `Every account is here:\n${PORTAL()}/admin/users\n`,
  );
};

// Saving a listing sends nothing: it would say what the page they were still
// looking at already said, and the day-later reminder covers someone who
// walks away far better than a receipt sent while they were still typing.

// Sent when a business changes something residents see on a listing that had
// been approved. Every such change goes back to be read, so this always says
// so - there is no "updated, and still live" case.
export const listingUpdated = (
  listing: ListingSummary,
  changed: readonly ReviewedField[],
): void => {
  // Nobody has been told this listing exists yet, so there is nothing to
  // correct - and the message below would be untrue: there is no
  // subscription for it to be unaffected.
  if (!listing.active || changed.length === 0) return;

  const what = listWords(changed.map((field) => FIELD_WORDS[field]));
  const offerChanged = changed.includes("discountText") && offerOf(listing) !== "";

  notify({
    to: listing.contactEmail,
    subject:
      changed.length === 1
        ? `We're checking your new ${what}`
        : "We're checking your changes",
    body:
      `You've changed the ${what} for ${listing.businessName}` +
      (offerChanged ? `. Your offer now reads:\n\n${offerOf(listing)}\n\n` : ".\n\n") +
      `Everything residents see is read before it goes in the app, so ` +
      (isLaunched()
        ? `your listing comes out of the app until we've looked at it. ` +
          `We'll email you when it's back. `
        : `we'll read it again before Local businesses opens in the app on ` +
          `${opensOn()}. We'll email you when it's approved. `) +
      `Your subscription and payments aren't affected.` +
      SIGN_OFF,
  });

  notifyOwner(
    `${capitalise(what)} changed, needs approving: ${listing.businessName}`,
    `${listing.businessName} has changed their ${what} and dropped back ` +
      `into the approval queue.\n\n` +
      (offerChanged ? `New offer: ${offerOf(listing)}\n` : "") +
      (changed.includes("description")
        ? `New description: ${listing.description || "(none given)"}\n`
        : "") +
      `Contact: ${listing.contactEmail}\n\n` +
      `Review it here:\n${PORTAL()}/admin\n`,
  );
};

// Sent once, a day after a listing was written that nobody has paid for.
//
// The only chasing this sends, and it says so: a business that has thought
// better of it should be able to read this, do nothing, and know that is the
// end of it.
//
// The owner is not copied. Non-payers are a list he can already read on the
// Approvals page, under a heading that says nobody is waiting on him.
export const subscriptionReminder = (listing: ListingSummary): void => {
  notify({
    to: listing.contactEmail,
    subject: `${listing.businessName} isn't in the app yet`,
    body:
      `You wrote a listing for ${listing.businessName} yesterday - thanks ` +
      `for that.\n\n` +
      offerLine(listing) +
      `It's saved, but residents can't see it until your subscription ` +
      `starts. ` +
      (freeMonthOffer(listing.plan) || `It's ${PRICE(listing.plan)}. `) +
      `You can cancel any time, and it takes a minute here:\n` +
      `${PORTAL()}/listing\n\n` +
      `If you've changed your mind that's completely fine - there's nothing ` +
      `to cancel and nothing to reply to. This is the only reminder we'll ` +
      `send.\n\n` +
      `Any questions, just reply to this email.` +
      SIGN_OFF,
  });
};

export const listingApproved = (listing: ListingSummary): void => {
  const live = listing.active && isLaunched();

  notify({
    to: listing.contactEmail,
    subject: live ? "Your listing is live in the app" : "Your listing has been approved",
    body: live
      ? `Good news - the listing for ${listing.businessName} has been ` +
        `approved and is now live in the Stockton Heath app.\n\n` +
        `Residents can see it right now.\n\n` +
        `You can change it any time here:\n${PORTAL()}/listing` +
        SIGN_OFF
      : listing.active
        ? `Good news - the listing for ${listing.businessName} has been ` +
          `approved.\n\n` +
          `Local businesses opens to residents in the Stockton Heath app on ` +
          `${opensOn()}, and yours will be there from the start. There's ` +
          `nothing else for you to do.\n\n` +
          `You can see it here:\n${PORTAL()}/listing` +
          SIGN_OFF
        : `The listing for ${listing.businessName} has been approved.\n\n` +
          (isLaunched()
            ? `It will appear in the app as soon as your subscription is active. `
            : `It will be in the app when Local businesses opens on ${opensOn()}, ` +
              `once your subscription has started. ` + freeMonthOffer(listing.plan)) +
          `You can set that up here:\n${PORTAL()}/listing` +
          SIGN_OFF,
  });
};

// An admin has taken their listing out of the app. Nothing else told them:
// the removal cancels their subscription at Stripe, and the webhook that
// fires arrives to find the row already deleted, so it matches nothing and
// says nothing. Without this they find out by noticing.
//
// The owner is not copied - they are the one who just did it.
export const listingRemoved = (listing: ListingSummary): void => {
  notify({
    to: listing.contactEmail,
    subject: "Your listing has been taken out of the app",
    body:
      `We've removed the listing for ${listing.businessName} from the ` +
      `Stockton Heath app, so residents can no longer see it.\n\n` +
      offerLine(listing, "The offer was") +
      // Said first and plainly, because it is the part with money in it.
      (listing.active
        ? listing.subscriptionStatus === "trialing"
          ? `Your subscription has been stopped during your free month, so ` +
            `you won't be charged anything.\n\n`
          : `Your subscription has been stopped, so you won't be charged again.\n\n`
        : "") +
      `If you think this is a mistake, or you'd like to know why, just reply ` +
      `to this email and someone will get back to you.` +
      SIGN_OFF,
  });
};

// What a paid invoice tells the customer, pulled out of the Stripe object by
// the caller so this file needs nothing from the Stripe SDK.
export interface PaidInvoice {
  // Everything in the smallest currency unit, as Stripe reports it.
  total: number;
  tax: number;
  currency: string;
  // Stripe's own hosted invoice - the actual VAT document, with a Download
  // PDF button on it. Linked rather than attached: it is always the current
  // version, and it can be reached again months later without digging this
  // email out.
  url: string | null;
  // The first payment of a subscription reads differently from the eleventh.
  first: boolean;
}

// The sum and its VAT, and where the invoice is.
const receiptLines = (total: number, tax: number, currency: string, url: string | null): string => {
  const vat = tax > 0;
  const document = vat ? "VAT invoice" : "invoice";
  return (
    (vat
      ? `That's ${money(total - tax, currency)} plus ${money(tax, currency)} VAT.\n\n`
      : "") +
    (url
      ? `Your ${document} is here:\n${url}\n\n`
      : // No URL means Stripe hasn't hosted one yet - so say where it can
        // still be found rather than pretending nothing is missing.
        `Reply to this email if you need a copy of your ${document}.\n\n`)
  );
};

// Sent every time money is actually taken for a subscription - the first
// payment, every renewal, and the difference charged for adding an offer.
//
// The owner is not copied. They get told once, when the subscription starts;
// a note every month for every business would be a filing cabinet, not news.
//
// `key`, here and on the other emails a Stripe webhook sends, names the event
// that caused it, so Stripe delivering that event twice sends one email.
export const invoicePaid = (
  listing: ListingSummary,
  invoice: PaidInvoice,
  key?: string,
): void => {
  notify({
    to: listing.contactEmail,
    subject: invoice.tax > 0 ? "Your VAT invoice" : "Your invoice",
    body:
      `We've taken ${money(invoice.total, invoice.currency)} for ${listing.businessName}.\n\n` +
      receiptLines(invoice.total, invoice.tax, invoice.currency, invoice.url) +
      (invoice.first
        ? `This is the first of your monthly payments. Your listing stays in ` +
          `the app for as long as it runs, and you can stop it any time ` +
          `here:\n${PORTAL()}/listing`
        : `Nothing for you to do - your listing stays in the app.`) +
      SIGN_OFF,
    key,
  });
};

// Sent when the subscription starts, which is also the moment the listing
// is really saved: a listing written but never paid for is nobody's news, so
// nothing goes out before this.
// `freeUntil` is set when the subscription began with the free month before
// launch: nothing has been paid, and the email says when the first payment is
// rather than thanking them for one.
export const subscriptionStarted = (
  listing: ListingSummary,
  approved: boolean,
  freeUntil: Date | null = null,
  key?: string,
): void => {
  const launched = isLaunched();
  const live = approved && launched;

  const set = freeUntil
    ? `Thanks - the subscription for ${listing.businessName} is set up`
    : `Thanks - your ${PRICE(listing.plan)} for ${listing.businessName} is set up`;

  // Said once and plainly, because it is the part with money in it.
  const free = freeUntil
    ? `Your first month is free: there's nothing to pay until ` +
      `${ukDate(freeUntil)}, then it's ${PRICE(listing.plan)}. If you cancel before ` +
      `${ukDate(freeUntil)}, you won't be charged anything.\n\n`
    : "";

  const status = live
    ? ""
    : approved
      ? `Your listing is approved. Local businesses opens to residents in the ` +
        `Stockton Heath app on ${opensOn()}, and yours will be there from ` +
        `the start - there's nothing else for you to do.\n\n`
      : `Someone reads every listing before it appears in the app, ` +
        `usually within 24 hours. We'll email you as soon as yours is ` +
        (launched
          ? `live - there's nothing else for you to do.\n\n`
          : `approved. Local businesses opens to residents in the app on ` +
            `${opensOn()}.\n\n`);

  notify({
    to: listing.contactEmail,
    // A different subject from the one they got when they saved it, so the
    // two never look like the same email sent twice.
    subject: live ? "Your listing is live in the app" : "Your subscription is set up",
    body:
      (live
        ? `${set}, and your listing is live in the Stockton Heath app.\n\n`
        : `${set}.\n\n`) +
      free +
      status +
      offerLine(listing) +
      `You can change your listing any time here:\n${PORTAL()}/listing` +
      SIGN_OFF,
    // Two emails from one event, so each gets its own key.
    key: key ? `${key}/business` : undefined,
  });

  notifyOwner(
    approved
      ? `New subscriber: ${listing.businessName}`
      : `New subscriber to approve: ${listing.businessName}`,
    `${listing.businessName} has started a subscription.\n\n` +
      `Plan: ${listing.plan === "listing" ? "listing" : "listing with an offer"}\n` +
      (offerOf(listing) ? `Offer: ${offerOf(listing)}\n` : "") +
      `Description: ${listing.description || "(none given)"}\n` +
      `Contact: ${listing.contactEmail}\n` +
      (freeUntil ? `Free until: ${ukDate(freeUntil)}\n` : "") +
      `Approved: ${
        approved
          ? launched
            ? "yes - they are now live in the app"
            : `yes - they go live on ${opensOn()}`
          : "not yet - still needs approving"
      }\n\n` +
      (approved ? "" : `Review it here:\n${PORTAL()}/admin\n`),
    key ? `${key}/owner` : undefined,
  );
};

// The owner's warning, three days before a free month ends on a listing
// nobody has approved. Without it, the first payment would be taken for a
// month the business can't be seen in. Not sent to the business: the decision
// is the owner's, and either way of making it fixes the problem.
export const freeMonthEndingUnapproved = (
  listing: ListingSummary,
  endsAt: Date,
  key?: string,
): void => {
  notifyOwner(
    `First payment on ${ukDate(endsAt)}, not yet approved: ${listing.businessName}`,
    `${listing.businessName}'s free month ends on ${ukDate(endsAt)}, when ` +
      `their first payment of ${PRICE(listing.plan)} is taken - but their listing ` +
      `hasn't been approved, so it isn't in the app.\n\n` +
      `Approve it, or remove it to cancel their subscription before anything ` +
      `is charged:\n${PORTAL()}/admin\n\n` +
      (offerOf(listing) ? `Offer: ${offerOf(listing)}\n` : "") +
      `Contact: ${listing.contactEmail}\n`,
    key,
  );
};

// A business has added an offer to its listing, or dropped it. Adding one
// charges the difference straight away (that receipt is invoicePaid's) and
// sends the offer to be read; dropping one changes the price from the next
// payment.
export const planChanged = (listing: ListingSummary, addedOffer: boolean): void => {
  notify({
    to: listing.contactEmail,
    subject: addedOffer ? "We're checking your new offer" : "Your offer has been taken off",
    body: addedOffer
      ? `You've added an offer to ${listing.businessName}'s listing:\n\n` +
        `${offerOf(listing)}\n\n` +
        `Your subscription is now ${PRICE("offer")}, and we've charged the ` +
        `difference for the rest of this month. Everything residents see is ` +
        `read before it goes in the app, so your listing comes out of the ` +
        `app until we've looked at it - usually within 24 hours. We'll ` +
        `email you when it's back.` +
        SIGN_OFF
      : `You've taken the offer off ${listing.businessName}'s listing. Your ` +
        `listing stays in the app without it, and your subscription is ` +
        `${PRICE("listing")} from your next payment.\n\n` +
        `You can add an offer again any time here:\n${PORTAL()}/listing` +
        SIGN_OFF,
  });

  notifyOwner(
    addedOffer
      ? `Offer added, needs approving: ${listing.businessName}`
      : `Offer dropped: ${listing.businessName}`,
    addedOffer
      ? `${listing.businessName} has added an offer and dropped back into ` +
        `the approval queue.\n\nOffer: ${offerOf(listing)}\n` +
        `Contact: ${listing.contactEmail}\n\nReview it here:\n${PORTAL()}/admin\n`
      : `${listing.businessName} has dropped their offer and moved to the ` +
        `listing price. Nothing to do.\n`,
  );
};

// A Featured booking, paid for.
export interface FeaturedReceipt {
  startsOn: string;
  endsOn: string;
  months: number;
  total: number;
  tax: number;
  currency: string;
  invoiceUrl: string | null;
}

// "14 January 2027" from "2027-01-14".
const bookingDay = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

// The last day shown is the day before the booking ends.
const dayBefore = (day: string): string => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

// Sent when a Featured booking is paid for, with the dates and the invoice -
// the only email a booking sends, so it carries both.
export const featuredBooked = (
  listing: ListingSummary,
  booking: FeaturedReceipt,
  key?: string,
): void => {
  const from = bookingDay(booking.startsOn);
  const to = bookingDay(dayBefore(booking.endsOn));
  const length = booking.months === 1 ? "one month" : `${booking.months} months`;

  notify({
    to: listing.contactEmail,
    subject: `You've booked the Featured spot from ${from}`,
    body:
      `Thanks - ${listing.businessName} has the Featured spot at the top of ` +
      `Local businesses in the Stockton Heath app for ${length}, from ` +
      `${from} to ${to}. It's also shown on the app's Home screen as the ` +
      `Local spotlight.\n\n` +
      `We've taken ${money(booking.total, booking.currency)}.\n\n` +
      receiptLines(booking.total, booking.tax, booking.currency, booking.invoiceUrl) +
      `The Featured card shows your photo, your name, your Featured tagline ` +
      `and your offer if you have one. You can change them any time here:\n` +
      `${PORTAL()}/listing` +
      SIGN_OFF,
    key: key ? `${key}/business` : undefined,
  });

  notifyOwner(
    `Featured spot booked: ${listing.businessName}, from ${from}`,
    `${listing.businessName} has booked the Featured spot for ${length}, ` +
      `from ${from} to ${to}, and paid ${money(booking.total, booking.currency)}.\n\n` +
      `Every booking is here:\n${PORTAL()}/admin/featured\n`,
    key ? `${key}/owner` : undefined,
  );
};

// ── NHS dentists ──────────────────────────────────────────────────────────────

// The owner's only warning that the NHS Dentists screen has stopped
// updating. nhs.uk is read daily and retried hourly, so these are sent on a
// change of state - stopped, partly broken, working again - never once per
// failed attempt.

const ukTime = (ms: number): string =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/London",
  }).format(new Date(ms));

const CHECK_SCRIPT = "  cd backend\n  npx tsx scripts/check-nhs-dentists.ts";

export const nhsDentistsStale = (
  lastRefreshed: number | null,
  lastError: string | null,
): void => {
  notifyOwner(
    "NHS dentists list has stopped updating",
    `The NHS Dentists screen has not been refreshed from nhs.uk for more than two days. ` +
      (lastRefreshed
        ? `It was last refreshed on ${ukTime(lastRefreshed)}, and the app is still showing that list with its date.\n\n`
        : `It has never been refreshed since the server started, so the screen has nothing to show.\n\n`) +
      `The last error was: ${lastError ?? "(none recorded)"}\n\n` +
      `This usually means nhs.uk has changed its find-a-dentist page, or has started ` +
      `turning the server away. To see what the parser makes of the page now:\n\n` +
      `${CHECK_SCRIPT}\n\n` +
      `The backend keeps retrying every hour, and you'll get another email when it recovers.\n`,
  );
};

export const nhsDentistsDegraded = (attempted: number, problems: string[]): void => {
  notifyOwner(
    "NHS dentists: some practice pages couldn't be read",
    `Today's read of nhs.uk finished, but ${problems.length} of the ${attempted} practice ` +
      `pages could not be used. For those practices the app is showing the status from ` +
      `the search results page instead - or yesterday's, if nothing there has changed - ` +
      `and may not have a "Last confirmed" date.\n\n` +
      `${problems.map((problem) => `- ${problem}`).join("\n")}\n\n` +
      `Pages that were "not recognised" mean nhs.uk has changed their wording. To see ` +
      `what the parser makes of every practice page (takes about four minutes):\n\n` +
      `${CHECK_SCRIPT} --pages\n\n` +
      `You'll get another email when every page reads normally again.\n`,
  );
};

export const nhsDentistsRecovered = (refreshed: number): void => {
  notifyOwner(
    "NHS dentists list is updating again",
    `The NHS Dentists screen was refreshed from nhs.uk normally on ${ukTime(refreshed)}, ` +
      `and its practice pages read normally. Nothing more to do.\n`,
  );
};
