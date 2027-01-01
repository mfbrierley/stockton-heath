import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClerkClient, verifyToken } from "@clerk/backend";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import cors from "cors";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { setDefaultResultOrder } from "dns";
import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import Stripe from "stripe";
import {
  freeListingAdded,
  freeMonthEndingUnapproved,
  invoicePaid,
  listingApproved,
  listingRemoved,
  listingUpdated,
  subscriptionReminder,
  userSignedUp,
  welcomeUser,
  subscriptionStarted,
} from "./email";
import { subscriptionPeriod } from "./subscription";
import { FREE_UNTIL, freeMonthTrialEnd, isLaunched, launchAt } from "./launch";
import { getCachedNhsDentists, startNhsDentists } from "./nhsDentists";
import { isGreenBinJob, isGreenBinSeason } from "./greenBinSeason";
import {
  emptyListingMonth,
  getUKDay,
  type ListingMonth,
  readAdvertMonths,
  readDiscountMonths,
  readListingMonths,
  readScreenMonths,
  readUsage,
  recordIncrements,
  tallyVisits,
} from "./appUsage";
import { aisStatus, ingestAisBatch, readPassages } from "./ais";
import { APP_VERSION_REFRESH_MS, getLatestAppVersion, syncAppVersion } from "./appVersion";
import { bridgeCheckFailed, bridgeCheckWorked, fetchBridgePosts } from "./bridgePosts";
import { FUEL_PRICES_REFRESH_MS, getCachedFuelPrices, syncFuelPrices } from "./fuel";
import { type ListingChange, mountListingsMcp } from "./mcp";
import { getCachedWeather, syncWeather, WEATHER_REFRESH_MS } from "./weather";
import { type BusinessListing, Prisma, PrismaClient } from "./generated/prisma/client";

setDefaultResultOrder("ipv4first");

type BridgeAlert = {
  tweetId: string;
  tweetText: string;
  postedAt: string;
  detectedAt: string;
};

const BRIDGE_ORDER = [
  { pattern: /Knutsford Road/i, name: "Knutsford Road" },
  { pattern: /London Road/i, name: "London Road" },
  { pattern: /Chester Road/i, name: "Chester Road" },
];

type ParsedBridgeAlert = {
  body: string;
  firstBridge: string | null;
  closureMinutes: number | null;
};

const parseBridgeAlert = (tweetText: string): ParsedBridgeAlert => {
  const timeMatch = tweetText.match(
    /in (?:about|approximately|around)?\s*(\d+)\s*minutes?/i,
  );
  const closureMinutes = timeMatch ? parseInt(timeMatch[1], 10) : null;
  const timePart = closureMinutes
    ? `in around ${closureMinutes} mins`
    : "shortly";

  const firstBridge = BRIDGE_ORDER.map((b) => ({
    name: b.name,
    index: tweetText.search(b.pattern),
  }))
    .filter((b) => b.index !== -1)
    .sort((a, b) => a.index - b.index)[0];

  const firstBridgeName = firstBridge?.name ?? null;
  const bridgePart = firstBridgeName ? ` - ${firstBridgeName} first` : "";

  return {
    body: `⚠️ 🚢 Swing Bridges closing ${timePart}${bridgePart}.`,
    firstBridge: firstBridgeName,
    closureMinutes,
  };
};

type ExpoPushMessage = {
  to: string;
  sound: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

type ExpoPushTicket = {
  status: string;
  message?: string;
  details?: { error?: string };
};

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_BATCH_SIZE = 100;

// Sends messages to Expo in batches of 100 (Expo's per-request limit) and
// returns the tokens Expo reports as DeviceNotRegistered so the caller can
// prune them from the database.
const sendExpoPush = async (
  messages: ExpoPushMessage[],
): Promise<{ invalidTokens: string[]; sent: number; failed: number }> => {
  const invalidTokens: string[] = [];
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < messages.length; i += EXPO_PUSH_BATCH_SIZE) {
    const batch = messages.slice(i, i + EXPO_PUSH_BATCH_SIZE);

    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
        },
        body: JSON.stringify(batch),
      });

      if (!response.ok) {
        console.error(
          `Expo push request failed: ${response.status} -`,
          await response.text().catch(() => "(unreadable)"),
        );
        failed += batch.length;
        continue;
      }

      const result = (await response.json()) as { data?: ExpoPushTicket[] };
      const tickets = result.data ?? [];

      tickets.forEach((ticket, index) => {
        if (ticket.status === "ok") {
          sent++;
          return;
        }
        failed++;
        if (ticket.details?.error === "DeviceNotRegistered") {
          invalidTokens.push(batch[index].to);
        }
      });
    } catch (error) {
      console.error("Expo push request error:", error);
      failed += batch.length;
    }
  }

  return { invalidTokens, sent, failed };
};

// Removes tokens Expo has flagged as unregistered (app uninstalled) so we stop
// wasting sends on them and avoid getting throttled.
const pruneInvalidTokens = async (
  kind: "bridge" | "bin",
  tokens: string[],
): Promise<void> => {
  if (tokens.length === 0) return;
  try {
    // Logs rows actually deleted, not tokens passed in: a broadcast prunes
    // both tables with one list, and most dead tokens are in only one of them.
    const { count } =
      kind === "bridge"
        ? await prisma.bridgeSubscription.deleteMany({
            where: { token: { in: tokens } },
          })
        : await prisma.binSubscription.deleteMany({
            where: { token: { in: tokens } },
          });
    console.log(`Pruned ${count} unregistered ${kind} token(s).`);
  } catch (error) {
    console.error(`Failed to prune ${kind} tokens:`, error);
  }
};

// One alert aimed at one device. Shared so a test send to a single token is
// byte-for-byte what a real closure would deliver.
const bridgeMessage = (alert: BridgeAlert, token: string): ExpoPushMessage => {
  const parsed = parseBridgeAlert(alert.tweetText);
  return {
    to: token,
    sound: "default",
    title: "Stockton Heath Bridge Alert",
    body: parsed.body,
    data: {
      tweetId: alert.tweetId,
      firstBridge: parsed.firstBridge,
      closureMinutes: parsed.closureMinutes,
      sentAt: Date.now(),
    },
  };
};

const sendPushNotifications = async (alert: BridgeAlert): Promise<void> => {
  const tokens = await prisma.bridgeSubscription.findMany();
  if (tokens.length === 0) {
    console.log(
      "No bridge subscriptions registered - skipping notification send.",
    );
    return;
  }

  const messages = tokens.map((t) => bridgeMessage(alert, t.token));

  const { invalidTokens, sent } = await sendExpoPush(messages);
  await pruneInvalidTokens("bridge", invalidTokens);

  console.log(
    `Bridge push notifications: ${sent}/${tokens.length} delivered successfully.`,
  );
};

const app = express();
const port = 3001;

// Stripe signs the exact bytes it sends, so its webhook needs the raw body.
// Registered above the global JSON parser: body-parser marks the request as
// already read, so express.json() then leaves this one path alone.
app.use("/stripe/webhook", express.raw({ type: "application/json" }));

// AIS-catcher posts its batches of ship positions as JSON without promising a
// JSON content type, and a batch after a busy spell can pass the default
// 100 kB, so this one path gets its own parser. See src/ais.ts.
app.use("/ais-feed", express.json({ type: () => true, limit: "2mb" }));

app.use(express.json());

const adapter = new PrismaLibSql({
  url: process.env.DATABASE_URL ?? "file:./dev.db",
  authToken: process.env.TURSO_AUTH_TOKEN,
});
const prisma = new PrismaClient({ adapter });

// ── Admin auth ─────────────────────────────────────────────────────────────────

// Guards the endpoints that cost money (X API reads) or reach every user's
// device (push). Fails closed: with no ADMIN_TOKEN set these routes refuse
// rather than fall open.
const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) {
    console.error("ADMIN_TOKEN is not set - refusing admin request");
    return res.status(503).json({ error: "Admin access is not configured" });
  }

  // Hash both sides so timingSafeEqual always gets equal-length buffers, and
  // so the comparison can't leak the expected token's length.
  const provided = req.get("x-admin-token") ?? "";
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();

  if (!timingSafeEqual(providedHash, expectedHash)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  return next();
};

const BRIDGE_ALERT_MAX_PUSH_AGE_MS = 30 * 60 * 1000;

// The newest post already read, closure or not. Only in memory: after a
// restart the last stored alert is the starting point again.
let newestBridgePostId: string | null = null;

// Round the clock, and overnight alerts sound the same as daytime ones (Matt,
// 23 December 2026). Until then it only checked from 6am to 10pm.
const syncLatestBridgeAlert = async (): Promise<BridgeAlert | null> => {
  try {
    console.log(
      `[${new Date().toISOString()}] Checking for new bridge alerts...`,
    );

    const lastStored = await prisma.bridgeAlert.findFirst({
      orderBy: { id: "desc" },
    });
    const sinceId = newestBridgePostId ?? lastStored?.tweetId ?? null;

    const { posts, newestId } = await fetchBridgePosts(sinceId);

    console.log(
      `Found ${posts.length} new bridge post(s) since ${sinceId ?? "the start"}. Time: ${new Date().toISOString()}`,
    );

    let latest: BridgeAlert | null = null;

    for (const post of posts) {
      const alert = { ...post, detectedAt: new Date().toISOString() };
      latest = alert;
      const existingAlert = await prisma.bridgeAlert.findUnique({
        where: { tweetId: alert.tweetId },
      });
      if (!existingAlert) {
        await prisma.bridgeAlert.create({ data: alert });
        console.log("New bridge alert saved:", alert.tweetText);
        // A post says the bridges close in ~25 minutes, so one found late
        // (the backend was down, or a search fix catches up on missed posts)
        // is kept for the history but not pushed as if it were happening now.
        const ageMs = Date.now() - new Date(alert.postedAt).getTime();
        if (ageMs <= BRIDGE_ALERT_MAX_PUSH_AGE_MS) {
          await sendPushNotifications(alert);
        } else {
          console.log(
            `Bridge alert ${alert.tweetId} is ${Math.round(ageMs / 60000)} min old - saved without pushing.`,
          );
        }
      }
    }

    newestBridgePostId = newestId ?? newestBridgePostId;
    bridgeCheckWorked();
    return latest;
  } catch (error) {
    console.error("Bridge check failed:", error);
    bridgeCheckFailed(error);
    return null;
  }
};

app.get("/", (req: Request, res: Response) => {
  res.send("Backend is running");
});

app.get("/health", (req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get("/test-key", requireAdmin, (req: Request, res: Response) => {
  res.json({
    hasKey: Boolean(process.env.X_BEARER_TOKEN),
  });
});

app.post(
  "/bridge-alerts/test-notification",
  requireAdmin,
  async (req: Request, res: Response) => {
    // A target token is required. This route used to fan out to every bridge
    // subscriber, which meant one call put a fake closure alert on every
    // user's phone - a mistake with no undo. Testing only ever needs one
    // device, and a real closure already reaches everyone on its own.
    // `?? {}` because express 5 leaves req.body undefined on a bodyless POST,
    // and destructuring that throws a 500 over what is really a 400.
    const { token } = (req.body ?? {}) as { token?: unknown };
    if (!token || typeof token !== "string") {
      return res.status(400).json({
        error:
          "A target token is required. Pass {\"token\": \"ExponentPushToken[...]\"} - this route sends to that one device only.",
      });
    }

    const fakeAlert: BridgeAlert = {
      tweetId: `test-${Date.now()}`,
      tweetText:
        "⚠️[TEST]⚠️ Swingbridge Alert: Chester Road, London Road & Knutsford Road swing bridges will be closing at 14:00 today for approximately 20 minutes. ",
      postedAt: new Date().toISOString(),
      detectedAt: new Date().toISOString(),
    };
    try {
      // Deliberately not pruning on DeviceNotRegistered: a test must not
      // delete a real subscription as a side effect.
      const { sent, failed } = await sendExpoPush([
        bridgeMessage(fakeAlert, token),
      ]);
      return res.json({ ok: sent === 1, sent, failed, alert: fakeAlert });
    } catch (error) {
      console.error("Test notification error:", error);
      return res
        .status(500)
        .json({ error: "Failed to send test notification" });
    }
  },
);

// Every device that has opted in to anything, each once. That is as close to
// "every user" as the backend can get: the app only asks for a push token when
// someone turns on bridge alerts or bin reminders.
const broadcastTokens = async (): Promise<string[]> => {
  const [bridge, bin] = await Promise.all([
    prisma.bridgeSubscription.findMany({ select: { token: true } }),
    prisma.binSubscription.findMany({ select: { token: true } }),
  ]);
  return [...new Set([...bridge, ...bin].map((s) => s.token))];
};

// An in-app path a broadcast can open when tapped, e.g. "/nhs-dentists". App
// routes only - no scheme, host or query - so a broadcast can never send
// anyone out of the app. The app checks the same pattern before following it.
const BROADCAST_LINK = /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/;

// An ad hoc message to every subscribed device. It lands on every phone and
// cannot be taken back, so a call never sends by default:
//   - no `confirm`: reports how many devices would receive it, sends nothing
//   - `confirm` equal to that count: sends to all of them
//   - `confirm` that no longer matches (someone subscribed in between): 409
//   - `token`: sends the same message to that one device only, to check it on
//     a real phone first
// No `tweetId` in the payload, so tapping it never touches the bridge closure
// banner. With a `link`, tapping it opens that screen on app versions that
// understand it (1.0.6 with the September 2026 update); older ones just open
// the app.
app.post(
  "/notifications/broadcast",
  requireAdmin,
  async (req: Request, res: Response) => {
    // `?? {}` for the same reason as the test route: express 5 leaves req.body
    // undefined on a bodyless POST.
    const {
      title = "Stockton Heath",
      body,
      confirm,
      token,
      link,
    } = (req.body ?? {}) as {
      title?: unknown;
      body?: unknown;
      confirm?: unknown;
      token?: unknown;
      link?: unknown;
    };

    if (typeof title !== "string" || !title.trim()) {
      return res
        .status(400)
        .json({ error: "`title` must be a non-empty string if given" });
    }
    if (typeof body !== "string" || !body.trim()) {
      return res
        .status(400)
        .json({ error: "`body` is required and must be a non-empty string" });
    }
    if (confirm !== undefined && !Number.isInteger(confirm)) {
      return res.status(400).json({
        error: "`confirm` must be the recipient count from a call without it",
      });
    }
    if (token !== undefined && (typeof token !== "string" || !token)) {
      return res
        .status(400)
        .json({ error: "`token` must be an Expo push token if given" });
    }

    if (
      link !== undefined &&
      (typeof link !== "string" || !BROADCAST_LINK.test(link))
    ) {
      return res.status(400).json({
        error:
          '`link` must be a screen in the app, such as "/nhs-dentists" - no web addresses',
      });
    }

    // Built once, so the one-device test is exactly what everyone gets.
    const message = {
      sound: "default",
      title: title.trim(),
      body: body.trim(),
      ...(typeof link === "string" ? { data: { link } } : {}),
    };

    try {
      if (typeof token === "string") {
        // Deliberately not pruning on DeviceNotRegistered: a test must not
        // delete a real subscription as a side effect.
        const { sent, failed } = await sendExpoPush([{ to: token, ...message }]);
        return res.json({ ok: sent === 1, sent, failed, message });
      }

      const tokens = await broadcastTokens();

      if (confirm === undefined) {
        return res.json({
          dryRun: true,
          recipients: tokens.length,
          message,
          next: `Nothing sent. To send, repeat this call with "confirm": ${tokens.length}`,
        });
      }

      if (confirm !== tokens.length) {
        return res.status(409).json({
          error: `Nothing sent: confirm was ${confirm} but there are now ${tokens.length} recipients. Check the count and repeat with "confirm": ${tokens.length}`,
          recipients: tokens.length,
        });
      }

      const { invalidTokens, sent, failed } = await sendExpoPush(
        tokens.map((to) => ({ to, ...message })),
      );
      // A dead device can be subscribed to either, or both.
      await pruneInvalidTokens("bridge", invalidTokens);
      await pruneInvalidTokens("bin", invalidTokens);

      console.log(
        `Broadcast "${message.title}": ${sent}/${tokens.length} delivered successfully.`,
      );
      return res.json({
        recipients: tokens.length,
        sent,
        failed,
        pruned: invalidTokens.length,
        message,
      });
    } catch (error) {
      console.error("Broadcast error:", error);
      return res.status(500).json({ error: "Failed to send broadcast" });
    }
  },
);

app.get(
  "/bridge-alerts/check",
  requireAdmin,
  async (req: Request, res: Response) => {
    try {
      const latestAlert = await syncLatestBridgeAlert();

      return res.json({
        fetchedAt: new Date().toISOString(),
        latestAlert,
      });
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error: "Something went wrong" });
    }
  },
);

