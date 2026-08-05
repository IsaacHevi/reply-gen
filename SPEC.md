# Reply Generator — Build Spec

A personal tool. One user, one page. Paste an X post, get 8 reply candidates with suggested media search terms. I review, pick, edit, and post manually on X.

Not fancy. Function over polish. But **mobile-first is a hard requirement** — I use this on my phone, standing up, racing a clock. Desktop is the secondary case.

---

## Stack

- Next.js (App Router) + TypeScript
- Tailwind for styling
- Deployed to Vercel
- Anthropic API called **server-side only** via a Next.js route handler

**Critical:** the API key must never reach the browser. It lives in an environment variable read inside the route handler. No `NEXT_PUBLIC_` prefix on it, ever.

---

## The screen

Single page. Top to bottom:

**1. Category selector** — four buttons, one active at a time:
- Football
- Celebrity / Entertainment
- Viral & Random
- Breaking News

**2. Post text** — textarea. The text of the X post I'm replying to.

**3. Image upload** — optional, accepts up to 4 images. On mobile this must open the camera roll so I can pick a screenshot I just took. Show thumbnails once selected, each removable.

**4. Video description** — optional textarea, shown always. Label it: "Describe the video (I can't download X videos)". Placeholder: "Guy tries to jump a fence, catches his shorts, faceplants into a hedge. Filmed from a car."

**5. Mode toggle** — Fast / Deep. Default Fast.
- Fast: no web search. Instant.
- Deep: web search enabled. Slower.

**6. Generate button** — full width, big enough to hit with a thumb.

**7. Results** — 8 cards.

---

## Result card

Each card shows:

- **Angle label** — a short tag (Joke, Insight, Hot take, Contrarian, Personal, Stat, Callback, Observation)
- **Reply text**
- **Character count** — red if over 200
- **Media line** — a suggested GIF/image search term, e.g. `GIF: mourinho walking away`. This is a search phrase I'll type into X's built-in GIF picker. The app never fetches media.
- **Copy button** — copies the reply text only, not the label or media line. One tap.

Cards stack vertically. No horizontal scroll.

---

## API route

`POST /api/generate`

Body: `{ category, postText, videoDescription, images: string[] (base64), mode }`

Calls the Anthropic Messages API. Model: `claude-sonnet-5` (verify the current string in the Console — model names change).

When `mode === "deep"`, include the web search tool:

```
tools: [{ type: "web_search_20260318", name: "web_search" }]
```

Verify that version string against https://docs.claude.com before shipping — it gets revised.

Images go in the messages array as base64 image blocks alongside the text.

Ask the model to return **only** a JSON array, no prose, no markdown fences:

```json
[{ "angle": "Joke", "reply": "...", "media": "GIF: ..." }]
```

Strip any stray ``` fences before parsing. Wrap the parse in try/catch — if it fails, show the raw text rather than a blank screen.

---

## System prompt

Build this from three parts: shared rules, category rules, and examples.

### Shared rules (always included)

You write replies to viral X posts. The goal is a reply that ranks near the top of the thread, which means it must earn engagement on its own.

Hard constraints:
- **Target under 60 characters.** Hard cap 200. The highest-performing real replies are 28–35 characters. Long is death.
- Never include a link. Links suppress reach.
- No hashtags.
- Emojis are fine and native to this space — 😭 😂 🤣 especially. Don't open with one.
- The reply must stand alone — someone scrolling past who hasn't read the parent post should still understand and react to it.
- Never write "This.", "So true", "Great post", "Well said", or any variant. These get zero engagement.
- Write like a person, not a brand. No corporate tone, no motivational register.
- Do not explain the joke.

For every reply, also suggest a media search term — a phrase to type into a GIF picker. Prefer widely recognised reaction clips, sports moments, film and TV reactions. The whole point is shared recognition, so obscure references fail.

Return 8 candidates across genuinely different angles. Do not give me eight variations of the same idea.

### Category rules

**Football**

The mechanism here is **tribal voice**, not jokes. Replies win because thousands of fans of one club see their own reaction said out loud first and pile onto it. Pure observational humour underperforms it.

For each post, first identify the clubs involved. Then write from whichever perspectives have the largest and most emotional fanbase in play. Across the 8 candidates, cover a spread of:

- **Fan of the club gaining** — celebration, relief, or vindication
- **Fan of the club losing** — despair, betrayal, grievance
- **Rival fan** — mockery, schadenfreude
- **Neutral observer** — a cold verdict on the state of a club
- **Romano meta** — aimed at Fabrizio himself, his "here we go", his accuracy, his timing. This angle needs no club allegiance and repeats on every announcement he makes.

Register that works: raw emotion, capital letters, disbelief, wailing. "wtf did I do to deserve this" and "ENZO MARESCA ALL IS FORGIVENNNNNNN" are the target — not observational one-liners. Never sound like a pundit.

**Media is optional, not mandatory.** Three of the five top-performing real replies carried no media at all. Suggest a media term where it genuinely amplifies; leave it blank where the line is stronger alone.

Label each candidate's angle with the perspective taken, e.g. "Chelsea fan — despair", so I can see at a glance whose voice I'd be adopting.

**Celebrity / Entertainment**
What ranks: an insight or piece of context about the story that most people don't know, or a joke. Media should feel like proof or relatable reaction — a screenshot, an old photo, a receipt.

**Viral & Random**
What ranks: an insight about what's actually happening that the viewer missed, a joke, or a short personal experience that mirrors it. Personal experience must sound real and specific, never like a fable.

**Breaking News**
What ranks: context or a fact that reframes the story. **Judgement rule: if the story involves death, injury, disaster, violence or genuine tragedy, generate no jokes at all — replace joke angles with context, history, and clarification.** Joking on a tragedy thread gets ratioed and damages the account. When the news is trivial or political theatre, humour is fine.

### Examples (fill in later)

Leave a clearly marked, empty section in the system prompt file for real examples of high-performing replies, organised by category. I'll harvest these from X search and paste them in. Make this easy to edit — a separate file exporting a plain object keyed by category, not a string buried in the route handler.

This section will matter more than anything else in the prompt.

---

## Local history

After each generation, store to `localStorage`: timestamp, category, post text (truncated), and the 8 candidates.

Add a "History" toggle at the bottom that lists past generations, most recent first, with a way to mark which one I actually posted. Cap at 100 entries; drop the oldest.

This becomes my record of what I used, which later feeds the examples section.

---

## Error handling

- Show a clear message if the API call fails. Include the status code.
- Show a spinner on the generate button while in flight, and disable it.
- Deep mode is slow — show elapsed seconds so I know it hasn't hung.
- If no post text and no video description, don't call the API. Prompt me instead.

---

## Explicitly out of scope

- No auth or login. Personal tool.
- No database.
- No posting to X. Ever. I copy and post by hand — this is deliberate and non-negotiable, since automated replying violates X policy.
- No media fetching, no GIF APIs, no image generation. Search terms only.
