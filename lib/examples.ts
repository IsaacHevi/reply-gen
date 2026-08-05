import type { Category } from "./types";

/**
 * ============================================================================
 *  EXAMPLES — THIS IS THE FILE YOU EDIT
 * ============================================================================
 *
 * Real, high-performing replies harvested from X, organised by category.
 * Everything here is injected into the system prompt as few-shot examples.
 *
 * This section will matter more than anything else in the prompt. The model
 * copies the register, length, and rhythm of whatever is in here far more
 * readily than it follows the written rules, so a handful of genuinely good
 * examples beats any amount of instruction.
 *
 * ---------------------------------------------------------------------------
 * HOW TO ADD ONE
 * ---------------------------------------------------------------------------
 *
 * Find a reply near the top of a big thread. Copy the parent post text and the
 * reply verbatim. Add an entry to the right category:
 *
 *   football: [
 *     {
 *       post: "OFFICIAL: Marcus Rashford joins Barcelona on loan.",
 *       reply: "Barcelona signing a winger on loan they can't register is the most Barcelona thing to happen this window",
 *       media: "GIF: laporta counting money",
 *       note: "Works because it's a joke about the club, not the player.",
 *     },
 *   ],
 *
 * Fields:
 *   post   (required) — the parent post being replied to.
 *   reply  (required) — the reply, exactly as it was posted. Don't clean it up.
 *   media  (optional) — the GIF/image that ran with it, as a search phrase.
 *   note   (optional) — one line on WHY it worked. Not sent to the model;
 *                       it's a note to yourself for when you review these later.
 *
 * ---------------------------------------------------------------------------
 * GUIDELINES
 * ---------------------------------------------------------------------------
 *
 * - Quality over quantity. 3–6 strong examples per category beats 20 average
 *   ones. Weak examples actively drag the output down.
 * - Vary the angles. If every example is a joke, you'll get eight jokes.
 * - Keep them current. A transfer-window joke from two seasons ago teaches
 *   the model the wrong reference pool. Prune as you go.
 * - Empty categories are fine — the examples section is simply omitted from
 *   the prompt for that category until you fill it in.
 *
 * Your History panel is the harvest source: whatever you marked as "posted"
 * is a candidate to promote into this file.
 */

export type Example = {
  /** The parent post that was being replied to. */
  post: string;
  /** The reply, verbatim. */
  reply: string;
  /** Suggested media search term that ran with it, if any. */
  media?: string;
  /** Why it worked. For your reference only — not sent to the model. */
  note?: string;
};

export const EXAMPLES: Record<Category, Example[]> = {
  // ==========================================================================
  // FOOTBALL — transfers, matches, managers, punditry
  // ==========================================================================
  football: [],

  // ==========================================================================
  // CELEBRITY / ENTERTAINMENT — music, film, TV, gossip
  // ==========================================================================
  celebrity: [],

  // ==========================================================================
  // VIRAL & RANDOM — clips, arguments, internet nonsense
  // ==========================================================================
  viral: [],

  // ==========================================================================
  // BREAKING NEWS — politics, world events, developing stories
  // ==========================================================================
  news: [],
};
