import { bridgeAlertsFailing, bridgeAlertsRecovered } from "./email";

// The council's swing bridge posts, read from X's own API.
//
// Until 19 December 2026 these came through twitterapi.io, which closed for
// good that day. Every check after that failed, and only the server log said
// so: residents missed the 22 December closure before anyone noticed. Hence
// X itself rather than another reseller, and the email to the owner below.
//
// X charges per post returned ($0.005), so a check that finds nothing new
// costs nothing, and the council posts about ten times a month.

// @trafficwarr. The account's number rather than its name, because X's
// timeline endpoint takes only the number (and it survives a rename).
// https://x.com/i/user/2578558693 opens the account.
const TRAFFICWARR_USER_ID = "2578558693";

const TIMELINE_URL = `https://api.x.com/2/users/${TRAFFICWARR_USER_ID}/tweets`;

const REQUEST_TIMEOUT_MS = 20_000;

export type BridgePost = {
  tweetId: string;
  tweetText: string;
  postedAt: string;
};

type TimelineResponse = {
  data?: { id: string; text: string; created_at: string }[];
  errors?: { title?: string; detail?: string }[];
  meta?: { newest_id?: string };
};

// "2026-12-22T14:12:09.000Z" as "Tue Dec 22 14:12:09 +0000 2026": the format
// every stored alert has, and the only one the app knows how to read
// (parseTwitterDate), including copies already on people's phones.
const twitterDate = (iso: string): string => {
  const [weekday, day, month, year, time] = new Date(iso)
    .toUTCString()
    .replace(",", "")
    .split(" ");
  return `${weekday} ${month} ${day} ${time} +0000 ${year}`;
};

// "Swingbridge" is the one word both of the council's formats share: the
// posts used to open "Swingbridge Alert:", and since October 2026 read "A50
// Knutsford Road Swingbridge will close to traffic in about 25 minutes...".
// The "This is a test, please ignore" posts it sends before a change are
// left out.
const isClosurePost = (text: string): boolean =>
  /swingbridge/i.test(text) && !/\btest\b/i.test(text);

/**
 * Closure posts newer than `sinceId`, oldest first, and the newest post of
 * any kind, so the next check needn't be sent (and charged for) the same
 * ones again. Throws if X can't be read.
 */
export const fetchBridgePosts = async (
  sinceId: string | null,
): Promise<{ posts: BridgePost[]; newestId: string | null }> => {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) throw new Error("X_BEARER_TOKEN is not set");

  const params = new URLSearchParams({
    "tweet.fields": "created_at",
    exclude: "replies,retweets",
    // Up to 100, so a check after a long gap still picks up everything.
    max_results: sinceId ? "100" : "5",
  });
  if (sinceId) params.set("since_id", sinceId);

  const response = await fetch(`${TIMELINE_URL}?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "(unreadable)");
    throw new Error(`X API answered ${response.status}: ${body.slice(0, 500)}`);
  }

  const result = (await response.json()) as TimelineResponse;

  // X answers 200 with only `errors` when it can't show the account (renamed
  // away, suspended, made private). Taken as "nothing new", that would be
  // another silent failure.
  if (!result.data && result.errors?.length) {
    const { title, detail } = result.errors[0];
    throw new Error(`X API could not read the account: ${detail ?? title}`);
  }

  const posts = (result.data ?? [])
    .filter((post) => isClosurePost(post.text))
    .map((post) => ({
      tweetId: post.id,
      tweetText: post.text,
      postedAt: twitterDate(post.created_at),
    }))
    .reverse();

  return { posts, newestId: result.meta?.newest_id ?? null };
};

// ── Telling the owner when checks fail ────────────────────────────────────────

// Fifteen checks is half an hour: long enough to ride out a blip at X's end,
// short enough to hear about it the same day.
const FAILURES_BEFORE_EMAIL = 15;

let failures = 0;
let ownerTold = false;

export const bridgeCheckFailed = (error: unknown): void => {
  failures++;
  if (failures < FAILURES_BEFORE_EMAIL || ownerTold) return;
  ownerTold = true;
  bridgeAlertsFailing(error instanceof Error ? error.message : String(error));
};

export const bridgeCheckWorked = (): void => {
  failures = 0;
  if (!ownerTold) return;
  ownerTold = false;
  bridgeAlertsRecovered();
};
