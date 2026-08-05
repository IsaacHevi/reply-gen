#!/usr/bin/env node
"use strict";

/**
 * harvest.js — pull high-performing replies from twitterapi.io for the accounts
 * in a Twitter/X list, and write them to harvest.csv sorted by likes.
 *
 * Feeds lib/examples.ts. Read-only: this script never posts.
 *
 *   node harvest.js
 *   node harvest.js --max-members=5     # spend guard, try a few accounts first
 *   node harvest.js --no-parents        # skip parent lookups (3 columns go blank)
 *
 * Endpoint parameters verified against https://docs.twitterapi.io
 * (api-reference/openapi.json, fetched 2026-08-05).
 */

const fs = require("node:fs");
const path = require("node:path");

// A standalone script does not inherit Next.js env loading, so point dotenv at
// the file explicitly rather than relying on cwd.
require("dotenv").config({ path: path.resolve(__dirname, ".env.local") });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const API_KEY = process.env.TWITTERAPI_KEY;
const BASE_URL = "https://api.twitterapi.io";

const LIST_ID = "2080965491783250357";
const MIN_FAVES = 1000;
const SINCE_ISO = "2026-07-01T00:00:00Z";
const MAX_RESULTS_PER_MEMBER = 100;

/**
 * Required by the API. Keep this on "Latest": min_faves already does the
 * quality filtering, and "Top" is personalised and curated, whereas "Latest"
 * is an unbiased chronological sample. Better data for analysis.
 */
const QUERY_TYPE = "Latest";

// ---------------------------------------------------------------------------
// Category map — EDIT THIS
// ---------------------------------------------------------------------------

/**
 * Which of the app's four categories each list member belongs to, so rows can
 * be split for analysis. Keys are handles (case-insensitive, @ optional);
 * values are one of: football | celebrity | viral | news.
 *
 * Pre-filled with the 20 members of the list as of 2026-08-05. Anything left
 * as "" is reported at startup and lands in the CSV as "uncategorized" — the
 * blanks below are genuine judgement calls, not oversights.
 */
const MEMBER_CATEGORIES = {
  // --- Football (soccer) ---------------------------------------------------
  FabrizioRomano: "football",
  ESPNFC: "football",
  SkySportsPL: "football",
  goal: "football",
  brfootball: "football",
  David_Ornstein: "football",
  SkyFootball: "football",

  // --- Breaking news -------------------------------------------------------
  BBCBreaking: "news",
  BBCWorld: "news",
  BBCNews: "news",

  // --- Viral & random ------------------------------------------------------
  HumansNoContext: "viral",
  PicturesFoIder: "viral",
  kirawontmiss: "viral",
  ayeejuju: "viral",
  Bornakang: "viral",

  // --- Celebrity / entertainment -------------------------------------------
  // Bio reads "Hip-Hop/Viral News" — sits on the celebrity/viral line.
  DailyLoud: "celebrity",
  // Added via EXTRA_ACCOUNTS below, not present in the X list itself.
  PopBase: "celebrity",
  PopCrave: "celebrity",
  CultureCrave: "celebrity",
  TMZ: "celebrity",

  // --- Resolved ------------------------------------------------------------
  elonmusk: "news",
  BBCSport: "football",
  stats_feed: "viral",
  // US sports (NFL/NBA) is a different reply culture, so it gets its own tag
  // rather than polluting `football`. Set to "skip" to stop harvesting it.
  espn: "us_sports",
};

/**
 * Handles harvested alongside the list members. The X list is only a source of
 * handles, so accounts can be added here without modifying the list itself —
 * which would require an X login and a residential proxy.
 */
const EXTRA_ACCOUNTS = ["PopBase", "PopCrave", "CultureCrave", "TMZ"];

/** A member whose category is "skip" is not harvested at all. */
const SKIP_CATEGORY = "skip";

const DEFAULT_CATEGORY = "uncategorized";

