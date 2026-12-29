import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createHash } from "crypto";
import type { Express, Request as ExpressRequest, Response as ExpressResponse } from "express";
import { z } from "zod";
import type { BusinessListing } from "./generated/prisma/client";

// ── The listings connector for Claude ─────────────────────────────────────────

// Lets the owner add and change listings by asking Claude, from any of its
// apps, instead of filling in the Admin form. Claude calls the tools below
// over MCP (Model Context Protocol) at POST /mcp, once the owner has added
// that address to his Claude account as a custom connector.
//
// Sign-in is Clerk's, the same account as the portal: Claude is sent to
// Clerk's sign-in and consent pages and comes back with an access token made
// for this address and no other. Every request is then checked again here,
// and only OWNER_EMAIL's account gets any further. A business that has a
// login can get a token, and is refused.
//
// It can look listings up, add one, change one and fetch a payment link.
// Deleting, approving, photos, "Not through Stripe" and anything at Stripe
// are left out on purpose, and nothing it saves emails anyone.
//
// Nothing here runs at boot beyond adding the routes. With no CLERK_SECRET_KEY
// or OWNER_EMAIL it refuses every request, and nothing else notices.

// Where the connector is, exactly as it is typed into Claude and registered
// at Clerk (Agents > MCP servers): a token is only good here if it was made
// for this address to the letter. Overridden only to run it somewhere else.
const mcpUrl = (): string => process.env.MCP_URL || "https://stocktonheath.duckdns.org/mcp";

// The production instance's publishable key: public, the same one the portal
// ships to every browser. It names the Clerk domain that signs the tokens.
const clerkPublishableKey = (): string =>
  process.env.CLERK_PUBLISHABLE_KEY || "pk_live_Y2xlcmsuc3RvY2t0b25oZWF0aGFwcC5jb20k";

// A publishable key is its Clerk domain in base64 with a "$" on the end.
const clerkIssuer = (): string => {
  const encoded = clerkPublishableKey().replace(/^pk_(live|test)_/, "");
  return `https://${Buffer.from(encoded, "base64").toString("utf8").replace(/\$$/, "")}`;
};

const METADATA_PATH = "/.well-known/oauth-protected-resource";
const metadataUrl = (): string => {
  const { origin, pathname } = new URL(mcpUrl());
  return `${origin}${METADATA_PATH}${pathname}`;
};

// A listing as it would be once saved, and the function that saves it.
export type ListingChange = {
  after: BusinessListing;
  save: () => Promise<BusinessListing>;
};

type Fields = Record<string, unknown>;

export type ListingsMcpDeps = {
  // The Clerk user a request's access token belongs to, or null if the token
  // is no good or was made for some other address.
  userOf: (
    request: Request,
    options: { audience: string; publishableKey: string },
  ) => Promise<string | null>;
  isOwnerUser: (clerkUserId: string) => Promise<boolean>;
  onError: (error: unknown, res: ExpressResponse) => unknown;
  categories: readonly [string, ...string[]];
  limits: Record<
    | "businessName"
    | "businessType"
    | "description"
    | "discountText"
    | "address"
    | "phone"
    | "website"
    | "bookingUrl"
    | "bookingLabel",
    number
  >;
  all: () => Promise<BusinessListing[]>;
  byId: (id: number) => Promise<BusinessListing | null>;
  // What Claude is shown of a listing.
  view: (listing: BusinessListing) => Fields & { standing: string };
  // The Admin form's own checks. No existing listing means a new one.
  check: (
    existing: BusinessListing | null,
    fields: Fields,
  ) => Promise<ListingChange | { error: string }>;
  payLink: (listing: BusinessListing) => Promise<string | null>;
};

const INSTRUCTIONS = `Listings on the Shop Local tab of the Stockton Heath village app. The person asking is the app's owner.

Saving a listing takes two steps. First call preview_listing, which checks the details and saves nothing. Show the owner every detail it returns, and what is changing if it is an edit, and wait for a clear yes. Only then call save_listing with the same details and the confirm code. If anything changes, preview again.

Before adding a business, use find_listings to check it isn't there already. Never make up or guess a detail: leave it out, or ask. An email address is required for a new listing (it is where VAT invoices go), so ask for it if it wasn't given.

Free shows only the name, type of business and phone number, or an email address in the phone number's place if the business has no number to give. Premium is a page with everything else, and an optional offer. A new Premium listing isn't in the app until the business pays through its payment link, which you give to the owner to send. You can't send it, and saving emails nobody.

You can't delete, hide or approve a listing, add photos, cancel a subscription, or mark a listing as paid outside Stripe. The owner does those at https://www.stocktonheathapp.com/business/admin/listings.`;

