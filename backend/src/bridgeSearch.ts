type SearchConfig = { host: string; key: string };
type BridgePost = { id: string; text: string; createdAt: string };

export function bridgeSearchConfig(): SearchConfig | null {
  const key = process.env.BLIPBIRD_API_KEY?.trim();
  if (key) return { host: "api.blipbird.com", key };
  const legacy = process.env.TWITTERAPI_IO_API_KEY?.trim();
  return legacy ? { host: "api.twitterapi.io", key: legacy } : null;
}

export async function searchBridgePosts(
  config: SearchConfig,
  userName: string,
  lastPostedAt?: string | Date,
): Promise<{ tweets: BridgePost[]; query: string }> {
  // Matches the one word both formats share. The council's posts used to
  // open "Swingbridge Alert:"; since October 2026 they read "A50 Knutsford
  // Road Swingbridge will close to traffic in about 25 minutes...", and the
  // old exact-phrase search silently found nothing. -test drops the
  // "This is a test, please ignore" posts the council sends before a change.
  let query = `Swingbridge from:${userName} -test`;

  if (lastPostedAt) {
    const sinceTime =
      Math.floor(new Date(lastPostedAt).getTime() / 1000) + 1;
    query += ` since_time:${sinceTime}`;
  }

  const params = new URLSearchParams({ query, queryType: "Latest" });
  const response = await fetch(
    `https://${config.host}/twitter/tweet/advanced_search?${params}`,
    { headers: { "x-api-key": config.key }, redirect: "error" },
  );
  if (!response.ok) {
    throw new Error(`Bridge search on ${config.host} failed (HTTP ${response.status})`);
  }

  const data = await response.json();
  if (data?.status === "error" || !Array.isArray(data?.tweets)) {
    throw new Error("Invalid bridge search response");
  }
  return { tweets: data.tweets, query };
}