/** Normalised once so lookups tolerate case and a leading @. */
const CATEGORY_LOOKUP = new Map(
  Object.entries(MEMBER_CATEGORIES).map(([handle, category]) => [
    handle.toLowerCase().replace(/^@/, ""),
    category,
  ]),
);

function categoryFor(userName) {
  const hit = CATEGORY_LOOKUP.get(String(userName).toLowerCase().replace(/^@/, ""));
  return hit || DEFAULT_CATEGORY;
}

/** Documented rate ceiling is 200 QPS; this is deliberately far under it. */
const REQUEST_DELAY_MS = 120;
const MAX_RETRIES = 6;
const PARENT_BATCH_SIZE = 50;

const OUTPUT_FILE = path.resolve(__dirname, "harvest.csv");

const CSV_HEADER = [
  "reply_text",
  "likes",
  "retweets",
  "views",
  "author_handle",
  "author_followers",
  "has_media",
  "media_type",
  "minutes_to_reply",
  "parent_text",
  "parent_account",
  "parent_followers",
  "category",
];

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const argValue = (name) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const maxMembersArg = argValue("max-members");
const MAX_MEMBERS = maxMembersArg ? Number(maxMembersArg) : Infinity;
const FETCH_PARENTS = !args.includes("--no-parents");

if (args.includes("--help") || args.includes("-h")) {
  console.log(
    [
      "Usage: node harvest.js [options]",
      "",
      "  --max-members=N   Only process the first N list members (spend guard)",
      "  --no-parents      Skip parent-tweet lookups; parent_text,",
      "                    parent_account and minutes_to_reply will be blank",
      "  -h, --help        Show this",
    ].join("\n"),
  );
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Spend counters
// ---------------------------------------------------------------------------

const stats = {
  requests: 0,
  retries: 0,
  rateLimitHits: 0,
  tweetsReturned: 0, // every tweet object the API handed back, incl. parents
  membersReturned: 0,
  parentsFetched: 0,
};

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET with exponential backoff on 429 and 5xx. Honours Retry-After when the
 * server sends it, otherwise backs off exponentially with jitter.
 */
async function apiGet(endpoint, params) {
  const url = new URL(endpoint, BASE_URL);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }

  let attempt = 0;
  for (;;) {
    stats.requests += 1;
    let response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: { "X-API-Key": API_KEY, Accept: "application/json" },
      });
    } catch (networkError) {
      if (attempt >= MAX_RETRIES) throw networkError;
      const wait = backoffMs(attempt);
      console.warn(`      network error (${networkError.message}); retrying in ${wait}ms`);
      attempt += 1;
      stats.retries += 1;
      await sleep(wait);
      continue;
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt >= MAX_RETRIES) {
        throw new Error(`${endpoint} failed with HTTP ${response.status} after ${MAX_RETRIES} retries`);
      }
      if (response.status === 429) stats.rateLimitHits += 1;
      const retryAfter = Number(response.headers.get("retry-after"));
      const wait = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : backoffMs(attempt);
      console.warn(`      HTTP ${response.status}; backing off ${wait}ms`);
      attempt += 1;
      stats.retries += 1;
      await sleep(wait);
      continue;
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`${endpoint} failed: HTTP ${response.status} ${body.slice(0, 300)}`);
    }

    await sleep(REQUEST_DELAY_MS);
    return response.json();
  }
}

function backoffMs(attempt) {
  return Math.round(1000 * 2 ** attempt + Math.random() * 500);
}

// ---------------------------------------------------------------------------
// Step 1 — list members
// ---------------------------------------------------------------------------

async function fetchListMembers() {
  const members = [];
  let cursor = "";
  let page = 0;

  for (;;) {
    page += 1;
    const data = await apiGet("/twitter/list/members", { list_id: LIST_ID, cursor });
    const batch = Array.isArray(data.members) ? data.members : [];
    stats.membersReturned += batch.length;

    for (const m of batch) {
      if (!m || !m.userName) continue;
      members.push({ userName: m.userName, followers: Number(m.followers) || 0 });
    }

    console.log(`  page ${page}: +${batch.length} members (${members.length} total)`);

    if (!data.has_next_page || !data.next_cursor) break;
    // Guard against a server that keeps saying has_next_page while returning
    // nothing — otherwise this loops forever, billing a request each time.
    if (batch.length === 0) break;
    if (data.next_cursor === cursor) break;
    cursor = data.next_cursor;
  }

  return members;
}

