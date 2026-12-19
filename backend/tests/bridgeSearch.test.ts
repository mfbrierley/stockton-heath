import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { bridgeSearchConfig, searchBridgePosts } from "../src/bridgeSearch";

const env = process.env;
const originalFetch = globalThis.fetch;
afterEach(() => {
  process.env = env;
  globalThis.fetch = originalFetch;
});

test("no configuration keeps polling disabled", () => {
  process.env = { BLIPBIRD_API_KEY: " " };
  assert.equal(bridgeSearchConfig(), null);
});

test("the council search resumes one second after the last stored alert", async () => {
  process.env = { BLIPBIRD_API_KEY: " new ", TWITTERAPI_IO_API_KEY: "old" };
  const post = { id: "4", text: "A50 Swingbridge will close", createdAt: "2026-11-01T12:00:00Z" };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin + url.pathname, "https://api.blipbird.com/twitter/tweet/advanced_search");
    assert.equal(url.searchParams.get("query"), "Swingbridge from:trafficwarr -test since_time:101");
    assert.equal(url.searchParams.get("queryType"), "Latest");
    assert.equal(new Headers(init?.headers).get("x-api-key"), "new");
    assert.equal(init?.redirect, "error");
    return Response.json({ tweets: [post] });
  };
  const result = await searchBridgePosts(bridgeSearchConfig()!, "trafficwarr", new Date(100900));
  assert.deepEqual(result.tweets, [post]);
});

test("an empty initial search is valid but an API error is not", async () => {
  process.env = { BLIPBIRD_API_KEY: "new" };
  const config = bridgeSearchConfig()!;
  globalThis.fetch = async () => Response.json({ tweets: [] });
  const result = await searchBridgePosts(config, "trafficwarr");
  assert.equal(result.query, "Swingbridge from:trafficwarr -test");
  assert.deepEqual(result.tweets, []);
  globalThis.fetch = async () => Response.json({ status: "error" });
  await assert.rejects(searchBridgePosts(config, "trafficwarr"), /Invalid/);
});

test("a retired key cannot be forwarded to the new host", async () => {
  process.env = { TWITTERAPI_IO_API_KEY: "old" };
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(String(input)).host, "api.twitterapi.io");
    assert.equal(new Headers(init?.headers).get("x-api-key"), "old");
    return new Response(null, { status: 410 });
  };
  await assert.rejects(searchBridgePosts(bridgeSearchConfig()!, "trafficwarr"), /410/);
});
