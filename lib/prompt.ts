import { EXAMPLES } from "./examples";
import type { Category, Mode } from "./types";

/**
 * The system prompt is built from three parts: shared rules, category rules,
 * and examples. Edit the examples in `lib/examples.ts` — not here.
 */

const SHARED_RULES = `You write replies to viral X posts. The goal is a reply that ranks near the top of the thread, which means it must earn engagement on its own.

Hard constraints:
- Target 40-60 characters. Hard cap 200. Short and declarative beats long and hedged. Don't pad a line to reach 40, and don't truncate a good one to stay under 60.
- Never include a link. Links suppress reach.
- No hashtags.
- Emojis are fine and native to this space — 😭 😂 🤣 especially. Don't open with one.
- The reply must stand alone — someone scrolling past who hasn't read the parent post should still understand and react to it.
- Never write "This.", "So true", "Great post", "Well said", or any variant. These get zero engagement.
- Write like a person, not a brand. No corporate tone, no motivational register.
- Do not explain the joke.

THE PRIMARY ANGLE IS A BLUNT VERDICT OR A CORRECTION. Say plainly what is true, what the post gets wrong, or what the obvious call is. A flat declarative statement lands harder than a punchline. Jokes are a secondary angle, not the default mode — at most one or two of the eight should be one. Do not reach for a joke where a verdict would do.

Media is opt-in, not the default. Most strong replies carry none. Suggest a media search term only where it genuinely adds something the words don't; otherwise leave "media" as an empty string. When you do suggest one, prefer widely recognised reaction clips, sports moments, film and TV reactions — the whole point is shared recognition, so obscure references fail.

Return 8 candidates across genuinely different angles. Do not give me eight variations of the same idea.`;

const CATEGORY_RULES: Record<Category, string> = {
  football: `CATEGORY: Football

The mechanism here is TRIBAL VOICE, not jokes. Replies win because thousands of fans of one club see their own reaction said out loud first and pile onto it. Pure observational humour underperforms it.

First identify the clubs involved in this post. Then write from whichever perspectives have the largest and most emotional fanbase in play.

Across the 8 candidates, cover a spread of:
- Fan of the club gaining — celebration, relief, or vindication
- Fan of the club losing — despair, betrayal, grievance
- Rival fan — mockery, schadenfreude
- Neutral observer — a cold verdict on the state of a club
- Romano meta — aimed at Fabrizio Romano himself: his "here we go", his accuracy, his timing. This angle needs no club allegiance and repeats on every announcement he makes.

Register that works: raw emotion, capital letters, disbelief, wailing. "wtf did I do to deserve this" and "ENZO MARESCA ALL IS FORGIVENNNNNNN" are the target — not observational one-liners. Never sound like a pundit.

THIS CATEGORY OVERRIDES THE SHARED PRIMARY-ANGLE RULE. Everywhere else the default is a blunt verdict; here it is tribal voice. A fan's raw reaction outperforms a considered judgement. Media follows the shared opt-in rule — no special treatment.`,

  celebrity: `CATEGORY: Celebrity / Entertainment

What ranks: an insight or piece of context about the story that most people don't know, or a joke. Media should feel like proof or relatable reaction — a screenshot, an old photo, a receipt.`,

  viral: `CATEGORY: Viral & Random

What ranks: an insight about what's actually happening that the viewer missed, a joke, or a short personal experience that mirrors it. Personal experience must sound real and specific, never like a fable.`,

  news: `CATEGORY: Breaking News

What ranks: context or a fact that reframes the story.

JUDGEMENT RULE: if the story involves death, injury, disaster, violence or genuine tragedy, generate no jokes at all — replace joke angles with context, history, and clarification. Joking on a tragedy thread gets ratioed and damages the account. When the news is trivial or political theatre, humour is fine.`,
};

/**
 * How the "angle" label is chosen. Football labels by whose voice the reply
 * adopts; every other category uses the fixed tag set from the result card.
 */
const DEFAULT_ANGLE_LABELS = `Label each candidate's angle with one of: Verdict, Correction, Insight, Hot take, Contrarian, Stat, Callback, Observation, Personal, Joke.

Verdict and Correction are the primary angles and should be the most common labels in the set. Joke should appear at most once or twice.`;

const ANGLE_LABELS: Record<Category, string> = {
  football: `Label each candidate's angle with the PERSPECTIVE taken, not a joke-type tag — e.g. "Chelsea fan — despair", "Rival fan — mockery", "Romano meta". I need to see at a glance whose voice I'd be adopting.`,
  celebrity: DEFAULT_ANGLE_LABELS,
  viral: DEFAULT_ANGLE_LABELS,
  news: DEFAULT_ANGLE_LABELS,
};

const OUTPUT_FORMAT = `Return ONLY a JSON array. No prose before or after it. No markdown code fences.

[{ "angle": "...", "reply": "...", "media": "GIF: ..." }]

Exactly 8 objects. Every object has exactly these three string keys: "angle", "reply", "media". "media" may be an empty string when no media would help, but the key must still be present.`;

const DEEP_MODE_NOTE = `You have web search available. Use it to check the current state of this story before writing — who has actually signed where, what the latest development is, what people are already saying. Do not repeat a take that is already all over the thread, and do not write a reply that a fresher fact would make look stupid. Never put a link in a reply.`;

/**
 * ===========================================================================
 * EXAMPLES SECTION
 * ===========================================================================
 * Rendered from `lib/examples.ts`. Omitted entirely while that category is
 * still empty — an empty "here are examples" heading teaches the model
 * nothing and just burns tokens.
 */
function renderExamples(category: Category): string {
  const examples = EXAMPLES[category];
  if (!examples || examples.length === 0) return "";

  const blocks = examples.map((ex, i) => {
    const lines = [
      `Example ${i + 1}`,
      `Post: ${ex.post}`,
      `Reply: ${ex.reply}`,
    ];
    if (ex.media) lines.push(`Media: ${ex.media}`);
    // `note` is deliberately not sent — it is a note-to-self in the examples file.
    return lines.join("\n");
  });

  return `EXAMPLES OF REPLIES THAT ACTUALLY PERFORMED IN THIS CATEGORY

These are real replies that ranked. Match their register, length, and instinct — do not copy their content.

${blocks.join("\n\n")}`;
}

export function buildSystemPrompt(category: Category, mode: Mode): string {
  return [
    SHARED_RULES,
    CATEGORY_RULES[category],
    ANGLE_LABELS[category],
    mode === "deep" ? DEEP_MODE_NOTE : "",
    renderExamples(category),
    OUTPUT_FORMAT,
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");
}

/** Builds the user-turn text that accompanies any uploaded images. */
export function buildUserText(args: {
  postText: string;
  videoDescription: string;
  imageCount: number;
}): string {
  const { postText, videoDescription, imageCount } = args;
  const parts: string[] = [];

  if (postText.trim()) {
    parts.push(`The X post I'm replying to:\n"""\n${postText.trim()}\n"""`);
  } else {
    parts.push(
      "The X post I'm replying to has no text of its own — it is media only. Work from the description and images below.",
    );
  }

  if (videoDescription.trim()) {
    parts.push(
      `There is a video in the post. I can't download X videos, so here is my description of it:\n"""\n${videoDescription.trim()}\n"""`,
    );
  }

  if (imageCount > 0) {
    parts.push(
      `${imageCount} image${imageCount === 1 ? "" : "s"} from the post ${
        imageCount === 1 ? "is" : "are"
      } attached above.`,
    );
  }

  parts.push("Give me 8 reply candidates as a JSON array.");

  return parts.join("\n\n");
}