/** Look up a single account so EXTRA_ACCOUNTS get follower counts too. */
async function fetchUserInfo(userName) {
  const data = await apiGet("/twitter/user/info", { userName });
  const user = data?.data;
  if (!user || !user.userName) return null;
  return { userName: user.userName, followers: Number(user.followers) || 0 };
}

// ---------------------------------------------------------------------------
// Step 2 — advanced search
// ---------------------------------------------------------------------------

const SINCE_UNIX = Math.floor(Date.parse(SINCE_ISO) / 1000);

function buildQuery(userName) {
  // `since_time` with a unix timestamp is the form documented for this API.
  // Plain-Twitter `since:2026-07-01` is the alternative if this ever misbehaves.
  return `to:${userName} min_faves:${MIN_FAVES} since_time:${SINCE_UNIX}`;
}

async function searchRepliesTo(userName) {
  const tweets = [];
  let cursor = "";

  for (;;) {
    const data = await apiGet("/twitter/tweet/advanced_search", {
      query: buildQuery(userName),
      queryType: QUERY_TYPE,
      cursor,
    });

    const batch = Array.isArray(data.tweets) ? data.tweets : [];
    stats.tweetsReturned += batch.length;
    tweets.push(...batch);

    if (tweets.length >= MAX_RESULTS_PER_MEMBER) break;
    if (!data.has_next_page || !data.next_cursor) break;
    if (batch.length === 0) break; // defensive: cursor set but nothing returned
    if (data.next_cursor === cursor) break; // cursor not advancing
    cursor = data.next_cursor;
  }

  return tweets.slice(0, MAX_RESULTS_PER_MEMBER);
}

// ---------------------------------------------------------------------------
// Step 2b — parent tweets (for parent text / account / reply delay)
// ---------------------------------------------------------------------------

/**
 * advanced_search returns inReplyToId but not the parent's text or timestamp,
 * so the parents have to be fetched separately. Batched and deduped — these
 * count toward the tweet spend.
 */
async function fetchParents(ids) {
  const parents = new Map();
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return parents;

  for (let i = 0; i < unique.length; i += PARENT_BATCH_SIZE) {
    const chunk = unique.slice(i, i + PARENT_BATCH_SIZE);
    const data = await apiGet("/twitter/tweets", { tweet_ids: chunk.join(",") });
    const batch = Array.isArray(data.tweets) ? data.tweets : [];
    stats.tweetsReturned += batch.length;
    stats.parentsFetched += batch.length;

    for (const t of batch) {
      if (t && t.id) parents.set(String(t.id), t);
    }
    console.log(
      `  parents ${Math.min(i + PARENT_BATCH_SIZE, unique.length)}/${unique.length}`,
    );
  }

  return parents;
}

// ---------------------------------------------------------------------------
// Field extraction
// ---------------------------------------------------------------------------

/**
 * The documented Tweet schema has NO media/extendedEntities field, so this is
 * best-effort across the shapes the API might actually return. If nothing ever
 * matches, main() prints a warning rather than quietly emitting `false`.
 */
let mediaContainerSeen = false;

function detectMedia(tweet) {
  const candidates = [
    tweet?.extendedEntities?.media,
    tweet?.extended_entities?.media,
    tweet?.entities?.media,
    tweet?.media,
  ];

  for (const bucket of candidates) {
    if (Array.isArray(bucket) && bucket.length > 0) {
      mediaContainerSeen = true;
      const types = [...new Set(bucket.map((m) => m?.type).filter(Boolean))];
      return { hasMedia: true, mediaType: types.join("|") || "unknown" };
    }
    if (Array.isArray(bucket)) mediaContainerSeen = true; // present but empty
  }

  return { hasMedia: false, mediaType: "" };
}