app.get("/bridge-alerts", async (req: Request, res: Response) => {
  try {
    const alerts = await prisma.bridgeAlert.findMany({
      orderBy: {
        id: "desc",
      },
    });

    return res.json(alerts);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Something went wrong" });
  }
});

app.get("/bridge-alerts/latest", async (req: Request, res: Response) => {
  try {
    const latestAlert = await prisma.bridgeAlert.findFirst({
      orderBy: {
        id: "desc",
      },
    });

    return res.json({
      latestAlert,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Something went wrong" });
  }
});

app.post("/bridge-subscriptions", async (req: Request, res: Response) => {
  try {
    const { token } = req.body as { token: string };
    if (!token || typeof token !== "string") {
      return res.status(400).json({ error: "Invalid token" });
    }
    await prisma.bridgeSubscription.upsert({
      where: { token },
      update: {},
      create: { token },
    });
    return res.json({ ok: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Something went wrong" });
  }
});

app.delete("/bridge-subscriptions", async (req: Request, res: Response) => {
  try {
    const { token } = req.body as { token: string };
    if (!token || typeof token !== "string") {
      return res.status(400).json({ error: "Invalid token" });
    }
    await prisma.bridgeSubscription.deleteMany({ where: { token } });
    return res.json({ ok: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Something went wrong" });
  }
});

app.post("/bin-subscriptions", async (req: Request, res: Response) => {
  try {
    const { token, uprn } = req.body as { token: string; uprn: string };
    if (
      !token ||
      typeof token !== "string" ||
      !uprn ||
      typeof uprn !== "string"
    ) {
      return res.status(400).json({ error: "Invalid token or uprn" });
    }
    await prisma.binSubscription.upsert({
      where: { token },
      update: { uprn },
      create: { token, uprn },
    });
    return res.json({ ok: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Something went wrong" });
  }
});

app.delete("/bin-subscriptions", async (req: Request, res: Response) => {
  try {
    const { token } = req.body as { token: string };
    if (!token || typeof token !== "string") {
      return res.status(400).json({ error: "Invalid token" });
    }
    await prisma.binSubscription.deleteMany({ where: { token } });
    return res.json({ ok: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Something went wrong" });
  }
});

// ── Ships on the canal (our own AIS receiver) ────────────────────────────────

// Batches of ship positions from the receiver, every few seconds. Refused
// unless AIS_FEED_TOKEN is set and sent as a Bearer token (AIS-catcher sends
// it for a URL of the form https://<token>@host/ais-feed). Recording only:
// nothing here reaches the app yet. See src/ais.ts.
app.post("/ais-feed", (req: Request, res: Response) => {
  const expected = process.env.AIS_FEED_TOKEN;
  if (!expected) {
    return res.status(503).json({ error: "The AIS feed is not configured" });
  }

  const header = req.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(providedHash, expectedHash)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (!ingestAisBatch(prisma, req.body)) {
    return res.status(400).json({ error: "Expected an AIS-catcher batch with msgs" });
  }
  return res.status(204).end();
});

// What the receiver hears right now, to check it is working: open it in a
// browser. Ships' positions are broadcast in the open, so it is public.
app.get("/ais/status", (req: Request, res: Response) => {
  return res.json(aisStatus());
});

// The logged bridge passages for the last `days` days (default 30), newest
// first, to compare with the @trafficwarr alerts.
app.get("/ais/passages", async (req: Request, res: Response) => {
  const requested = Number.parseInt(String(req.query.days ?? ""), 10);
  const days = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 400) : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  try {
    return res.json({ passages: await readPassages(prisma, since) });
  } catch (error) {
    console.warn(
      "AIS passages not read:",
      error instanceof Error ? error.message : error,
    );
    return res.status(503).json({ error: "Passages are not available" });
  }
});

// The newest version in the stores, so the app can ask people on an older
// one to update. Nulls until the App Store has been read. See appVersion.ts.
app.get("/app-version", (req: Request, res: Response) => {
  return res.json(getLatestAppVersion());
});

// ?v=2 is the app from November 2026; without it, the three village
// stations the app before that shows. See fuel.ts.
app.get("/fuel-prices", (req: Request, res: Response) => {
  const fuelPrices = getCachedFuelPrices(req.query.v === "2");
  if (!fuelPrices) {
    return res.status(503).json({ error: "Fuel prices not yet available" });
  }
  return res.json(fuelPrices);
});

// 503 until the first read of OpenWeather after a restart, and again once
// every read for an hour has failed.
app.get("/weather", (req: Request, res: Response) => {
  const weather = getCachedWeather();
  if (!weather) {
    return res.status(503).json({ error: "Weather not yet available" });
  }
  return res.json(weather);
});

app.get("/nhs-dentists", (req: Request, res: Response) => {
  const dentists = getCachedNhsDentists();
  if (!dentists) {
    return res.status(503).json({ error: "NHS dentists not yet available" });
  }
  return res.json(dentists);
});

// ── Local Offers ──────────────────────────────────────────────────────────────

// Local businesses pay a monthly subscription to advertise a genuine discount
// to residents. A listing only reaches the app when it is both `approved` (a
// manual editorial check that the discount is real) and `active` (Stripe says
// the subscription is paid). The two are deliberately independent: a business
// can be paying but unreviewed, or reviewed but no longer paying.

// Config is read lazily rather than validated at boot. `deploy:backend` stops
// and removes the running container before starting the new one, so throwing
// on a missing variable would take the whole backend down - weather, fuel,
// bridge alerts and bin reminders included - instead of disabling only the
// feature whose config is absent. Missing config surfaces as a 503 here, the
// same way requireAdmin behaves without ADMIN_TOKEN.
class MissingConfigError extends Error {
  constructor(name: string) {
    super(`${name} is not configured`);
    this.name = "MissingConfigError";
  }
}

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new MissingConfigError(name);
  return value;
};

const handleListingError = (error: unknown, res: Response): Response => {
  if (error instanceof MissingConfigError) {
    console.error(error.message);
    return res.status(503).json({ error: "This feature is not configured" });
  }
  console.error(error);
  return res.status(500).json({ error: "Something went wrong" });
};

let stripeClient: Stripe | null = null;
const getStripe = (): Stripe => {
  if (!stripeClient) stripeClient = new Stripe(requireEnv("STRIPE_SECRET_KEY"));
  return stripeClient;
};

let clerkClient: ReturnType<typeof createClerkClient> | null = null;
const getClerk = (): ReturnType<typeof createClerkClient> => {
  if (!clerkClient) {
    clerkClient = createClerkClient({ secretKey: requireEnv("CLERK_SECRET_KEY") });
  }
  return clerkClient;
};

let r2Client: S3Client | null = null;
const getR2 = (): S3Client => {
  if (!r2Client) {
    r2Client = new S3Client({
      region: "auto",
      endpoint: `https://${requireEnv("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
        secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
      },
    });
  }
  return r2Client;
};

// Selected explicitly so a column added to BusinessListing later cannot leak
// into the app response, which anyone with the app can read.
//
// The shape app versions from before Local businesses read, from
// GET /business-listings. Frozen: those copies of the app are still out there.
const PUBLIC_LISTING_FIELDS = {
  id: true,
  businessName: true,
  category: true,
  discountText: true,
  description: true,
  imageUrl: true,
} as const;

// What GET /local-businesses serves: the same rule, for the current app.
// Cut down again for a free listing - see localBusinessView.
const LOCAL_BUSINESS_FIELDS = {
  ...PUBLIC_LISTING_FIELDS,
  plan: true,
  businessType: true,
  address: true,
  phone: true,
  website: true,
  bookingUrl: true,
  bookingLabel: true,
  photos: true,
  active: true,
  complimentary: true,
  // Read to leave out Premium that has never been paid for
  // (awaitingFirstPayment); never sent - localBusinessView picks its fields.
  stripeSubscriptionId: true,
} as const;

const LISTING_FIELD_LIMITS = {
  businessName: 80,
  discountText: 120,
  description: 600,
  businessType: 40,
  address: 100,
  // Room for an email address in its place - see cleanPhone.
  phone: 60,
  website: 200,
  bookingUrl: 300,
  bookingLabel: 30,
} as const;

// The optional free-text fields a business can fill in or leave blank.
const OPTIONAL_TEXT_FIELDS = ["description", "businessType", "address"] as const;

// Photos on the business's own page after the card's photo (imageUrl), so
// six in all. Enough to show a place, few enough to scroll past.
const MAX_EXTRA_PHOTOS = 5;

// What residents see of a listing. Changing any of it sends the listing back
// to be read before it goes in the app again - see PATCH /business-listings/me.
const REVIEWED_FIELDS = [
  "businessName",
  "discountText",
  "description",
  "imageUrl",
  "photos",
  "businessType",
  "address",
  "phone",
  "website",
  "bookingUrl",
  "bookingLabel",
] as const;

// The two tiers. "free" is the business's name, what it does and its phone
// number, in the directory at the bottom of the page, A to Z. "premium" is a
// card with photos, words and Call, Website and Directions buttons, and a
// page of its own, with a booking button when the business has a booking
// link. A premium listing can carry an offer for residents if it likes; it
// costs nothing extra, puts it among the first on the page, and residents
// can also find offers with the Offers filter in the app. A free listing has
// no offer.
//
// Until December 2026 there was a third tier, "offer". Nothing was ever
// saved with it, but anything that is reads as premium.
const LISTING_PLANS = ["free", "premium"] as const;
type ListingPlan = (typeof LISTING_PLANS)[number];

const cleanPlan = (value: unknown): ListingPlan | null =>
  typeof value === "string" && (LISTING_PLANS as readonly string[]).includes(value)
    ? (value as ListingPlan)
    : null;

// The monthly price for Premium. Read when a checkout is made, never at
// boot: until it exists, subscribing answers 503 and nothing else notices.
// The £10 price the first businesses signed up on (STRIPE_PRICE_ID) is never
// offered again - they keep it, nobody new gets it.
const subscriptionPrice = (): string => requireEnv("STRIPE_PRICE_MONTHLY");

// Premium is shown while it is paid for, or while the owner has ticked "Not
// through Stripe" (complimentary) because it is paid some other way, or not
// at all. A listing that stops paying is not taken out of the app: it shows
// as a free listing, which is the business still being in the directory.
const isPaidFor = (listing: { active: boolean; complimentary: boolean }): boolean =>
  listing.active || listing.complimentary;

// A Premium listing that has never been paid for is not in the app at all
// (Matt, 19 December 2026). The owner sets these up and texts a payment link,
// and a business he has sold Premium to shouldn't appear as a free listing
// while it decides - it goes in, as Premium, when it pays. One that has paid
// and stopped is different: it has a subscription id, and carries on as a
// free listing, as the business page promises. Not through Stripe counts as
// paid.
const awaitingFirstPayment = (listing: {
  plan: string;
  active: boolean;
  complimentary: boolean;
  stripeSubscriptionId: string | null;
}): boolean =>
  listing.plan !== "free" && !isPaidFor(listing) && listing.stripeSubscriptionId === null;

// The tier residents actually see, for a listing that is in the app.
const shownTier = (listing: {
  plan: string;
  active: boolean;
  complimentary: boolean;
}): ListingPlan => (listing.plan === "free" || !isPaidFor(listing) ? "free" : "premium");

// Whether a listing's offer is shown: Premium, paid for, with an offer
// written.
const hasOffer = (listing: {
  plan: string;
  discountText: string;
  active: boolean;
  complimentary: boolean;
}): boolean => shownTier(listing) === "premium" && listing.discountText.trim() !== "";

// What the booking button says: the business's own words, or "Book online"
// when it gave a link and no words. No link, no button.
const bookingLabelOf = (listing: { bookingUrl: string; bookingLabel: string }): string =>
  listing.bookingUrl ? listing.bookingLabel.trim() || "Book online" : "";

// The listing's extra photos as a list. The column is JSON; anything that
// isn't a list of strings reads as none rather than failing the page.
const photosOf = (listing: { photos: string }): string[] => {
  try {
    const parsed: unknown = JSON.parse(listing.photos);
    return Array.isArray(parsed)
      ? parsed.filter((url): url is string => typeof url === "string")
      : [];
  } catch {
    return [];
  }
};

// The secret in a listing's payment link. Long enough that nobody guesses
// one; the link only ever lets someone pay for the listing it names.
const newPayToken = (): string => randomBytes(18).toString("base64url");

// What a business files its discount under, and what a resident filters the
// app by. Eight of them, because a list long enough to be precise is too long
// to scan on a phone - and "Other" exists so that nobody is forced to file
// themselves somewhere untrue.
//
// The order is the order they appear in the portal's dropdown. Stored as the
// label rather than a code: SQLite has no enum type, and a readable value in
// the database is worth more than a lookup table nobody has to hand.
//
// Mirrored in the portal (src/business/listingFields.ts). The app does not
// carry a copy - it builds its filters from whatever categories the listings
// actually use, so it cannot drift from this list.
const LISTING_CATEGORIES = [
  "Food & Drink",
  "Hair & Beauty",
  "Health & Wellbeing",
  "Home & Garden",
  "Shopping & Gifts",
  "Professional Services",
  "Motoring",
  "Other",
] as const;

// Managed Payments is Stripe's merchant-of-record product, enabled by default
// on the account. It adds 3.5% per transaction and requires a product tax
// code, neither of which suits selling advertising to businesses a few miles
// away - so checkout opts out explicitly rather than relying on an
// account-level default that Stripe controls. Not typed by stripe@22 yet.
type CheckoutSessionParams = Stripe.Checkout.SessionCreateParams & {
  managed_payments?: { enabled: boolean };
};

// The VAT rate to add on top of the advertised price, as a Stripe Tax Rate id.
//
// Optional, and read rather than required, because charging VAT is not ours
// to decide: until the business is VAT registered there is no number to put
// on an invoice and no lawful way to add it. Unset means the price is the
// whole of what is charged, exactly as it was before any of this existed.
//
// The portal has the matching switch (VITE_PRICE_EXCLUDES_VAT) for what it
// says the price is. The two are set together - see PROJECT_CONTEXT.md.
const vatRateIds = (): string[] | null => {
  const id = process.env.STRIPE_TAX_RATE_ID;
  return id ? [id] : null;
};

// Stripe statuses that mean the listing has been paid for.
const PAID_SUBSCRIPTION_STATUSES = new Set<string>(["active", "trialing"]);


const ALLOWED_IMAGE_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

const cleanListingField = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
};

// A category has to be one of the eight, not merely a string of a sensible
// length, so neither of the helpers around it fits: this is membership, not a
// ceiling. Anything unrecognised is refused rather than quietly filed under
// "Other", so a portal and a backend that disagree about the list say so
// instead of silently mis-filing somebody's discount.
const cleanCategory = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return (LISTING_CATEGORIES as readonly string[]).includes(trimmed) ? trimmed : null;
};

// The description is where a business puts any terms, so plenty of them have
// nothing to say. Blank has to be told apart from unusable, which the
// required fields never needed to do: "" is an answer, null is a rejection.
const cleanOptionalField = (value: unknown, max: number): string | null => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length > max) return null;
  return trimmed;
};

// A website as a business types it - "olivetreebrasserie.co.uk" as often as
// a full address - stored as a link the app can open. The booking link is
// checked the same way, with room for a longer address. Only http and https,
// and only something with a dot in its host, so the field can't carry a
// tel:, a javascript: or a stray word.
const cleanWebsite = (
  value: unknown,
  max: number = LISTING_FIELD_LIMITS.website,
): string | null => {
  const raw = cleanOptionalField(value, max);
  if (raw === null) return null;
  if (raw === "") return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
};

// Digits and the usual separators only, so the app's "Call" button dials
// what was written and nothing else. Or an email address, for a free listing
// whose business has no number to give: the app shows either as plain text.
// Premium has the Call button, so an email address is never sent with it
// (localBusinessView). This is the address residents see; contactEmail,
// where the invoices go, is never shown.
const cleanPhone = (value: unknown): string | null => {
  const raw = cleanOptionalField(value, LISTING_FIELD_LIMITS.phone);
  if (raw === null) return null;
  if (raw === "") return "";
  if (isEmailAddress(raw)) return raw;
  return /^[0-9+()\-\s]{6,}$/.test(raw) ? raw.replace(/\s+/g, " ") : null;
};

const isEmailAddress = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const EMAIL_ON_PREMIUM =
  "Premium has a Call button, so it needs a phone number there, not an email address";

const normaliseBaseUrl = (value: string): string => value.replace(/\/+$/, "");

// A photo URL as the portal sends it back after uploading: only one this
// backend handed out (under R2_PUBLIC_URL), so the field can't be pointed at
// an arbitrary host. null for anything else.
const cleanPhotoUrl = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const url = value.trim();
  const publicBase = process.env.R2_PUBLIC_URL;
  if (!publicBase || !url.startsWith(`${normaliseBaseUrl(publicBase)}/`)) return null;
  return url;
};

// The extra photos as the column stores them, or null if any is unusable.
const cleanPhotos = (value: unknown): string | null => {
  if (!Array.isArray(value) || value.length > MAX_EXTRA_PHOTOS) return null;
  const urls: string[] = [];
  for (const item of value) {
    const url = cleanPhotoUrl(item);
    if (url === null) return null;
    urls.push(url);
  }
  return JSON.stringify(urls);
};

// An email address as the owner types it for a business he has set up. Only
// a sanity check: the address is where receipts go and how the business can
// later sign in to the portal and find its listing waiting.
const cleanEmail = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 200 && isEmailAddress(email) ? email : null;
};

// The portal is a browser app on its own origin, so it needs CORS. Scoped to
// PORTAL_BASE_URL alone; the mobile app sends no Origin header and is
// unaffected, as are all the existing routes.
const portalCors = cors({
  origin: (origin, callback) => {
    const allowed = process.env.PORTAL_BASE_URL;
    if (!origin || !allowed) return callback(null, false);

    // PORTAL_BASE_URL can carry a path, because the portal may be mounted
    // under one and Stripe's redirects need it. A browser's Origin header
    // never has a path, so compare against the origin alone - otherwise a
    // PORTAL_BASE_URL like https://example.com/business can never match the
    // https://example.com the browser actually sends.
    let allowedOrigin: string;
    try {
      allowedOrigin = new URL(allowed).origin;
    } catch {
      console.error("PORTAL_BASE_URL is not a valid URL:", allowed);
      return callback(null, false);
    }

    return callback(null, origin === allowedOrigin);
  },
});

app.use("/business-listings", portalCors);
// The admin pages are part of the same browser app, so they need the same
// origin allowance. Without this the browser blocks the response before the
// portal ever sees it, whatever the route itself decides.
app.use("/admin", portalCors);

// ── Business authentication (Clerk) ───────────────────────────────────────────

// Clerk owns sign-up, passwords and password resets, so no credential ever
// reaches this backend. The portal sends the Clerk session token as a bearer
// token and this verifies it.
//
// A business signs up before it has a listing, so an authenticated caller with
// no listing is an expected state, not an error - creating one is the next
// thing they do. Routes that need an existing listing check for themselves.
type BusinessRequest = Request & {
  clerkUserId?: string;
  listing?: Awaited<ReturnType<typeof prisma.businessListing.findUnique>>;
};

const NO_LISTING_ERROR = "You do not have a listing yet";

// Clerk owns sign-up and never tells this backend about it, so the first
// authenticated request an account makes stands in for the event, and the
// WelcomedUser row is the only thing that can tell that request from every
// one after it.
//
// The insert is the lock: whoever creates the row sends the emails, so two
// requests arriving together cannot both send. The Clerk lookup happens
// before it, so a Clerk failure leaves no row and the next request tries
// again rather than marking them welcomed having sent nothing.
//
// Never awaited by the caller and never throws. A welcome that fails must
// not fail the request it was riding on.
const welcomeIfNew = async (clerkUserId: string): Promise<void> => {
  try {
    const known = await prisma.welcomedUser.findUnique({ where: { clerkUserId } });
    if (known) return;

    const user = await getClerk().users.getUser(clerkUserId);
    const email = user.primaryEmailAddress?.emailAddress;
    if (!email) return;

    try {
      await prisma.welcomedUser.create({
        data: { clerkUserId, welcomedAt: new Date().toISOString() },
      });
    } catch {
      // Lost the race on the primary key. The request that won is sending.
      return;
    }

    // The owner signing in is not a new business. The row is still written,
    // so this stops looking them up on every request they ever make.
    if (isOwnerEmail(email)) return;

    const name =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || null;

    welcomeUser(email, name);
    userSignedUp(email, name);
  } catch (error) {
    console.error(
      "Welcome email skipped:",
      error instanceof Error ? error.message : error,
    );
  }
};

// See requireBusinessAuth. Never throws: a failed claim is the same as there
// being nothing to claim, and the business can still sign in.
const claimListing = async (clerkUserId: string) => {
  try {
    const user = await getClerk().users.getUser(clerkUserId);
    const email = user.primaryEmailAddress?.emailAddress?.trim().toLowerCase();
    if (!email) return null;
    const claimed = await prisma.businessListing.updateMany({
      where: { contactEmail: email, clerkUserId: null },
      data: { clerkUserId, updatedAt: new Date().toISOString() },
    });
    if (claimed.count === 0) return null;
    console.log(`Listing for ${email} claimed by a new sign-in`);
    return prisma.businessListing.findUnique({ where: { clerkUserId } });
  } catch (error) {
    console.error(
      "Listing claim skipped:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
};

const requireBusinessAuth = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const header = req.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return res.status(401).json({ error: "Unauthorized" });

    const secretKey = requireEnv("CLERK_SECRET_KEY");
    let clerkUserId: string;
    try {
      const payload = await verifyToken(token, { secretKey });
      clerkUserId = payload.sub;
    } catch (error) {
      // Logged because an unexplained 401 here is indistinguishable from a
      // wrong key, a key from a different Clerk instance, or an expired
      // token - and the difference is the whole diagnosis.
      console.error(
        "Clerk token verification failed:",
        error instanceof Error ? error.message : error,
      );
      return res.status(401).json({ error: "Unauthorized" });
    }

    const request = req as BusinessRequest;
    request.clerkUserId = clerkUserId;
    request.listing = await prisma.businessListing.findUnique({
      where: { clerkUserId },
    });

    // A business the owner set up by email has a listing under its address
    // but no account. The first time someone signs in with that address -
    // which Clerk has confirmed is theirs - the listing becomes theirs, so
    // they can change it and manage their billing like anyone else.
    if (!request.listing) request.listing = await claimListing(clerkUserId);

    // Anyone with a listing was welcomed long ago, so they skip this
    // entirely: the extra lookup is paid only by accounts that have not
    // written a discount, which is new signups and very little else.
    if (!request.listing) void welcomeIfNew(clerkUserId);

    return next();
  } catch (error) {
    return handleListingError(error, res);
  }
};

// Non-null only after requireBusinessAuth has run.
const callerOf = (req: Request): string => (req as BusinessRequest).clerkUserId as string;
const listingOf = (req: Request) => (req as BusinessRequest).listing ?? null;

// What the listing costs a month before VAT, in pence: nothing for a free
// listing or one the owner has given free; what the subscription is actually
// on once there is one; £15 before. A subscription with no price recorded,
// or on STRIPE_PRICE_ID, is one of the first businesses' £10, which they keep.
const monthlyPence = (listing: {
  plan: string;
  complimentary: boolean;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
}): number => {
  if (listing.stripeSubscriptionId) {
    const id = listing.stripePriceId;
    if (!id || id === process.env.STRIPE_PRICE_ID) return 1000;
    return 1500;
  }
  if (listing.plan === "free" || listing.complimentary) return 0;
  return 1500;
};

// Everything the business is allowed to see about its own listing. Stripe's
// identifiers, the Clerk id and the payment link's secret are internal
// plumbing the portal never needs.
const ownListingView = <
  T extends {
    plan: string;
    discountText: string;
    active: boolean;
    complimentary: boolean;
    photos: string;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    stripePriceId: string | null;
    clerkUserId: string | null;
    payToken: string | null;
  },
>(
  listing: T,
) => {
  const {
    stripeCustomerId,
    stripeSubscriptionId,
    stripePriceId,
    clerkUserId,
    payToken,
    ...safe
  } = listing;
  return {
    ...safe,
    photos: photosOf(listing),
    shownTier: shownTier(listing),
    monthlyPence: monthlyPence(listing),
  };
};

// The owner approves listings from the portal as well as from a script, so
// admin routes accept either the shared admin token or a Clerk session token
// belonging to OWNER_EMAIL. Fails closed: with no OWNER_EMAIL set, only the
// token works, exactly as before.
const isOwnerEmail = (email: string | null | undefined): boolean => {
  const owner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!owner || !email) return false;
  return email.trim().toLowerCase() === owner;
};

const isOwnerUser = async (clerkUserId: string): Promise<boolean> => {
  const user = await getClerk().users.getUser(clerkUserId);
  return isOwnerEmail(user.primaryEmailAddress?.emailAddress);
};

const callerIsOwner = async (req: Request): Promise<boolean> => {
  const header = req.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return false;

  // Outside the try, like requireBusinessAuth: a missing key is a
  // configuration fault worth a 503, not a silent "not the owner".
  const secretKey = requireEnv("CLERK_SECRET_KEY");
  let clerkUserId: string;
  try {
    const payload = await verifyToken(token, { secretKey });
    clerkUserId = payload.sub;
  } catch {
    return false;
  }

  return isOwnerUser(clerkUserId);
};

const requireAdminOrOwner = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  // Scripts and curl keep using the admin token, so the verification script
  // and any existing tooling are unaffected.
  if (req.get("x-admin-token")) return requireAdmin(req, res, next);

  try {
    if (!(await callerIsOwner(req))) {
      return res.status(403).json({ error: "Forbidden" });
    }
    return next();
  } catch (error) {
    return handleListingError(error, res);
  }
};

// ── Local Offers: admin routes ────────────────────────────────────────────────

app.get("/business-listings/pending", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    // Everything awaiting review. A row with `active: true` is a business
    // already paying - either a new signup or a live listing that edited its
    // discount and dropped back into the queue.
    const listings = await prisma.businessListing.findMany({
      where: { approved: false },
      orderBy: { createdAt: "asc" },
    });
    return res.json(listings);
  } catch (error) {
    return handleListingError(error, res);
  }
});

const setListingApproval = async (
  req: Request,
  res: Response,
  approved: boolean,
): Promise<Response> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }

    const existing = await prisma.businessListing.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Listing not found" });

    const listing = await prisma.businessListing.update({
      where: { id },
      data: { approved, updatedAt: new Date().toISOString() },
    });

    // Only on approval, and only when it's a change - re-approving something
    // already approved shouldn't email the business again.
    if (approved && !existing.approved) listingApproved(listing);

    return res.json(listing);
  } catch (error) {
    return handleListingError(error, res);
  }
};

// Stops the billing immediately rather than at the end of the period, which is
// the opposite of what a business cancelling for itself wants: an admin removing
// a listing is taking it out now, so charging for the rest of the month would be
// charging for something no resident can see.
//
// Tolerates a subscription Stripe no longer has, or one already cancelled: both
// mean the goal is met, and neither should stop the row being deleted.
const cancelSubscriptionNow = async (subscriptionId: string): Promise<void> => {
  try {
    const existing = await getStripe().subscriptions.retrieve(subscriptionId);
    if (existing.status === "canceled") return;
    await getStripe().subscriptions.cancel(subscriptionId);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "resource_missing") {
      console.error(`Subscription ${subscriptionId} no longer exists at Stripe`);
      return;
    }
    throw error;
  }
};

// Stripe keeps the customer object - their email, their name, their saved
// cards - long after a subscription ends, so deleting our row alone leaves
// their details sitting there. Looked up by email rather than by the row's
// stripeCustomerId, because a listing removed on its own takes that id with
// it and would otherwise strand the customer with nothing left pointing at
// it.
//
// Invoices and charges survive this, and are meant to: they are financial
// records, Stripe keeps them whatever happens to the customer, and they are
// not ours to throw away.
const deleteStripeCustomersFor = async (email: string): Promise<void> => {
  let customers;
  try {
    customers = await getStripe().customers.list({ email, limit: 100 });
  } catch (error) {
    // Nothing is configured, so there is nothing at Stripe to delete. Any
    // other failure is real and should stop the deletion rather than quietly
    // leave records behind.
    if (error instanceof MissingConfigError) return;
    throw error;
  }

  for (const customer of customers.data) {
    try {
      await getStripe().customers.del(customer.id);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "resource_missing") continue;
      throw error;
    }
  }
};

// A photo lives in R2, not in the database, so deleting a row is not the end
// of it: the file carries on being served at its public URL for ever. That
// matters most on a user deletion, which this app calls an erasure - and it
// is not one while their photograph is still up.
//
// Never throws. Losing a file is not a reason to fail the deletion someone
// actually asked for: a row that has gone but left a file behind is a
// tidying job, while a delete that 500s leaves a half-erased person nobody
// can finish off. Failures are logged with the URL, so they can be swept up
// by hand.
const deleteListingImage = async (imageUrl: string | null): Promise<void> => {
  if (!imageUrl) return;
  try {
    const base = normaliseBaseUrl(requireEnv("R2_PUBLIC_URL"));
    // Only ever a key this backend handed out. A stored URL pointing anywhere
    // else is not ours, and a delete built from one would be aimed at a key
    // we never wrote.
    if (!imageUrl.startsWith(`${base}/`)) return;
    const key = imageUrl.slice(base.length + 1);
    if (!key) return;

    await getR2().send(
      new DeleteObjectCommand({
        Bucket: requireEnv("R2_BUCKET_NAME"),
        Key: key,
      }),
    );
  } catch (error) {
    // R2 not configured yet is not a failure - there is no bucket, so there
    // is nothing of ours in it.
    if (error instanceof MissingConfigError) return;
    console.error(
      `Could not delete listing image ${imageUrl}:`,
      error instanceof Error ? error.message : error,
    );
  }
};

// Taking a listing out of the app for good. The row is deleted outright,
// which frees the business's email and Clerk id: signing in afterwards looks
// exactly like the first visit ever did, and creating a listing again is a
// normal signup rather than something the app has to specially allow.
const removeListing = async (id: number) => {
  const listing = await prisma.businessListing.findUnique({ where: { id } });
  if (!listing) return null;

  if (listing.stripeSubscriptionId) {
    await cancelSubscriptionNow(listing.stripeSubscriptionId);
  }

  // deleteMany rather than delete, for the same reason the webhooks use
  // updateMany: a row that has already gone must not throw. Two admins on the
  // page, or one double-click that outruns the disabled button, would
  // otherwise get a 500 for reaching exactly the state they asked for.
  await prisma.businessListing.deleteMany({ where: { id } });

  // After the row, not before: a file deleted first would leave a listing
  // pointing at nothing if the delete below failed. Awaited rather than left
  // running, so an erasure has finished when it says it has.
  await deleteListingImage(listing.imageUrl);
  for (const url of photosOf(listing)) await deleteListingImage(url);

  return listing;
};

// Everything, not just the queue: the approvals screen also shows what is
// already live, so a listing can be pulled back out if it needs to be.
app.get("/business-listings/admin", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const [listings, usage] = await Promise.all([
      prisma.businessListing.findMany({
        orderBy: [{ approved: "asc" }, { createdAt: "desc" }],
      }),
      readListingMonths(prisma),
    ]);
    // How often each listing was on someone's screen in the app, this month
    // and last (UK months, both phones) - the number the owner quotes when
    // asking a free listing to upgrade - and the rest of what its monthly
    // report counts: different people, Offers, page opens and button taps.
    const thisMonth = getUKDay(new Date()).slice(0, 7);
    const [year, month] = thisMonth.split("-").map(Number);
    const lastMonth = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
    const usageIn = (id: number, which: string): ListingMonth =>
      usage.find((row) => row.listingId === id && row.month === which) ??
      emptyListingMonth(which, id);
    // The same link the Users page carries, for the same reason: this page
    // shows our mirror of Stripe, and the mirror is the thing an admin might
    // want to check. Added after ownListingView rather than inside it,
    // because that strips the raw ids every other caller must not see.
    return res.json(
      listings.map((listing) => ({
        ...ownListingView(listing),
        stripeUrl: listingStripeUrl(listing),
        hasAccount: listing.clerkUserId !== null,
        payUrl: payUrlFor(listing),
        seenThisMonth: usageIn(listing.id, thisMonth).seen,
        seenLastMonth: usageIn(listing.id, lastMonth).seen,
        usageThisMonth: usageIn(listing.id, thisMonth),
        usageLastMonth: usageIn(listing.id, lastMonth),
      })),
    );
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.post("/business-listings/:id/approve", requireAdminOrOwner, (req: Request, res: Response) =>
  setListingApproval(req, res, true),
);

app.post("/business-listings/:id/unapprove", requireAdminOrOwner, (req: Request, res: Response) =>
  setListingApproval(req, res, false),
);

// Re-filing a listing someone else wrote. Every row that predates the category
// column was backfilled to "Other", and a business that picks the wrong shelf
// is not going to know it - so the owner needs to be able to fix it without
// asking them to log in, and without a shell open on the live database.
//
// It emails nobody, deliberately. Being told "we have moved you to Home &
// Garden" is not news a business can act on, and the cost of getting it wrong
// is that they set it back themselves from their own page, which they can:
// their own PATCH accepts a category and, like this, leaves approval alone.
//
// Its own route rather than a reuse of PATCH /me, which is the business's own
// route - it acts on whoever is signed in, not on a listing chosen by id.
//
// No approval reset, for the same reason a business changing its own category
// does not trigger one: it is cataloguing, not a claim any resident acts on.
// No pending-queue lock either - the 409 on PATCH /me stops the words changing
// underneath whoever is reading them, and the reader is who this is for.
app.post("/business-listings/:id/category", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }

    const category = cleanCategory(req.body?.category);
    if (category === null) {
      return res.status(400).json({ error: "Invalid category" });
    }

    const existing = await prisma.businessListing.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Listing not found" });

    const listing = await prisma.businessListing.update({
      where: { id },
      data: { category, updatedAt: new Date().toISOString() },
    });

    return res.json(listing);
  } catch (error) {
    return handleListingError(error, res);
  }
});

// Unapproving hides a listing but leaves it paying; this ends both. Kept
// separate from unapprove because it spends the business's money - it stops
// their subscription there and then - so it is never something to reach for by
// accident when all that was wanted was to take a discount down for a while.
app.post("/business-listings/:id/remove", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }

    const listing = await removeListing(id);
    if (!listing) return res.status(404).json({ error: "Listing not found" });

    // Sent from the route rather than from removeListing, which deleting a
    // whole account also calls: someone whose sign-in has just been erased
    // should not be told their discount is out of the app, as if the account
    // were still there to do something about it.
    //
    // A row already stamped removedAt was taken out under the old behaviour,
    // possibly weeks ago. Clearing it now is tidying up, not news, and
    // telling them again would be the confusing part.
    if (!listing.removedAt) listingRemoved(listing);

    // Not a listing view: there is no listing left to view. `{ ok: true }`
    // matches cancel and resume, the other routes that change state without
    // handing back a record of something that still exists.
    return res.json({ ok: true });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Local Offers: admin user routes ───────────────────────────────────────────

// A link straight to the real thing in Stripe, so the owner can check a
// subscription's definite status rather than trusting our mirror of it.
//
// Built here rather than in the portal because the dashboard path differs
// between test and live mode and only this side knows which key is in use -
// and a link into the wrong mode is a 404 that looks like missing data.
const stripeDashboardUrl = (path: string): string | null => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  // Anything that is not explicitly a live key is treated as test, so a
  // sandbox or restricted key lands in the right place too.
  const prefix = /_live_/.test(key) ? "" : "test/";
  return `https://dashboard.stripe.com/${prefix}${path}`;
};

// The subscription is what the status column is about, so it wins. A customer
// who has not subscribed yet still has a page worth opening; one who has
// neither has nothing to link to.
const listingStripeUrl = (listing: {
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
}): string | null => {
  if (listing.stripeSubscriptionId) {
    return stripeDashboardUrl(`subscriptions/${listing.stripeSubscriptionId}`);
  }
  if (listing.stripeCustomerId) {
    return stripeDashboardUrl(`customers/${listing.stripeCustomerId}`);
  }
  return null;
};

// ── Local businesses: listings the owner sets up ─────────────────────────────

// The owner sells most listings in person and by text, and sets them up
// himself: a business that hears "we'll do it all for you" signs up, one told
// to make an account and write its own listing mostly doesn't. These routes
// let him write and change any listing, and give him a payment link to send.
//
// What he writes is approved as he writes it - he is the one who reads
// listings - and nothing here emails the business, whichever listing it is:
// a photo added or a line rewritten is his to mention. A business with no
// login hears nothing about its listing by email at all, only its invoices
// (ownerManaged in email.ts).

// The payment link for a listing, once one has been made.
const payUrlFor = (listing: { payToken: string | null }): string | null => {
  const base = process.env.PORTAL_BASE_URL;
  if (!listing.payToken || !base) return null;
  return `${normaliseBaseUrl(base)}/pay/${listing.payToken}`;
};

type ListingWrite = {
  businessName?: string;
  category?: string;
  plan?: ListingPlan;
  discountText?: string;
  description?: string;
  businessType?: string;
  address?: string;
  phone?: string;
  website?: string;
  bookingUrl?: string;
  bookingLabel?: string;
  imageUrl?: string | null;
  photos?: string;
  contactEmail?: string;
  complimentary?: boolean;
};

// The fields of a listing as the owner sends them, checked the same way a
// business's own are. Only what was sent comes back; `creating` makes the
// name, category and email required. An error is a sentence for the page.
const readOwnerListing = (
  body: Record<string, unknown> | undefined,
  creating: boolean,
): ListingWrite | { error: string } => {
  const out: ListingWrite = {};
  const has = (field: string) => body?.[field] !== undefined;

  if (creating || has("businessName")) {
    const value = cleanListingField(body?.businessName, LISTING_FIELD_LIMITS.businessName);
    if (!value) return { error: "Give the business a name" };
    out.businessName = value;
  }
  if (creating || has("category")) {
    const value = cleanCategory(body?.category);
    if (!value) return { error: "Choose a category" };
    out.category = value;
  }
  if (creating || has("contactEmail")) {
    const value = cleanEmail(body?.contactEmail);
    if (!value) return { error: "Give an email address for the business" };
    out.contactEmail = value;
  }
  if (creating || has("plan")) {
    const value = body?.plan === undefined ? "free" : cleanPlan(body.plan);
    if (!value) return { error: "Invalid plan" };
    out.plan = value;
  }
  if (has("discountText")) {
    const value = cleanOptionalField(body?.discountText, LISTING_FIELD_LIMITS.discountText);
    if (value === null) return { error: "That offer is too long" };
    out.discountText = value;
  }
  for (const field of OPTIONAL_TEXT_FIELDS) {
    if (!has(field)) continue;
    const value = cleanOptionalField(body?.[field], LISTING_FIELD_LIMITS[field]);
    if (value === null) return { error: `Invalid ${field}` };
    out[field] = value;
  }
  if (has("phone")) {
    const value = cleanPhone(body?.phone);
    if (value === null) return { error: "That phone number doesn't look right" };
    out.phone = value;
  }
  if (has("website")) {
    const value = cleanWebsite(body?.website);
    if (value === null) return { error: "That website address doesn't look right" };
    out.website = value;
  }
  if (has("bookingUrl")) {
    const value = cleanWebsite(body?.bookingUrl, LISTING_FIELD_LIMITS.bookingUrl);
    if (value === null) return { error: "That booking link doesn't look right" };
    out.bookingUrl = value;
  }
  if (has("bookingLabel")) {
    const value = cleanOptionalField(body?.bookingLabel, LISTING_FIELD_LIMITS.bookingLabel);
    if (value === null) return { error: "Keep the booking button's words short" };
    out.bookingLabel = value;
  }
  if (has("imageUrl")) {
    if (body?.imageUrl === "" || body?.imageUrl === null) {
      out.imageUrl = null;
    } else {
      const value = cleanPhotoUrl(body?.imageUrl);
      if (value === null) return { error: "Invalid imageUrl" };
      out.imageUrl = value;
    }
  }
  if (has("photos")) {
    const value = cleanPhotos(body?.photos);
    if (value === null) return { error: `Up to ${MAX_EXTRA_PHOTOS} more photos, uploaded here` };
    out.photos = value;
  }
  if (has("complimentary")) {
    if (typeof body?.complimentary !== "boolean") return { error: "Invalid complimentary" };
    out.complimentary = body.complimentary;
  }
  // "Not through Stripe" is a Premium listing paid some other way, so
  // ticking it makes the listing Premium, and making it free unticks it.
  if (out.complimentary === true) out.plan = "premium";
  else if (out.plan === "free") out.complimentary = false;
  return out;
};

// Offers are for Premium: a free listing keeps none, so going free takes
// the offer off rather than leaving it saved for nobody to see. On Premium
// it is optional, and blank means no offer.
const offerFor = (plan: string, discountText: string): string =>
  plan === "free" ? "" : discountText;

// What the database fills in for a listing nobody has said more about, for
// showing one before it exists. The defaults in schema.prisma, by hand.
const NEW_LISTING = {
  id: 0,
  businessType: "",
  address: "",
  phone: "",
  website: "",
  bookingUrl: "",
  bookingLabel: "",
  photos: "[]",
  imageUrl: null,
  complimentary: false,
  payToken: null,
  clerkUserId: null,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  stripePriceId: null,
  subscriptionStatus: "incomplete",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
  active: false,
  removedAt: null,
};

// A new listing or a change to one is checked first and saved second, as two
// steps, because it can come from two places: the Admin pages, which do both
// at once, and Claude (mcp.ts), which shows the owner what would be saved and
// waits for him in between. Neither has rules of its own.
type Refused = { status: number; error: string };

const emailClash = async (email: string): Promise<Refused | null> => {
  const clash = await prisma.businessListing.findUnique({ where: { contactEmail: email } });
  return clash
    ? { status: 409, error: `${clash.businessName} already uses that email address` }
    : null;
};

const checkNewListing = async (body: Record<string, unknown> | undefined) => {
  const fields = readOwnerListing(body, true);
  if ("error" in fields) return { status: 400, error: fields.error };
  if (fields.plan === "premium" && isEmailAddress(fields.phone ?? "")) {
    return { status: 400, error: EMAIL_ON_PREMIUM };
  }

  const clash = await emailClash(fields.contactEmail as string);
  if (clash) return clash;

  const now = new Date().toISOString();
  return {
    data: {
      description: "",
      ...fields,
      businessName: fields.businessName as string,
      category: fields.category as string,
      plan: fields.plan as ListingPlan,
      contactEmail: fields.contactEmail as string,
      discountText: offerFor(fields.plan ?? "free", fields.discountText ?? ""),
      approved: true,
      createdAt: now,
      updatedAt: now,
    },
  };
};

const checkListingEdit = async (
  existing: BusinessListing,
  body: Record<string, unknown> | undefined,
): Promise<{ data: ListingWrite & { discountText: string } } | Refused> => {
  const fields = readOwnerListing(body, false);
  if ("error" in fields) return { status: 400, error: fields.error };
  if (
    (fields.plan ?? existing.plan) === "premium" &&
    isEmailAddress(fields.phone ?? existing.phone)
  ) {
    return { status: 400, error: EMAIL_ON_PREMIUM };
  }

  // A free listing that is still being charged would be the worst of both.
  // Stopping the money is a decision with its own button (Remove), or the
  // business's own, from Billing.
  if (fields.plan === "free" && existing.active) {
    return {
      status: 409,
      error: "This listing has a subscription running. It has to be cancelled before the listing can go free.",
    };
  }

  if (fields.contactEmail && fields.contactEmail !== existing.contactEmail) {
    const clash = await emailClash(fields.contactEmail);
    if (clash) return clash;
  }

  const discountText = offerFor(
    fields.plan ?? existing.plan,
    fields.discountText ?? existing.discountText,
  );
  return { data: { ...fields, discountText } };
};

const saveListingEdit = async (
  existing: BusinessListing,
  data: ListingWrite,
): Promise<BusinessListing> => {
  const listing = await prisma.businessListing.update({
    where: { id: existing.id },
    data: { ...data, updatedAt: new Date().toISOString() },
  });

  // Photos taken off are referenced by nothing now.
  const kept = new Set([listing.imageUrl, ...photosOf(listing)]);
  for (const url of [existing.imageUrl, ...photosOf(existing)]) {
    if (url && !kept.has(url)) await deleteListingImage(url);
  }
  return listing;
};

// A listing with its payment link, made the first time it is asked for and
// the same link every time after, so one sent last week still works.
const withPayLink = async (existing: BusinessListing): Promise<BusinessListing> => {
  requireEnv("PORTAL_BASE_URL");
  return existing.payToken
    ? existing
    : prisma.businessListing.update({
        where: { id: existing.id },
        data: { payToken: newPayToken(), updatedAt: new Date().toISOString() },
      });
};

app.post("/admin/listings", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const checked = await checkNewListing(req.body);
    if ("error" in checked) return res.status(checked.status).json({ error: checked.error });

    const listing = await prisma.businessListing.create({ data: checked.data });
    return res.status(201).json({ ...ownListingView(listing), payUrl: payUrlFor(listing) });
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.patch("/admin/listings/:id", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existing = Number.isInteger(id)
      ? await prisma.businessListing.findUnique({ where: { id } })
      : null;
    if (!existing) return res.status(404).json({ error: "Listing not found" });

    const checked = await checkListingEdit(existing, req.body);
    if ("error" in checked) return res.status(checked.status).json({ error: checked.error });
    const listing = await saveListingEdit(existing, checked.data);

    return res.json({
      ...ownListingView(listing),
      stripeUrl: listingStripeUrl(listing),
      hasAccount: listing.clerkUserId !== null,
      payUrl: payUrlFor(listing),
    });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// Somewhere to upload a photo for a listing the owner is writing. The same as
// a business's own (POST /business-listings/me/image-upload-url), by id.
app.post("/admin/listings/:id/image-upload-url", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const listing = Number.isInteger(id)
      ? await prisma.businessListing.findUnique({ where: { id } })
      : null;
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    const upload = await photoUploadUrl(listing.id, req.body?.contentType);
    if (!upload) return res.status(400).json({ error: "Unsupported contentType" });
    return res.json(upload);
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.post("/admin/listings/:id/pay-link", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const existing = Number.isInteger(id)
      ? await prisma.businessListing.findUnique({ where: { id } })
      : null;
    if (!existing) return res.status(404).json({ error: "Listing not found" });
    return res.json({ payUrl: payUrlFor(await withPayLink(existing)) });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Local businesses: listings through Claude ─────────────────────────────────

// Where a listing stands with residents, in words: what GET /local-businesses
// would do with it, said the way Admin says it.
const standingOf = (listing: BusinessListing): string => {
  if (!listing.approved) return "Not in the app: hidden, or waiting at Admin > Approvals";
  if (awaitingFirstPayment(listing)) return "Not in the app until the business pays";
  if (shownTier(listing) === "premium") return "In the app as Premium";
  return listing.plan === "free"
    ? "In the app as Free"
    : "In the app as Free, because its Premium subscription has stopped";
};

// The owner adding and changing listings by asking Claude. The connector has
// the lookups, the two steps above and the payment link, and nothing else:
// removing a listing, approving one and anything at Stripe stay in Admin.
mountListingsMcp(app, {
  userOf: async (request, options) => {
    const state = await getClerk().authenticateRequest(request, {
      ...options,
      acceptsToken: "oauth_token",
    });
    return state.isAuthenticated ? state.toAuth().userId : null;
  },
  isOwnerUser,
  onError: handleListingError,
  categories: LISTING_CATEGORIES,
  limits: LISTING_FIELD_LIMITS,
  all: () => prisma.businessListing.findMany({ orderBy: { businessName: "asc" } }),
  byId: (id) => prisma.businessListing.findUnique({ where: { id } }),
  view: (listing) => ({
    id: listing.id,
    standing: standingOf(listing),
    businessName: listing.businessName,
    businessType: listing.businessType,
    category: listing.category,
    plan: listing.plan,
    phone: listing.phone,
    contactEmail: listing.contactEmail,
    address: listing.address,
    website: listing.website,
    description: listing.description,
    discountText: listing.discountText,
    bookingUrl: listing.bookingUrl,
    bookingLabel: bookingLabelOf(listing),
    photos: (listing.imageUrl ? 1 : 0) + photosOf(listing).length,
    notThroughStripe: listing.complimentary,
    hasLogin: listing.clerkUserId !== null,
  }),
  check: async (existing, fields): Promise<ListingChange | { error: string }> => {
    if (!existing) {
      const checked = await checkNewListing(fields);
      if ("error" in checked) return checked;
      return {
        after: { ...NEW_LISTING, ...checked.data },
        save: () => prisma.businessListing.create({ data: checked.data }),
      };
    }
    const checked = await checkListingEdit(existing, fields);
    if ("error" in checked) return checked;
    return {
      after: { ...existing, ...checked.data },
      save: () => saveListingEdit(existing, checked.data),
    };
  },
  payLink: async (listing) => payUrlFor(await withPayLink(listing)),
});

// Clerk pages its user list, and the village will not fill one page for a long
// time - but "a long time" is not "never", and a silently truncated list of
// accounts is the kind of bug nobody notices until it matters.
const CLERK_PAGE_SIZE = 100;

const listClerkUsers = async () => {
  const clerk = getClerk();
  const users = [];
  let offset = 0;

  for (;;) {
    const page = await clerk.users.getUserList({
      limit: CLERK_PAGE_SIZE,
      offset,
    });
    users.push(...page.data);
    if (page.data.length < CLERK_PAGE_SIZE) break;
    offset += CLERK_PAGE_SIZE;
  }

  return users;
};

// Everyone who has ever signed up, whether or not they got as far as writing a
// discount. Clerk owns the accounts and this database owns the listings, so
// neither side alone can answer "who has signed up, and what have they got" -
// which is the only question this page exists to answer.
app.get("/admin/users", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const [users, listings] = await Promise.all([
      listClerkUsers(),
      prisma.businessListing.findMany(),
    ]);

    const byClerkId = new Map(
      listings
        .filter((listing) => listing.clerkUserId)
        .map((listing) => [listing.clerkUserId as string, listing]),
    );

    const rows = users.map((user) => {
      const email = user.primaryEmailAddress?.emailAddress ?? null;
      const name = [user.firstName, user.lastName]
        .filter(Boolean)
        .join(" ")
        .trim();
      const listing = byClerkId.get(user.id) ?? null;

      return {
        id: user.id,
        email,
        name: name || null,
        // Clerk records this in milliseconds; the rest of the API speaks ISO.
        createdAt: new Date(user.createdAt).toISOString(),
        isAdmin: isOwnerEmail(email),
        listing: listing
          ? {
              id: listing.id,
              businessName: listing.businessName,
              approved: listing.approved,
              active: listing.active,
              subscriptionStatus: listing.subscriptionStatus,
              cancelAtPeriodEnd: listing.cancelAtPeriodEnd,
              currentPeriodEnd: listing.currentPeriodEnd,
              stripeUrl: listingStripeUrl(listing),
            }
          : null,
      };
    });

    // Newest first: the accounts worth looking at are almost always the ones
    // that just appeared.
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return res.json(rows);
  } catch (error) {
    return handleListingError(error, res);
  }
});

// Deleting an account is not undoable and takes their listing with it, so the
// two ways it could be a mistake are refused outright rather than warned about:
// a business that is still paying, and the owner's own account.
app.delete("/admin/users/:clerkUserId", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const clerkUserId = req.params.clerkUserId;
    if (typeof clerkUserId !== "string" || !clerkUserId) {
      return res.status(400).json({ error: "Invalid id" });
    }

    let user;
    try {
      user = await getClerk().users.getUser(clerkUserId);
    } catch {
      return res.status(404).json({ error: "That account no longer exists" });
    }

    const email = user.primaryEmailAddress?.emailAddress ?? null;

    // Locking yourself out of the admin pages would need a trip to the Clerk
    // dashboard to undo, and there is only ever one owner to lose.
    if (isOwnerEmail(email)) {
      return res
        .status(409)
        .json({ error: "You cannot delete your own admin account" });
    }

    // By email as well as by Clerk id. The two normally agree, but a Clerk
    // account deleted and remade with the same address leaves a row pointing
    // at the old id - and contactEmail is unique, so a row matched by neither
    // would hold that address for ever with no login left to reach it. That
    // is the opposite of freeing their email.
    const listing = await prisma.businessListing.findFirst({
      where: email
        ? { OR: [{ clerkUserId }, { contactEmail: email }] }
        : { clerkUserId },
    });

    // A paying business is never deleted by accident: end the subscription
    // first, deliberately, and then the account can go. Widening the lookup
    // above also means this now catches an orphaned row that is still being
    // charged, which it used to walk straight past.
    if (listing?.active) {
      return res.status(409).json({
        error:
          "This business has an active subscription. Remove their listing first, then delete the account.",
      });
    }

    // Stripe first, then our row, then the account. Each step is safe to
    // repeat, so a failure part-way is retried by pressing Delete again
    // rather than leaving a half-deleted person nobody can finish off:
    // a customer already gone is skipped, removeListing deletes nothing when
    // there is nothing left, and a second run simply finds no listing.
    if (email) await deleteStripeCustomersFor(email);

    // Cancels anything still open at Stripe and deletes the listing along
    // with the account, so neither is left behind pointing at the other.
    if (listing) await removeListing(listing.id);

    await getClerk().users.deleteUser(clerkUserId);

    return res.json({ ok: true });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Download link counts (/get on the website) ────────────────────────────────

// www.stocktonheathapp.com/get?src=... sends iPhones to the App Store and
// Android phones to Google Play. Meta reports taps on an ad and the stores
// report downloads, but nothing said how many people actually reached the page
// in between, or on what - which is the question when the two don't add up.
// The page pings POST /get-hits as it loads (through a rewrite on the website,
// so this sees Vercel, not the phone), and this keeps one running total per UK
// day, `src` tag, kind of phone and app the link was opened in.
//
// Totals only: no IP address, user agent, cookie or anything else about the
// person is read or kept. They live in AppMeta, a plain key/value table, so
// this needed no migration. Keys look like
// `get-hits|2026-10-27|facebook|ios|facebook`.
const DOWNLOAD_HITS_PREFIX = "get-hits|";
const DOWNLOAD_HIT_PLATFORMS = new Set(["ios", "android", "other"]);
// Which app's built-in browser the link opened in. Ads open inside the
// Facebook or Instagram app, which is where a redirect is most likely to stall.
const DOWNLOAD_HIT_VIAS = new Set(["facebook", "instagram", "browser"]);

// Anyone can call this, so a script inventing `src` tags could otherwise add
// rows without end. Real use is a handful of rows a day.
const DOWNLOAD_HITS_MAX_ROWS_PER_DAY = 200;

const queryString = (value: unknown): string =>
  typeof value === "string" ? value : "";

// The same cleaning get.html does, so the two can't disagree about a tag.
const cleanDownloadSrc = (value: unknown): string =>
  queryString(value)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 40) || "direct";

const recordDownloadHit = async (
  src: string,
  platform: string,
  via: string,
): Promise<void> => {
  const dayPrefix = `${DOWNLOAD_HITS_PREFIX}${getUKDateString(new Date())}|`;
  const key = `${dayPrefix}${src}|${platform}|${via}`;

  const existing = await prisma.appMeta.findUnique({ where: { key } });
  if (!existing) {
    const rowsToday = await prisma.appMeta.count({
      where: { key: { startsWith: dayPrefix } },
    });
    if (rowsToday >= DOWNLOAD_HITS_MAX_ROWS_PER_DAY) return;
  }

  // One statement, so two phones opening the link at once both count.
  await prisma.$executeRaw`
    INSERT INTO "AppMeta" ("key", "value") VALUES (${key}, '1')
    ON CONFLICT ("key") DO UPDATE SET "value" = CAST("value" AS INTEGER) + 1
  `;
};

app.post("/get-hits", (req: Request, res: Response) => {
  const platform = queryString(req.query.platform);
  const via = queryString(req.query.via);

  // Answered before the write: the page has already moved on to the store and
  // never reads the reply, so a slow database has nothing to hold up.
  res.status(204).end();

  if (!DOWNLOAD_HIT_PLATFORMS.has(platform) || !DOWNLOAD_HIT_VIAS.has(via)) {
    return;
  }

  recordDownloadHit(cleanDownloadSrc(req.query.src), platform, via).catch(
    (error) => {
      console.warn(
        "Download link count not recorded:",
        error instanceof Error ? error.message : error,
      );
    },
  );
});

// The totals behind the portal's Admin > Download link page, newest day first.
// `days` counts today as one of them.
app.get("/admin/download-link", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const requested = Number.parseInt(queryString(req.query.days), 10);
    const days = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), 400)
      : 30;
    const since = getUKDateString(
      new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000),
    );

    const rows = await prisma.appMeta.findMany({
      where: { key: { startsWith: DOWNLOAD_HITS_PREFIX } },
    });

    const counts = rows
      .flatMap((row) => {
        const [, day, src, platform, via] = row.key.split("|");
        const count = Number.parseInt(row.value, 10);
        if (!day || !src || !platform || !via || day < since) return [];
        if (!Number.isFinite(count)) return [];
        return [{ day, src, platform, via, count }];
      })
      .sort((a, b) => b.day.localeCompare(a.day) || b.count - a.count);

    return res.json({ since, days, counts });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── App usage counts ──────────────────────────────────────────────────────────

// The app posts a tally of each visit here as it goes to the background:
// visits, the screens seen and for how long, whether it was the phone's first
// visit of the day, week or month, and which discounts were on screen. Only
// daily totals are kept - see src/appUsage.ts. The app can't be told apart
// from anyone else calling this, so the ceilings are in there too.
//
// Answered after the write, so a failed write is a 500 the app keeps its
// visits for and sends again. A malformed batch is a 400, which the app drops
// rather than retrying forever.
app.post("/app-stats", async (req: Request, res: Response) => {
  const increments = tallyVisits(req.body);
  if (!increments) return res.status(400).json({ error: "Expected { visits: [...] }" });

  try {
    await recordIncrements(prisma, increments);
    return res.status(204).end();
  } catch (error) {
    console.warn(
      "App usage not recorded:",
      error instanceof Error ? error.message : error,
    );
    return res.status(500).json({ error: "Not recorded" });
  }
});

// The totals behind the portal's Admin > App usage page, newest day first,
// for the last `days` days (default 30, today included), with the business
// name for each discount counted. A discount whose listing has since been
// removed comes back with no name.
app.get("/admin/app-usage", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const requested = Number.parseInt(queryString(req.query.days), 10);
    const days = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), 400)
      : 30;
    const since = getUKDay(
      new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000),
    );

    const counts = await readUsage(prisma, since);

    const listingIds = [
      ...new Set(
        counts
          .filter((row) => row.metric === "discount-shown")
          .map((row) => Number.parseInt(row.detail, 10))
          .filter((id) => Number.isInteger(id)),
      ),
    ];
    const listings = listingIds.length
      ? await prisma.businessListing.findMany({
          where: { id: { in: listingIds } },
          select: { id: true, businessName: true },
        })
      : [];

    return res.json({ since, days, today: getUKDay(new Date()), counts, listings });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// How often each discount was on screen, by calendar month since counting
// began, for the Discounts seen table on the same page - which can show all
// time or a single month, so it needs more history than `days` allows. With
// the adverts seen and tapped (the bin collections sponsor), by month too.
app.get("/admin/app-usage/discounts", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    const [months, adverts] = await Promise.all([
      readDiscountMonths(prisma),
      readAdvertMonths(prisma),
    ]);
    const listingIds = [...new Set(months.map((row) => row.listingId))];
    const listings = listingIds.length
      ? await prisma.businessListing.findMany({
          where: { id: { in: listingIds } },
          select: { id: true, businessName: true },
        })
      : [];
    return res.json({ months, listings, adverts });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// Views and time per screen, per month since counting began: the Screens table
// has its own month menu, like Discounts seen.
app.get("/admin/app-usage/screens", requireAdminOrOwner, async (req: Request, res: Response) => {
  try {
    return res.json({ months: await readScreenMonths(prisma) });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Local Offers: public route (the app) ──────────────────────────────────────

// Empty until launch, whatever is approved and paid for. This is the switch:
// the app shows its Discounts tab only once this list has something in it, so
// the page appears on launch day by itself and never appears empty. Listings
// approved before then are held back here, not in the app, so nothing has to
// be shipped on the day - and postponing is one environment variable.
//
// Since Local businesses, only Premium listings showing an offer: this is
// what app versions from before it read, and they draw every row as a
// discount card.
// A listing without an offer would show there as a discount with no
// discount in it. The current app reads GET /local-businesses instead.
app.get("/business-listings", async (req: Request, res: Response) => {
  try {
    if (!isLaunched()) return res.json([]);

    const listings = await prisma.businessListing.findMany({
      where: {
        approved: true,
        plan: { not: "free" },
        NOT: { discountText: "" },
        OR: [{ active: true }, { complimentary: true }],
      },
      select: PUBLIC_LISTING_FIELDS,
      orderBy: { businessName: "asc" },
    });
    return res.json(listings);
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Local businesses: the page in the app ────────────────────────────────────

// A listing as the app draws it, at the tier it is shown at. A free listing
// is its name, what it does and its phone number (or an email address in its
// place, which only a free listing shows), and nothing else: whatever
// else is saved on it (a lapsed premium listing keeps its photos and words,
// ready for when it pays again) is not sent. The offer is only sent when it
// is shown, and the booking button only when there is a link for it.
const localBusinessView = (
  listing: Prisma.BusinessListingGetPayload<{ select: typeof LOCAL_BUSINESS_FIELDS }>,
) => {
  const tier = shownTier(listing);
  const base = {
    id: listing.id,
    businessName: listing.businessName,
    category: listing.category,
    businessType: listing.businessType,
    phone: tier === "premium" && isEmailAddress(listing.phone) ? "" : listing.phone,
    plan: tier,
  };
  if (tier === "free") {
    return {
      ...base,
      discountText: "",
      description: "",
      imageUrl: null,
      photos: [],
      address: "",
      website: "",
      bookingUrl: "",
      bookingLabel: "",
    };
  }
  return {
    ...base,
    discountText: hasOffer(listing) ? listing.discountText : "",
    description: listing.description,
    imageUrl: listing.imageUrl,
    photos: photosOf(listing),
    address: listing.address,
    website: listing.website,
    bookingUrl: listing.bookingUrl,
    bookingLabel: bookingLabelOf(listing),
  };
};

const byName = (a: { businessName: string }, b: { businessName: string }) =>
  a.businessName.localeCompare(b.businessName, "en-GB", { sensitivity: "base" });

// Premium listings with an offer come before those without; A-Z within each.
// Only a paid-for Premium listing is sent with its offer (localBusinessView),
// so an offer on anything else moves it nowhere.
const offersFirst = (a: { discountText: string }, b: { discountText: string }) =>
  Number(b.discountText.length > 0) - Number(a.discountText.length > 0);

// The Local businesses page, in the order it is drawn: Premium listings with
// an offer A-Z, then the other Premium listings A-Z, then every free listing
// A-Z (Matt, 17 December 2026; before that an offer gave no place on the
// page). Ordered here rather than in the app, so the order is a decision made
// in one place and an app already installed follows any change to it.
//
// Every approved listing is on it, except Premium that has never been paid
// for (awaitingFirstPayment). Otherwise only what is shown changes with
// payment.
app.get("/local-businesses", async (req: Request, res: Response) => {
  try {
    if (!isLaunched()) return res.json({ listings: [] });

    const rows = await prisma.businessListing.findMany({
      where: { approved: true },
      select: LOCAL_BUSINESS_FIELDS,
    });
    const views = rows
      .filter((row) => !awaitingFirstPayment(row))
      .map(localBusinessView)
      .sort(byName);
    const premium = views.filter((listing) => listing.plan === "premium");
    const free = views.filter((listing) => listing.plan === "free");

    // Array.prototype.sort is stable, so A-Z holds within each half.
    return res.json({ listings: [...premium.sort(offersFirst), ...free] });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Local businesses: the payment link ───────────────────────────────────────

// /business/pay/<token> in the portal. Public, like the pitch page: the
// business opening it has no account and needs none. The token is the only
// key, and all it can do is start a subscription for the listing it names.
const listingForToken = async (token: unknown) =>
  typeof token === "string" && token.length >= 16
    ? prisma.businessListing.findUnique({ where: { payToken: token } })
    : null;

// What the page shows before anyone clicks: whose listing, what it costs,
// and whether it has already been paid.
app.get("/business-listings/pay/:token", async (req: Request, res: Response) => {
  try {
    const listing = await listingForToken(req.params.token);
    if (!listing) return res.status(404).json({ error: "This payment link isn't valid any more" });
    // Paying is always for Premium, whatever the listing is on now.
    return res.json({
      businessName: listing.businessName,
      plan: "premium",
      discountText: listing.discountText,
      monthlyPence: listing.stripeSubscriptionId ? monthlyPence(listing) : 1500,
      paid: listing.active,
      complimentary: listing.complimentary,
    });
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.post("/business-listings/pay/:token/checkout", async (req: Request, res: Response) => {
  try {
    const listing = await listingForToken(req.params.token);
    if (!listing) return res.status(404).json({ error: "This payment link isn't valid any more" });
    if (listing.active) return res.status(409).json({ error: "This listing is already paid for" });
    // Paid some other way, by arrangement with the owner: a subscription on
    // top would charge twice.
    if (listing.complimentary) {
      return res.status(409).json({ error: "There's nothing to pay for this listing" });
    }

    const page = `${normaliseBaseUrl(requireEnv("PORTAL_BASE_URL"))}/pay/${listing.payToken}`;
    const url = await subscriptionCheckout(listing, `${page}?paid=1`, page);
    return res.json({ url });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// The dates the portal has to talk about - when discounts go into the app, and
// whether subscribing now starts with the free month. Served from here rather
// than copied into the portal, so what a business is told and what Checkout
// actually does are decided in one place. Public: the pitch page needs it
// before anyone has signed in, and none of it is secret.
app.get("/business-listings/launch", (req: Request, res: Response) => {
  const trialEnd = freeMonthTrialEnd();
  return res.json({
    launchAt: launchAt().toISOString(),
    launched: isLaunched(),
    freeUntil: FREE_UNTIL.toISOString(),
    freeMonth: trialEnd !== null,
  });
});

// ── Local Offers: business routes (the portal) ────────────────────────────────

// A business signs itself up: it creates its own listing, then pays for it
// if it chose Premium. Nothing is in the app until it has been
// approved, so an unwanted signup costs nothing beyond a row in the pending
// queue; a paid tier shows as one only once it is paid for.
app.post("/business-listings/me", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    if (listingOf(req)) {
      return res.status(409).json({ error: "You already have a listing" });
    }

    // A portal from before Local businesses sends no plan, and everything it
    // made was a paid listing with a discount - so no plan means "premium".
    // A free listing is a name, what the business does and its phone number,
    // so anything else sent with one is dropped rather than kept for
    // residents never to see.
    const plan = req.body?.plan === undefined ? "premium" : cleanPlan(req.body.plan);
    if (!plan) return res.status(400).json({ error: "Invalid plan" });

    const businessName = cleanListingField(req.body?.businessName, LISTING_FIELD_LIMITS.businessName);
    // Only Premium has an offer, and there it is optional. On a free listing
    // anything sent is dropped rather than refused, so a box filled in and
    // then switched away from doesn't block the save.
    const discountText =
      plan === "free"
        ? ""
        : cleanOptionalField(req.body?.discountText, LISTING_FIELD_LIMITS.discountText);
    const category = cleanCategory(req.body?.category);

    if (!businessName) {
      return res.status(400).json({ error: "businessName is required" });
    }
    if (discountText === null) {
      return res.status(400).json({ error: "That offer is too long" });
    }
    if (!category) {
      return res.status(400).json({ error: "Choose a category for your business" });
    }

    const optional: Record<(typeof OPTIONAL_TEXT_FIELDS)[number], string> = {
      description: "",
      businessType: "",
      address: "",
    };
    for (const field of OPTIONAL_TEXT_FIELDS) {
      if (plan === "free" && field !== "businessType") continue;
      const value = cleanOptionalField(req.body?.[field], LISTING_FIELD_LIMITS[field]);
      if (value === null) return res.status(400).json({ error: `Invalid ${field}` });
      optional[field] = value;
    }
    const phone = cleanPhone(req.body?.phone);
    if (phone === null) return res.status(400).json({ error: "That phone number doesn't look right" });
    const website = plan === "free" ? "" : cleanWebsite(req.body?.website);
    if (website === null) return res.status(400).json({ error: "That website address doesn't look right" });
    const bookingUrl =
      plan === "free" ? "" : cleanWebsite(req.body?.bookingUrl, LISTING_FIELD_LIMITS.bookingUrl);
    if (bookingUrl === null) return res.status(400).json({ error: "That booking link doesn't look right" });
    const bookingLabel =
      plan === "free" ? "" : cleanOptionalField(req.body?.bookingLabel, LISTING_FIELD_LIMITS.bookingLabel);
    if (bookingLabel === null) return res.status(400).json({ error: "Keep the booking button's words short" });

    // Taken from the Clerk account rather than the request body, so it is
    // always an address whose owner actually signed in.
    const user = await getClerk().users.getUser(callerOf(req));
    const contactEmail = user.primaryEmailAddress?.emailAddress?.trim().toLowerCase();
    if (!contactEmail) {
      return res.status(400).json({ error: "Your account has no email address" });
    }

    const clash = await prisma.businessListing.findUnique({ where: { contactEmail } });
    if (clash) {
      return res.status(409).json({ error: "A listing already exists for that email address" });
    }

    const now = new Date().toISOString();
    const listing = await prisma.businessListing.create({
      data: {
        businessName,
        category,
        plan,
        discountText,
        ...optional,
        phone,
        website,
        bookingUrl,
        bookingLabel,
        contactEmail,
        clerkUserId: callerOf(req),
        createdAt: now,
        updatedAt: now,
      },
    });

    // Nothing is emailed for a paid tier. Saving a listing is not news to the
    // person who just typed it, and the owner is told when someone actually
    // pays. If they walk away here, the day-later reminder catches them. A
    // free listing has nothing to pay, so the owner is told now: it is
    // waiting for him to read.
    if (plan === "free") freeListingAdded(listing);

    return res.status(201).json(ownListingView(listing));
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.get("/business-listings/me", requireBusinessAuth, (req: Request, res: Response) => {
  const listing = listingOf(req);
  if (!listing) return res.status(404).json({ error: NO_LISTING_ERROR });
  return res.json(ownListingView(listing));
});

// So the portal knows whether to show the approvals link. The admin routes
// enforce this themselves; this only decides what the UI offers.
app.get("/business-listings/me/is-owner", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const user = await getClerk().users.getUser(callerOf(req));
    return res.json({
      owner: isOwnerEmail(user.primaryEmailAddress?.emailAddress),
    });
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.patch("/business-listings/me", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const existing = listingOf(req);
    if (!existing) return res.status(404).json({ error: NO_LISTING_ERROR });

    // Paid for and not yet read: it is in the approval queue, and nothing
    // changes it until someone has looked. The portal shows what is being
    // checked rather than a form, but a hidden form is only hidden - this is
    // what closes the race it exists to close, where an approval and an edit
    // land in the same second and the edit wins, putting words in the app
    // that nobody read.
    //
    // Deliberately every field, not only the discount. A name changed
    // underneath the reviewer is the same problem as a discount changed
    // underneath them: what goes live is not what was approved.
    if (existing.active && !existing.approved) {
      return res.status(409).json({
        error:
          "Your listing is being checked at the moment, so it can't be changed. It usually takes less than 24 hours, and we'll email you when it's live.",
      });
    }

    const updates: {
      businessName?: string;
      category?: string;
      plan?: ListingPlan;
      discountText?: string;
      description?: string;
      businessType?: string;
      address?: string;
      phone?: string;
      website?: string;
      bookingUrl?: string;
      bookingLabel?: string;
      imageUrl?: string | null;
      photos?: string;
      approved?: boolean;
      updatedAt?: string;
    } = {};

    // Going free while a subscription is running would leave it charging
    // for a listing that shows less - that is cancelling, from Billing,
    // after which the listing shows as free by itself. Going Premium is this
    // field and then paying.
    if (req.body?.plan !== undefined) {
      const plan = cleanPlan(req.body.plan);
      if (!plan) return res.status(400).json({ error: "Invalid plan" });
      if (plan === "free" && existing.plan !== "free" && existing.active) {
        return res.status(409).json({
          error: "Your subscription is running. Cancel it from Billing and your listing stays in the app as a free listing.",
        });
      }
      updates.plan = plan;
    }
    const plan = updates.plan ?? existing.plan;

    if (req.body?.businessName !== undefined) {
      // A name can't be emptied: it would leave a card with nothing on it.
      const value = cleanListingField(req.body.businessName, LISTING_FIELD_LIMITS.businessName);
      if (value === null) return res.status(400).json({ error: "Invalid businessName" });
      updates.businessName = value;
    }

    // The offer belongs to Premium, where it is optional. A free listing
    // keeps none, so moving to free takes it off.
    if (plan === "free") {
      if (existing.discountText !== "") updates.discountText = "";
    } else if (req.body?.discountText !== undefined) {
      const value = cleanOptionalField(req.body.discountText, LISTING_FIELD_LIMITS.discountText);
      if (value === null) return res.status(400).json({ error: "That offer is too long" });
      updates.discountText = value;
    }

    for (const field of OPTIONAL_TEXT_FIELDS) {
      if (req.body?.[field] === undefined) continue;
      const value = cleanOptionalField(req.body[field], LISTING_FIELD_LIMITS[field]);
      if (value === null) return res.status(400).json({ error: `Invalid ${field}` });
      updates[field] = value;
    }
    if (req.body?.phone !== undefined) {
      const value = cleanPhone(req.body.phone);
      if (value === null) return res.status(400).json({ error: "That phone number doesn't look right" });
      updates.phone = value;
    }
    if (req.body?.website !== undefined) {
      const value = cleanWebsite(req.body.website);
      if (value === null) return res.status(400).json({ error: "That website address doesn't look right" });
      updates.website = value;
    }
    if (req.body?.bookingUrl !== undefined) {
      const value = cleanWebsite(req.body.bookingUrl, LISTING_FIELD_LIMITS.bookingUrl);
      if (value === null) return res.status(400).json({ error: "That booking link doesn't look right" });
      updates.bookingUrl = value;
    }
    if (req.body?.bookingLabel !== undefined) {
      const value = cleanOptionalField(req.body.bookingLabel, LISTING_FIELD_LIMITS.bookingLabel);
      if (value === null) return res.status(400).json({ error: "Keep the booking button's words short" });
      updates.bookingLabel = value;
    }

    // Outside the loop above for the same reason imageUrl is: that loop
    // length-checks free text, and a category is picked from a list. It
    // cannot be cleared - a listing with no category would fall out of every
    // filter in the app and show up in none of them.
    if (req.body?.category !== undefined) {
      const value = cleanCategory(req.body.category);
      if (value === null) return res.status(400).json({ error: "Invalid category" });
      updates.category = value;
    }

    // Only a URL this backend just handed out may be stored, so the field
    // can't be pointed at an arbitrary host. An empty string is the one other
    // thing accepted, and means "take my photo down" - without it a business
    // that uploaded something they regret has no way back.
    if (req.body?.imageUrl !== undefined) {
      const raw = typeof req.body.imageUrl === "string" ? req.body.imageUrl.trim() : "";
      if (raw === "") {
        updates.imageUrl = null;
      } else {
        const value = cleanPhotoUrl(raw);
        if (value === null) return res.status(400).json({ error: "Invalid imageUrl" });
        updates.imageUrl = value;
      }
    }
    // The page's other photos, as the whole list in its new order.
    if (req.body?.photos !== undefined) {
      const value = cleanPhotos(req.body.photos);
      if (value === null) {
        return res.status(400).json({ error: `Up to ${MAX_EXTRA_PHOTOS} more photos, uploaded here` });
      }
      updates.photos = value;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "No valid fields to update" });
    }

    // Every listing is read before it goes live, and that has to stay true
    // after it is edited - so any change to what residents see sends it back
    // to be read again. Not only the discount and the photo: the description
    // is where the terms of the offer go ("not on Saturdays", "over £50"), and
    // a business name is a claim of its own. An approval granted against one
    // version says nothing about the next.
    //
    // The cost is that fixing a typo takes a live listing out of the app until
    // it has been looked at. That is the price of being able to say that
    // everything residents see has been checked.
    //
    // The category is the one exception, and is left out of REVIEWED_FIELDS
    // on purpose: it is the shelf a listing is filed on, not a claim any
    // resident acts on, so correcting it neither needs reading nor should pull
    // a paying listing out of the app.
    //
    // Taking something away is the other exception: a cleared phone number
    // or a dropped offer puts nothing in front of residents that hasn't been
    // read, so it changes the card without taking it out of the app.
    const changed = REVIEWED_FIELDS.filter(
      (field) => updates[field] !== undefined && updates[field] !== existing[field],
    );
    // A photo taken off the page, or the same photos in a new order, shows
    // residents nothing that hasn't been read.
    const existingPhotos = new Set(photosOf(existing));
    const added = changed.filter((field) => {
      const value = updates[field];
      if (value === "" || value === null) return false;
      if (field === "photos") {
        return photosOf({ photos: value as string }).some((url) => !existingPhotos.has(url));
      }
      return true;
    });
    if (added.length > 0) {
      updates.approved = false;
    }

    updates.updatedAt = new Date().toISOString();

    const listing = await prisma.businessListing.update({
      where: { id: existing.id },
      data: updates,
    });

    // Any picture they just replaced, or removed, is now referenced by
    // nothing. After the update rather than before, so a failed write cannot
    // leave the row pointing at a file that has already gone.
    const kept = new Set([listing.imageUrl, ...photosOf(listing)]);
    for (const url of [existing.imageUrl, ...existingPhotos]) {
      if (url && !kept.has(url)) await deleteListingImage(url);
    }

    // Only when something residents see has changed - and listingUpdated only
    // writes to a listing that was live, since nobody else has anything to be
    // told.
    if (added.length > 0 && existing.approved) listingUpdated(listing, added);

    return res.json(ownListingView(listing));
  } catch (error) {
    return handleListingError(error, res);
  }
});

// A Stripe Checkout for a listing's subscription, from the portal or from
// the payment link. Answers the page to send the business to.
const subscriptionCheckout = async (
  listing: NonNullable<Awaited<ReturnType<typeof prisma.businessListing.findUnique>>>,
  successUrl: string,
  cancelUrl: string,
): Promise<string | null> => {
  const vatRates = vatRateIds();
  const trialEnd = freeMonthTrialEnd();
  const params: CheckoutSessionParams = {
    mode: "subscription",
    managed_payments: { enabled: false },
    // £15 a month for Premium.
    line_items: [{ price: subscriptionPrice(), quantity: 1 }],
    client_reference_id: String(listing.id),
    metadata: { listingId: String(listing.id) },
    // Copied onto the subscription so the later subscription.* webhooks can
    // find the listing without relying on the customer mapping.
    //
    // The VAT rate goes on the subscription, not on this one line item:
    // Stripe copies default_tax_rates onto every invoice it raises from it,
    // so the renewals in twelve months' time carry the same VAT as the
    // first payment without anything here running again.
    //
    // Before launch the subscription starts with a free period ending on a
    // fixed date (see launch.ts). Checkout still takes the card - it is the
    // default, and it is what lets the first real payment happen on that
    // date without the business having to come back. Should a card somehow
    // be missing when the free period ends, the subscription is cancelled
    // rather than left owing.
    subscription_data: {
      metadata: { listingId: String(listing.id) },
      ...(vatRates ? { default_tax_rates: vatRates } : {}),
      ...(trialEnd
        ? {
            trial_end: trialEnd,
            trial_settings: {
              end_behavior: { missing_payment_method: "cancel" as const },
            },
          }
        : {}),
    },
    // What a VAT invoice needs from the buyer. Stripe prints the customer's
    // name, address and VAT number on every invoice it raises from this
    // subscription, renewals included, so they are asked for once, here.
    // The address is required. The business name and VAT number sit behind
    // Stripe's own "purchasing as a business" box and stay optional: a
    // business that isn't VAT registered can't reclaim the VAT, so has no
    // use for them, and demanding a number it doesn't have would stop it
    // subscribing at all.
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    // A returning business already has a Stripe customer. Stripe refuses
    // tax ID collection for one unless Checkout may save the business name
    // onto it, and without the address too, whatever they type here would
    // be dropped and their invoices would carry the old details.
    ...(listing.stripeCustomerId
      ? {
          customer: listing.stripeCustomerId,
          customer_update: { name: "auto" as const, address: "auto" as const },
        }
      : { customer_email: listing.contactEmail }),
    success_url: successUrl,
    cancel_url: cancelUrl,
  };

  const session = await getStripe().checkout.sessions.create(params);
  return session.url;
};

app.post("/business-listings/me/checkout", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const listing = listingOf(req);
    if (!listing) return res.status(404).json({ error: NO_LISTING_ERROR });
    if (listing.active) {
      return res.status(409).json({ error: "Subscription is already active" });
    }
    if (listing.plan === "free") {
      return res.status(409).json({ error: "A free listing has nothing to pay for" });
    }

    // Back to the page they came from: writing the listing and paying for it
    // are one step, so both outcomes belong there rather than on a billing
    // page they never visited.
    const portalBase = normaliseBaseUrl(requireEnv("PORTAL_BASE_URL"));
    const url = await subscriptionCheckout(
      listing,
      `${portalBase}/listing?checkout=success`,
      `${portalBase}/listing?checkout=cancelled`,
    );
    return res.json({ url });
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.post("/business-listings/me/portal", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const listing = listingOf(req);
    if (!listing) return res.status(404).json({ error: NO_LISTING_ERROR });
    if (!listing.stripeCustomerId) {
      return res.status(409).json({ error: "No subscription to manage yet" });
    }

    // Marked so the portal knows the customer has just come back from
    // changing something, and can wait for the webhook rather than trusting a
    // read that may have raced it.
    const returnUrl = `${normaliseBaseUrl(requireEnv("PORTAL_BASE_URL"))}/listing?from=portal`;

    // Stripe's portal home only offers a small "return to" link, and after an
    // action it is easy to miss - customers were left stranded there with the
    // browser's back button as the only way out. Asking for a specific flow
    // instead sends them straight to the one thing they came to do, and
    // Stripe redirects them back itself when they finish.
    const wantsCardUpdate = req.body?.flow === "payment_method_update";

    const session = await getStripe().billingPortal.sessions.create({
      customer: listing.stripeCustomerId,
      return_url: returnUrl,
      ...(wantsCardUpdate
        ? {
            flow_data: {
              type: "payment_method_update" as const,
              after_completion: {
                type: "redirect" as const,
                redirect: { return_url: returnUrl },
              },
            },
          }
        : {}),
    });

    return res.json({ url: session.url });
  } catch (error) {
    return handleListingError(error, res);
  }
});

app.post("/business-listings/me/cancel", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const listing = listingOf(req);
    if (!listing) return res.status(404).json({ error: NO_LISTING_ERROR });
    if (!listing.stripeSubscriptionId) {
      return res.status(409).json({ error: "No subscription to cancel" });
    }

    // Stays live for the period already paid for. `active` is deliberately
    // left alone - customer.subscription.deleted is the single source of
    // truth, so cancelling here and cancelling from Stripe's own portal
    // follow identical code paths.
    const subscription = await getStripe().subscriptions.update(
      listing.stripeSubscriptionId,
      { cancel_at_period_end: true },
    );

    // Stored so the portal can still show the cancellation after a reload.
    // Taken from Stripe's response rather than assumed, so what the business
    // sees is what Stripe actually recorded.
    await prisma.businessListing.update({
      where: { id: listing.id },
      data: {
        ...subscriptionPeriod(subscription),
        updatedAt: new Date().toISOString(),
      },
    });

    return res.json({ ok: true });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// Cancelling was one-way here: undoing it meant a trip to Stripe's portal,
// which is exactly the journey that stranded people. Both signals are cleared,
// since either one alone keeps the subscription marked as ending.
app.post("/business-listings/me/resume", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const listing = listingOf(req);
    if (!listing) return res.status(404).json({ error: NO_LISTING_ERROR });
    if (!listing.stripeSubscriptionId) {
      return res.status(409).json({ error: "No subscription to restart" });
    }

    // Stripe refuses both parameters in one call - "Received both
    // cancel_at_period_end and cancel_at parameters. Please pass in only one."
    // - and which of them holds the cancellation depends on how it was made:
    // the Customer Portal sets cancel_at, while cancel_at_period_end is the
    // older signal. So clear one, then clear the other only if it survives,
    // rather than betting on which applies.
    let subscription = await getStripe().subscriptions.update(
      listing.stripeSubscriptionId,
      { cancel_at: null },
    );

    if (subscription.cancel_at_period_end) {
      subscription = await getStripe().subscriptions.update(
        listing.stripeSubscriptionId,
        { cancel_at_period_end: false },
      );
    }

    // Stored from Stripe's response rather than assumed, as the cancel route
    // does, so what the business sees is what Stripe actually recorded.
    await prisma.businessListing.update({
      where: { id: listing.id },
      data: {
        ...subscriptionPeriod(subscription),
        subscriptionStatus: subscription.status,
        active: PAID_SUBSCRIPTION_STATUSES.has(subscription.status),
        updatedAt: new Date().toISOString(),
      },
    });

    return res.json({ ok: true });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// Somewhere to upload one photo to: a short-lived address to PUT the file
// to, and the public URL it will have, which the portal PATCHes back once
// the upload succeeds - so a failed upload can't leave a broken image showing
// in the app. null for a file type that isn't allowed.
const photoUploadUrl = async (
  listingId: number,
  contentType: unknown,
): Promise<{ uploadUrl: string; imageUrl: string } | null> => {
  const extension = typeof contentType === "string" ? ALLOWED_IMAGE_TYPES.get(contentType) : undefined;
  if (!extension) return null;

  const key = `listings/${listingId}-${Date.now()}-${randomBytes(3).toString("hex")}.${extension}`;
  const uploadUrl = await getSignedUrl(
    getR2(),
    new PutObjectCommand({
      Bucket: requireEnv("R2_BUCKET_NAME"),
      Key: key,
      ContentType: contentType as string,
    }),
    { expiresIn: 300 },
  );
  const imageUrl = `${normaliseBaseUrl(requireEnv("R2_PUBLIC_URL"))}/${key}`;
  return { uploadUrl, imageUrl };
};

app.post("/business-listings/me/image-upload-url", requireBusinessAuth, async (req: Request, res: Response) => {
  try {
    const listing = listingOf(req);
    if (!listing) return res.status(404).json({ error: NO_LISTING_ERROR });

    const upload = await photoUploadUrl(listing.id, req.body?.contentType);
    if (!upload) return res.status(400).json({ error: "Unsupported contentType" });
    return res.json(upload);
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Local Offers: Stripe webhook ──────────────────────────────────────────────

// Authenticated by Stripe's own signature rather than ADMIN_TOKEN. The raw
// body it needs is preserved by the express.raw mount above express.json().
app.post("/stripe/webhook", async (req: Request, res: Response) => {
  try {
    const signature = req.get("stripe-signature");
    if (!signature) return res.status(400).json({ error: "Missing signature" });

    let event: Stripe.Event;
    try {
      event = getStripe().webhooks.constructEvent(
        req.body as Buffer,
        signature,
        requireEnv("STRIPE_WEBHOOK_SECRET"),
      );
    } catch (error) {
      if (error instanceof MissingConfigError) throw error;
      console.error(
        "Stripe signature verification failed:",
        error instanceof Error ? error.message : error,
      );
      return res.status(400).json({ error: "Invalid signature" });
    }

    const now = new Date().toISOString();

    // Logged because delivery is the hard part to see from the outside: an
    // event Stripe records is not necessarily an event Stripe sends, and
    // without this the two are indistinguishable from the server.
    console.log(`Stripe webhook received: ${event.type}`);

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;

        const listingId = Number(
          session.client_reference_id ?? session.metadata?.listingId,
        );
        if (!Number.isInteger(listingId)) {
          console.error("checkout.session.completed without a listing id");
          break;
        }

        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : (session.subscription?.id ?? null);
        const customerId =
          typeof session.customer === "string"
            ? session.customer
            : (session.customer?.id ?? null);

        let subscriptionStatus = "incomplete";
        let period: ReturnType<typeof subscriptionPeriod> = {
          cancelAtPeriodEnd: false,
          currentPeriodEnd: null,
        };
        // When the free month ends, if this subscription started with one -
        // the welcome email has to say when the first payment is, rather than
        // thanking them for a payment that hasn't happened.
        let freeUntil: Date | null = null;
        let stripePriceId: string | null = null;
        if (subscriptionId) {
          const subscription =
            await getStripe().subscriptions.retrieve(subscriptionId);
          subscriptionStatus = subscription.status;
          stripePriceId = subscription.items.data[0]?.price?.id ?? null;
          period = subscriptionPeriod(subscription);
          if (subscription.status === "trialing" && subscription.trial_end) {
            freeUntil = new Date(subscription.trial_end * 1000);
          }
        }

        // A free listing paying - from its payment link, most often - is
        // upgrading to Premium.
        const before = await prisma.businessListing.findUnique({ where: { id: listingId } });
        const upgradedPlan: ListingPlan | null = before?.plan === "free" ? "premium" : null;

        const checkoutUpdate = await prisma.businessListing.updateMany({
          where: { id: listingId },
          data: {
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscriptionId,
            stripePriceId,
            ...(upgradedPlan ? { plan: upgradedPlan } : {}),
            subscriptionStatus,
            active: PAID_SUBSCRIPTION_STATUSES.has(subscriptionStatus),
            ...period,
            updatedAt: now,
          },
        });
        if (checkoutUpdate.count === 0) {
          console.error(
            `checkout.session.completed matched no listing (listingId ${listingId})`,
          );
        }

        // checkout.session.completed fires once per successful checkout, so
        // it's the one place a "someone subscribed" note can be sent without
        // repeating it on every later subscription.updated event.
        const paid = await prisma.businessListing.findUnique({
          where: { id: listingId },
        });
        if (paid) subscriptionStarted(paid, paid.approved, freeUntil, `stripe/${event.id}`);
        break;
      }

      // Stripe sends this three days before a free period ends. The first
      // payment is about to be taken, and a business must not pay for a month
      // its discount can't be seen - so if it still hasn't been approved, the
      // owner is told while there is time to approve it, or to remove it,
      // which cancels the subscription before anything is charged.
      //
      // Needs customer.subscription.trial_will_end in the webhook's event
      // list. Without it nothing arrives and nothing complains.
      case "customer.subscription.trial_will_end": {
        const subscription = event.data.object;
        const listingId = Number(subscription.metadata?.listingId);
        const listing = await prisma.businessListing.findFirst({
          where: Number.isInteger(listingId)
            ? { id: listingId }
            : { stripeSubscriptionId: subscription.id },
        });
        if (!listing) {
          console.error(
            `trial_will_end matched no listing (subscription ${subscription.id})`,
          );
          break;
        }

        // Ending anyway, so nothing will be charged and nothing needs doing.
        const ending =
          subscription.cancel_at_period_end || subscription.cancel_at !== null;
        if (!listing.approved && !ending && subscription.trial_end) {
          freeMonthEndingUnapproved(
            listing,
            new Date(subscription.trial_end * 1000),
            `stripe/${event.id}`,
          );
        }
        break;
      }

      // Every payment that actually leaves their bank, first and last. The
      // subscription.* events fire on status changes, which is not the same
      // thing: a renewal that goes through changes no status at all.
      case "invoice.paid": {
        const invoice = event.data.object;

        // A £0 invoice is not a payment. Stripe raises them for trials and
        // for periods a credit covers in full, and a receipt for nothing
        // would be worse than silence.
        if (!invoice.amount_paid) break;

        // parent.subscription_details is where the subscription lives in the
        // current API. Falling back to the customer covers an invoice raised
        // outside a subscription, which should not happen here but costs one
        // line to survive.
        const parentSubscription = invoice.parent?.subscription_details?.subscription;
        const subscriptionId =
          typeof parentSubscription === "string"
            ? parentSubscription
            : (parentSubscription?.id ?? null);
        const customerId =
          typeof invoice.customer === "string"
            ? invoice.customer
            : (invoice.customer?.id ?? null);

        const listing = subscriptionId
          ? await prisma.businessListing.findFirst({
              where: { stripeSubscriptionId: subscriptionId },
            })
          : customerId
            ? await prisma.businessListing.findFirst({
                where: { stripeCustomerId: customerId },
              })
            : null;

        if (!listing) {
          console.error(
            `invoice.paid matched no listing (invoice ${invoice.id}, ` +
              `subscription ${subscriptionId ?? "none"}, customer ${customerId ?? "none"})`,
          );
          break;
        }

        // total_taxes is every tax line on the invoice. Summed rather than
        // taking the first, so a future second rate cannot silently vanish
        // from the "plus £x VAT" line.
        const tax = (invoice.total_taxes ?? []).reduce((sum, line) => sum + line.amount, 0);

        invoicePaid(listing, {
          total: invoice.amount_paid,
          tax,
          currency: invoice.currency,
          url: invoice.hosted_invoice_url ?? null,
          first: invoice.billing_reason === "subscription_create",
        }, `stripe/${event.id}`);
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        const listingId = Number(subscription.metadata?.listingId);
        const deleted = event.type === "customer.subscription.deleted";

        // updateMany rather than update: a webhook for a listing that no
        // longer exists must not throw, or Stripe retries it indefinitely.
        // The plan is left alone: a listing whose subscription ends shows as
        // free by itself (it is no longer `active`), keeping its words,
        // photos and offer for if it comes back.
        const priceId = deleted ? null : (subscription.items.data[0]?.price?.id ?? null);

        const subscriptionUpdate = await prisma.businessListing.updateMany({
          where: Number.isInteger(listingId)
            ? { id: listingId }
            : { stripeSubscriptionId: subscription.id },
          data: {
            ...(priceId ? { stripePriceId: priceId } : {}),
            subscriptionStatus: deleted ? "canceled" : subscription.status,
            active: !deleted && PAID_SUBSCRIPTION_STATUSES.has(subscription.status),
            // Covers a cancellation made from Stripe's own portal as well as
            // ours. Once deleted there is nothing pending any more.
            ...(deleted
              ? { cancelAtPeriodEnd: false, currentPeriodEnd: null }
              : subscriptionPeriod(subscription)),
            updatedAt: now,
          },
        });
        // updateMany reports no error when it matches nothing, so a
        // subscription whose metadata points at a listing that no longer
        // exists would otherwise fail completely silently.
        if (subscriptionUpdate.count === 0) {
          console.error(
            `${event.type} matched no listing (subscription ${subscription.id}, ` +
              `metadata listingId ${subscription.metadata?.listingId ?? "none"})`,
          );
        } else {
          // Both cancellation signals logged, since which one Stripe uses
          // depends on how the cancellation was made.
          console.log(
            `${event.type} applied: status ${subscription.status}, ` +
              `cancel_at_period_end ${subscription.cancel_at_period_end}, ` +
              `cancel_at ${subscription.cancel_at ?? "null"}`,
          );
        }
        break;
      }

      default:
        break;
    }

    return res.json({ received: true });
  } catch (error) {
    return handleListingError(error, res);
  }
});

// ── Bin Notifications ─────────────────────────────────────────────────────────

const BIN_NAME_MAP: { keyword: string; label: string }[] = [
  { keyword: "blue", label: "blue bin" },
  { keyword: "green", label: "green bin" },
  { keyword: "black", label: "black bin" },
  { keyword: "food", label: "food waste bin" },
];

const friendlyBinNames = (jobNames: string[]): string => {
  const matched = BIN_NAME_MAP.filter(({ keyword }) =>
    jobNames.some((name) => name.toLowerCase().includes(keyword)),
  ).map(({ label }) => label);
  if (matched.length === 0) return "bins";
  if (matched.length === 1) return matched[0];
  const last = matched[matched.length - 1];
  return `${matched.slice(0, -1).join(", ")} and ${last}`;
};

const getUKDateString = (date: Date): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const BIN_NOTIFICATION_DATE_KEY = "lastBinNotificationDate";

// In-memory fallback used when the durable AppMeta store isn't available
// (e.g. the migration hasn't been applied yet). This mirrors the original
// behaviour so bin reminders keep working regardless.
let lastBinNotificationDateMemory: string | null = null;

// Reads the last date bin reminders were sent, preferring the durable AppMeta
// row and falling back to the in-memory value if the table isn't available.
const getLastBinNotificationDate = async (): Promise<string | null> => {
  try {
    const row = await prisma.appMeta.findUnique({
      where: { key: BIN_NOTIFICATION_DATE_KEY },
    });
    return row?.value ?? null;
  } catch (error) {
    console.warn(
      "AppMeta unavailable - using in-memory bin dedupe:",
      error instanceof Error ? error.message : error,
    );
    return lastBinNotificationDateMemory;
  }
};

// Records the last date bin reminders were sent. Always updates the in-memory
// fallback, and additionally persists to AppMeta when that table exists.
const setLastBinNotificationDate = async (date: string): Promise<void> => {
  lastBinNotificationDateMemory = date;
  try {
    await prisma.appMeta.upsert({
      where: { key: BIN_NOTIFICATION_DATE_KEY },
      update: { value: date },
      create: { key: BIN_NOTIFICATION_DATE_KEY, value: date },
    });
  } catch {
    // In-memory fallback already set above; durable write can catch up later.
  }
};

const checkBinNotifications = async (): Promise<void> => {
  const ukHour = parseInt(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      timeZone: "Europe/London",
    }).format(new Date()),
    10,
  );
  if (ukHour !== 18) return;

  const todayUK = getUKDateString(new Date());
  // Set before sending so a crash/redeploy mid-send can't re-send today's
  // reminder. Falls back to in-memory dedupe if AppMeta isn't available.
  const lastSent = await getLastBinNotificationDate();
  if (lastSent === todayUK) return;
  await setLastBinNotificationDate(todayUK);

  console.log(
    `[${new Date().toISOString()}] Running 6pm bin notification check...`,
  );

  try {
    const subscriptions = await prisma.binSubscription.findMany();
    if (subscriptions.length === 0) {
      console.log("No bin subscriptions - skipping.");
      return;
    }

    const uprnMap = new Map<string, string[]>();
    for (const sub of subscriptions) {
      const existing = uprnMap.get(sub.uprn) ?? [];
      existing.push(sub.token);
      uprnMap.set(sub.uprn, existing);
    }

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowUK = getUKDateString(tomorrow);

    const invalidBinTokens: string[] = [];

    for (const [uprn, tokens] of uprnMap) {
      try {
        const response = await fetch(
          `https://www.warrington.gov.uk/bin-collections/get-jobs/${uprn}`,
          { headers: { Referer: "https://www.warrington.gov.uk/" } },
        );
        if (!response.ok) {
          console.error(`Bin API error for UPRN ${uprn}: ${response.status}`);
          continue;
        }
        const data = await response.json();
        const schedule: { Name: string; ScheduledStart: string }[] =
          data?.schedule ?? [];
        // Green bin jobs out of season are listed but never collected.
        const tomorrowCollections = schedule.filter(
          (job) =>
            getUKDateString(new Date(job.ScheduledStart)) === tomorrowUK &&
            (!isGreenBinJob(job.Name ?? "") || isGreenBinSeason(tomorrowUK)),
        );
        if (tomorrowCollections.length === 0) continue;

        const binNames = friendlyBinNames(
          tomorrowCollections.map((j) => j.Name),
        );
        const body = `Put out your ${binNames} tonight`;
        const messages = tokens.map((token) => ({
          to: token,
          sound: "default",
          title: "🚛 Bin collection tomorrow",
          body,
        }));

        const { invalidTokens, sent } = await sendExpoPush(messages);
        invalidBinTokens.push(...invalidTokens);
        console.log(
          `Bin notification sent for UPRN ${uprn}: "${body}" to ${sent}/${tokens.length} device(s)`,
        );
      } catch (error) {
        console.error(`Bin notification error for UPRN ${uprn}:`, error);
      }
    }

    await pruneInvalidTokens("bin", invalidBinTokens);
  } catch (error) {
    console.error("checkBinNotifications error:", error);
  }
};

// ── The one nudge ────────────────────────────────────────────────────────────

const REMINDER_AFTER_MS = 24 * 60 * 60 * 1000;
// Hourly. The gap is the resolution, not the delay: a discount written at
// 10:00 is nudged somewhere between 24 and 25 hours later, which is what
// "the next day" means to the person reading it.
const REMINDER_SWEEP_MS = 60 * 60 * 1000;

// A discount saved and then left. Written but never paid for is the one state
// where someone has done all the work and none of it counts, and nothing
// tells them so unless they come back and look.
//
// `stripeSubscriptionId: null` rather than just `active: false`: a lapsed
// business has an id, and telling someone who paid for months to "start your
// subscription" gets the story wrong. Their case is the portal's to explain.
//
// Never throws. This runs on a timer inside the same process as the weather,
// bins, fuel and bridge alerts, and a database blip at 3am must cost a
// reminder, not the village's bin notifications.
const remindUnpaidListings = async (): Promise<void> => {
  try {
    const cutoff = new Date(Date.now() - REMINDER_AFTER_MS).toISOString();
    const stale = await prisma.businessListing.findMany({
      // Only a business that chose a paid tier itself and then stopped
      // before paying. A free listing has nothing to pay, and one the owner
      // set up (no account) is a conversation he is already having.
      where: {
        active: false,
        complimentary: false,
        plan: { not: "free" },
        clerkUserId: { not: null },
        stripeSubscriptionId: null,
        createdAt: { lte: cutoff },
      },
    });
    if (stale.length === 0) return;

    // Read in one go rather than per listing: the sweep runs hourly and this
    // is almost always "all of them, still reminded".
    const already = new Set(
      (
        await prisma.remindedListing.findMany({
          where: { listingId: { in: stale.map((listing) => listing.id) } },
          select: { listingId: true },
        })
      ).map((row) => row.listingId),
    );

    for (const listing of stale) {
      if (already.has(listing.id)) continue;

      // The insert is the lock, exactly as the welcome email uses. Written
      // before sending: a crash between the two costs one reminder, where
      // the other order would send it again on every sweep for ever.
      try {
        await prisma.remindedListing.create({
          data: { listingId: listing.id, remindedAt: new Date().toISOString() },
        });
      } catch {
        continue;
      }

      console.log(
        `Reminding ${listing.businessName} (listing ${listing.id}) that they have not subscribed`,
      );
      subscriptionReminder(listing);
    }
  } catch (error) {
    console.error(
      "Unpaid-listing reminder sweep failed:",
      error instanceof Error ? error.message : error,
    );
  }
};

// ─────────────────────────────────────────────────────────────────────────────

void syncLatestBridgeAlert();
void syncFuelPrices();
void syncWeather();
void syncAppVersion();

setInterval(
  () => {
    void syncLatestBridgeAlert();
  },
  2 * 60 * 1000,
);

setInterval(() => {
  void syncFuelPrices();
}, FUEL_PRICES_REFRESH_MS);

setInterval(() => {
  void syncWeather();
}, WEATHER_REFRESH_MS);

setInterval(() => {
  void syncAppVersion();
}, APP_VERSION_REFRESH_MS);

// Daily: practices change their status rarely, and nhs.uk's terms ask for
// data copied from it to be refreshed every 24 hours. Loads the saved list
// first, so a redeploy neither 503s nor reads nhs.uk again early.
startNhsDentists(prisma);

void checkBinNotifications();
setInterval(() => {
  void checkBinNotifications();
}, 60 * 1000);

// Not run at boot. A redeploy would otherwise sweep immediately, which is
// harmless - the table stops anything being sent twice - but it means the
// first thing a deploy does is send mail, and a deploy should be a quiet
// event. The first sweep is an hour in.
setInterval(() => {
  void remindUnpaidListings();
}, REMINDER_SWEEP_MS);

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