const text = (value: unknown) => ({
  content: [
    {
      type: "text" as const,
      text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
    },
  ],
});

// A refusal Claude can read and act on, rather than a protocol error.
const refusal = (message: string) => ({ ...text(message), isError: true });

// Ties a save to the preview it follows: the same listing, unchanged since,
// and the same details. It can't prove the owner said yes - Claude's own
// permission prompt and its instructions are for that - but nothing can be
// saved that wasn't first laid out in full.
const confirmCode = (existing: BusinessListing | null, fields: Fields): string => {
  const sorted = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash("sha256")
    .update(JSON.stringify([existing?.id ?? null, existing?.updatedAt ?? null, sorted]))
    .digest("hex")
    .slice(0, 12);
};

const buildServer = (deps: ListingsMcpDeps): McpServer => {
  const { categories, limits } = deps;
  const server = new McpServer(
    { name: "stockton-heath-listings", title: "Stockton Heath listings", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );

  // Described here, checked by the same code as the Admin form.
  const optional = (what: string, max: number) =>
    z.string().optional().describe(`${what} Up to ${max} characters.`);
  const details = {
    id: z.number().int().optional().describe("The listing to change. Leave out to add a new one."),
    businessName: optional("Required for a new listing.", limits.businessName),
    businessType: optional(
      'What the business is, in a few words, such as "Greek restaurant".',
      limits.businessType,
    ),
    category: z.enum(categories).optional().describe("Required for a new listing."),
    plan: z.enum(["free", "premium"]).optional().describe("A new listing is free if left out."),
    phone: optional(
      "Phone number. On Free, it can be an email address for residents to see instead, if the owner asks for that.",
      limits.phone,
    ),
    contactEmail: z
      .string()
      .optional()
      .describe("Required for a new listing, and each listing needs its own. Not shown in the app."),
    address: optional("Premium. Street address.", limits.address),
    website: optional("Premium.", limits.website),
    description: optional(
      "Premium. The write-up on the business's page. Opening times go here.",
      limits.description,
    ),
    discountText: optional(
      "Premium. An offer for residents. Empty for no offer.",
      limits.discountText,
    ),
    bookingUrl: optional("Premium. Where the booking button goes.", limits.bookingUrl),
    bookingLabel: optional(
      'Premium. What the booking button says. "Book online" if left out.',
      limits.bookingLabel,
    ),
  };

  const existingFor = async (id: number | undefined) =>
    id === undefined ? null : ((await deps.byId(id)) ?? undefined);
  const NOT_FOUND = "There's no listing with that id. Use find_listings to look it up.";

  server.registerTool(
    "find_listings",
    {
      title: "Find listings",
      description:
        "List the businesses in the app, or search them by name, type, category, phone or email. Gives each one's id, plan and whether it is in the app.",
      inputSchema: z.strictObject({
        search: z.string().optional().describe("Leave out for every listing."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ search }) => {
      const wanted = search?.trim().toLowerCase() ?? "";
      const listings = (await deps.all()).filter((listing) =>
        [
          listing.businessName,
          listing.businessType,
          listing.category,
          listing.phone,
          listing.contactEmail,
        ].some((value) => value.toLowerCase().includes(wanted)),
      );
      return text({
        count: listings.length,
        listings: listings.map((listing) => ({
          id: listing.id,
          businessName: listing.businessName,
          businessType: listing.businessType,
          category: listing.category,
          plan: listing.plan,
          standing: deps.view(listing).standing,
        })),
      });
    },
  );

  server.registerTool(
    "get_listing",
    {
      title: "Get a listing",
      description: "Everything saved on one listing.",
      inputSchema: z.strictObject({ id: z.number().int() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const listing = await deps.byId(id);
      return listing ? text(deps.view(listing)) : refusal(NOT_FOUND);
    },
  );

  server.registerTool(
    "preview_listing",
    {
      title: "Preview a listing",
      description:
        "Check a new listing, or a change to one, and see exactly how it would be saved. Saves nothing. For a change, give the id and only the details that change. Show the owner the result and wait for a yes before save_listing.",
      inputSchema: z.strictObject(details),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id, ...fields }) => {
      const existing = await existingFor(id);
      if (existing === undefined) return refusal(NOT_FOUND);

      const change = await deps.check(existing, fields);
      if ("error" in change) return refusal(change.error);

      const { id: _id, ...after } = deps.view(change.after);
      const confirm = confirmCode(existing, fields);
      if (!existing) return text({ saved: false, newListing: after, confirm });

      const before: Fields = deps.view(existing);
      const changes = Object.entries(after)
        .filter(([key, value]) => value !== before[key])
        .map(([key, value]) => ({ detail: key, from: before[key], to: value }));
      if (changes.length === 0) return refusal("Nothing would change: it already says that.");
      return text({ saved: false, id, businessName: existing.businessName, changes, confirm });
    },
  );

  server.registerTool(
    "save_listing",
    {
      title: "Save a listing",
      description:
        "Save what preview_listing showed, once the owner has seen it and said yes. Give the same details and the confirm code from the preview. A new Free listing goes into the app straight away. Emails nobody.",
      inputSchema: z.strictObject({
        ...details,
        confirm: z.string().describe("The code from preview_listing."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async ({ id, confirm, ...fields }) => {
      const existing = await existingFor(id);
      if (existing === undefined) return refusal(NOT_FOUND);
      if (confirm !== confirmCode(existing, fields)) {
        return refusal(
          "Not saved: these aren't the details that were previewed, or the listing has changed since. Preview it again and show the owner.",
        );
      }

      const change = await deps.check(existing, fields);
      if ("error" in change) return refusal(change.error);
      const listing = await change.save();
      // The database keeps no record of who changed a listing; this is it.
      console.log(`Listing ${listing.id} ${existing ? "changed" : "added"} through Claude`);
      return text({ saved: true, listing: deps.view(listing) });
    },
  );

  server.registerTool(
    "get_payment_link",
    {
      title: "Get a payment link",
      description:
        "The link a business pays for Premium through, for the owner to send. Always the same link for a listing. Paying makes a Free listing Premium.",
      inputSchema: z.strictObject({ id: z.number().int() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const listing = await deps.byId(id);
      if (!listing) return refusal(NOT_FOUND);
      if (listing.active) return refusal("This listing is already paid for.");
      if (listing.complimentary) {
        return refusal("There's nothing to pay: this listing is marked Not through Stripe.");
      }
      const paymentLink = await deps.payLink(listing);
      return paymentLink
        ? text({ businessName: listing.businessName, paymentLink })
        : refusal("Payment links aren't set up on the server.");
    },
  );

  return server;
};

export const mountListingsMcp = (app: Express, deps: ListingsMcpDeps): void => {
  // Where Claude reads who signs people in for this address. It is pointed
  // here by the 401 below, and also looks here on its own.
  app.get([METADATA_PATH, `${METADATA_PATH}/mcp`], (_req: ExpressRequest, res: ExpressResponse) => {
    res.json({
      resource: mcpUrl(),
      resource_name: "Stockton Heath listings",
      authorization_servers: [clerkIssuer()],
      scopes_supported: ["profile"],
      bearer_methods_supported: ["header"],
    });
  });

  // Made on the first request, like the Clerk and Stripe clients, so that a
  // fault in it can't stop the backend starting.
  let handler: ReturnType<typeof toNodeHandler> | null = null;

  app.all("/mcp", async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const authorization = req.get("authorization");
      const userId = authorization
        ? await deps.userOf(new Request(mcpUrl(), { headers: { authorization } }), {
            audience: mcpUrl(),
            publishableKey: clerkPublishableKey(),
          })
        : null;
      if (!userId) {
        const problem = authorization ? 'error="invalid_token", ' : "";
        res.set(
          "WWW-Authenticate",
          `Bearer ${problem}resource_metadata="${metadataUrl()}", scope="profile"`,
        );
        return res.status(401).json({ error: "Unauthorized" });
      }

      // 403, not 401: signing in again as the same person wouldn't help.
      if (!(await deps.isOwnerUser(userId))) {
        return res.status(403).json({ error: "Only the app's owner can use this connector" });
      }

      handler ??= toNodeHandler(
        createMcpHandler(() => buildServer(deps), {
          onerror: (error) => console.error("Listings connector:", error.message),
        }),
      );
      return await handler(req, res, req.body);
    } catch (error) {
      if (res.headersSent) return res.end();
      return deps.onError(error, res);
    }
  });
};