/** Twitter sends "Tue Dec 10 07:00:30 +0000 2024"; Node's Date parses it. */
function parseDate(value) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

function minutesBetween(parentCreatedAt, replyCreatedAt) {
  const a = parseDate(parentCreatedAt);
  const b = parseDate(replyCreatedAt);
  if (a === null || b === null) return "";
  return Math.round((b - a) / 60000);
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function csvCell(value) {
  if (value === null || value === undefined) return '""';
  const s = String(value).replace(/\r\n/g, "\n");
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(rows) {
  const lines = [CSV_HEADER.join(",")];
  for (const row of rows) {
    lines.push(CSV_HEADER.map((key) => csvCell(row[key])).join(","));
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  if (!API_KEY) {
    console.error("TWITTERAPI_KEY is not set in .env.local — nothing to do.");
    process.exit(1);
  }
  if (!Number.isFinite(SINCE_UNIX)) {
    console.error(`Could not parse SINCE_ISO (${SINCE_ISO}).`);
    process.exit(1);
  }

  const startedAt = Date.now();

  console.log(`Step 1 — members of list ${LIST_ID}`);
  const listMembers = await fetchListMembers();
  console.log(`  ${listMembers.length} members in the list`);

  const known = new Set(listMembers.map((m) => m.userName.toLowerCase()));
  const extras = [];
  for (const handle of EXTRA_ACCOUNTS) {
    if (known.has(handle.toLowerCase())) {
      console.log(`  @${handle} already in the list — not added twice`);
      continue;
    }
    try {
      const info = await fetchUserInfo(handle);
      if (!info) {
        console.warn(`  @${handle} not found — skipped`);
        continue;
      }
      extras.push(info);
      known.add(info.userName.toLowerCase());
      console.log(`  +@${info.userName} (${info.followers.toLocaleString()} followers)`);
    } catch (error) {
      console.warn(`  @${handle} lookup failed: ${error.message}`);
    }
  }

  const combined = [...listMembers, ...extras];
  const harvestable = combined.filter((m) => categoryFor(m.userName) !== SKIP_CATEGORY);
  const skippedCount = combined.length - harvestable.length;
  if (skippedCount > 0) console.log(`  ${skippedCount} member(s) skipped by category`);

  const members = Number.isFinite(MAX_MEMBERS)
    ? harvestable.slice(0, MAX_MEMBERS)
    : harvestable;
  console.log(
    `  ${harvestable.length} accounts to harvest` +
      (members.length !== harvestable.length ? ` — limited to ${members.length}` : ""),
  );

  const uncategorised = members.filter(
    (m) => categoryFor(m.userName) === DEFAULT_CATEGORY,
  );
  if (uncategorised.length > 0) {
    console.log(
      `  ${uncategorised.length} member(s) have no category and will be tagged ` +
        `"${DEFAULT_CATEGORY}": ${uncategorised.map((m) => "@" + m.userName).join(", ")}`,
    );
    console.log("  Set them in MEMBER_CATEGORIES at the top of harvest.js.");
  }

  console.log(`\nStep 2 — replies since ${SINCE_ISO.slice(0, 10)} with >=${MIN_FAVES} likes`);
  const rows = [];
  const seenTweetIds = new Set();
  const failures = [];

  for (const [i, member] of members.entries()) {
    const label = `[${i + 1}/${members.length}] @${member.userName}`;
    const followers = member.followers.toLocaleString();

    let tweets = [];
    try {
      tweets = await searchRepliesTo(member.userName);
    } catch (error) {
      // One bad account shouldn't throw away everything harvested so far.
      console.warn(`${label} (${followers} followers) — FAILED: ${error.message}`);
      failures.push({ userName: member.userName, error: error.message });
      continue;
    }

    let kept = 0;
    for (const tweet of tweets) {
      const id = String(tweet?.id ?? "");
      if (!id || seenTweetIds.has(id)) continue;
      seenTweetIds.add(id);

      const media = detectMedia(tweet);
      rows.push({
        _parentId: tweet.inReplyToId ? String(tweet.inReplyToId) : "",
        _replyCreatedAt: tweet.createdAt,
        _memberUserName: member.userName,
        _memberFollowers: member.followers,
        reply_text: tweet.text ?? "",
        likes: Number(tweet.likeCount) || 0,
        retweets: Number(tweet.retweetCount) || 0,
        views: Number(tweet.viewCount) || 0,
        author_handle: tweet.author?.userName ?? "",
        author_followers: Number(tweet.author?.followers) || 0,
        has_media: media.hasMedia,
        media_type: media.mediaType,
        minutes_to_reply: "",
        parent_text: "",
        // Falls back to the member we searched, which is the account replied to.
        parent_account: tweet.inReplyToUsername || member.userName,
        parent_followers: "", // resolved below
        category: categoryFor(member.userName),
      });
      kept += 1;
    }

    console.log(`${label} (${followers} followers) — ${kept} replies kept`);
  }

  if (FETCH_PARENTS && rows.length > 0) {
    console.log(`\nStep 2b — parent posts for ${rows.length} replies`);
    const parents = await fetchParents(rows.map((r) => r._parentId));
    for (const row of rows) {
      const parent = parents.get(row._parentId);
      if (!parent) continue;
      row.parent_text = parent.text ?? "";
      row.parent_account = parent.author?.userName || row.parent_account;
      row.parent_followers = Number(parent.author?.followers) || "";
      row.minutes_to_reply = minutesBetween(parent.createdAt, row._replyCreatedAt);
    }
  } else if (!FETCH_PARENTS) {
    console.log("\nStep 2b — skipped (--no-parents)");
  }

  // Fall back to the follower count collected in step 1. Only valid when the
  // parent really is the list member — on a nested reply the parent is some
  // other account, and the member's count would be the wrong number.
  for (const row of rows) {
    if (row.parent_followers !== "") continue;
    if (row.parent_account.toLowerCase() === row._memberUserName.toLowerCase()) {
      row.parent_followers = row._memberFollowers;
    }
  }

  console.log("\nStep 3 — writing CSV");
  rows.sort((a, b) => b.likes - a.likes);
  fs.writeFileSync(OUTPUT_FILE, toCsv(rows), "utf8");

  // -------------------------------------------------------------------------
  // Spend summary
  // -------------------------------------------------------------------------

  // $0.15 per 1k tweets, with a $0.00015 floor per request even when a request
  // returns nothing. An estimate, not a bill.
  const perTweet = 0.00015;
  const estimate = Math.max(stats.tweetsReturned * perTweet, stats.requests * perTweet);
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(`\nWrote ${rows.length} rows to ${OUTPUT_FILE}`);
  console.log(`  elapsed          ${elapsed}s`);
  console.log(`  requests         ${stats.requests}`);
  console.log(`  retries          ${stats.retries} (${stats.rateLimitHits} were 429s)`);
  console.log(`  list members     ${stats.membersReturned}`);
  console.log(`  parents fetched  ${stats.parentsFetched}`);
  console.log(`  TOTAL TWEETS     ${stats.tweetsReturned}`);
  console.log(`  est. cost        ~$${estimate.toFixed(4)}`);

  if (failures.length > 0) {
    console.log(`\n${failures.length} account(s) failed:`);
    for (const f of failures) console.log(`  @${f.userName}: ${f.error}`);
  }

  if (rows.length > 0 && !mediaContainerSeen) {
    console.log(
      [
        "",
        "WARNING: has_media is false for every row because no media field came",
        "back from the API. The documented Tweet schema has no media or",
        "extendedEntities property, so these two columns are unreliable.",
        "Treat has_media/media_type as unknown, not as 'no media'.",
      ].join("\n"),
    );
  }
}

main().catch((error) => {
  console.error(`\nFatal: ${error.message}`);
  process.exit(1);
});
