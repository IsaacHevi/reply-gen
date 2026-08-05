# Reply Generator

Personal tool. Paste an X post, get 8 reply candidates with suggested media search terms. Review, pick, edit, and post manually on X.

Built to [SPEC.md](./SPEC.md).

## Setup

```bash
npm install
cp .env.example .env.local   # then paste your real key in
npm run dev
```

Open http://localhost:3000. On your phone, use the Network URL that `next dev` prints — same wifi.

The API key is read **only** inside `app/api/generate/route.ts`, server-side. It has no `NEXT_PUBLIC_` prefix and never reaches the browser.

## The file you'll actually edit

**`lib/examples.ts`** — real high-performing replies, organised by category. It ships empty. Every entry you add gets injected into the system prompt as a few-shot example, and this matters more than anything else in the prompt: the model copies the register and rhythm of what's in there far more readily than it follows the written rules.

The History panel is the harvest source — whatever you mark as "posted" is a candidate to promote into that file.

## How it's wired

| Path | What it does |
|---|---|
| `app/page.tsx` | The whole screen. Category → post text → images → video description → mode → generate → results. |
| `app/api/generate/route.ts` | The only place the API key is read. Calls the Anthropic Messages API. |
| `lib/prompt.ts` | Builds the system prompt from shared rules + category rules + examples. |
| `lib/examples.ts` | **Your examples.** Plain object keyed by category. |
| `lib/history.ts` | localStorage store, capped at 100 entries, oldest dropped. |
| `lib/images.ts` | Downscales images in the browser before upload. |

Model: `claude-sonnet-5`.

**Fast** — no tools, thinking disabled, `effort: medium`. Roughly 10–15s.
**Deep** — web search (`web_search_20260209`) plus adaptive thinking at `effort: high`. Roughly 45–90s. The button shows elapsed seconds so you can tell it hasn't hung.

Images are downscaled to 1568px on the long edge and re-encoded as JPEG in the browser before upload. A raw 4-image batch of phone screenshots would otherwise be tens of megabytes and exceed the serverless request body limit.

## Deploying to Vercel

```bash
npx vercel
npx vercel env add ANTHROPIC_API_KEY   # Production, Preview, Development
npx vercel --prod
```

`maxDuration` in the route handler is set to 300s; Vercel clamps it to whatever your plan allows. If Deep mode times out, that's the limit you're hitting.

## Out of scope, deliberately

No auth, no database, no posting to X, no media fetching. Replies are copied and posted by hand — automated replying violates X policy.
