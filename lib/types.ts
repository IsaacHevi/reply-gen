export const CATEGORIES = [
  { id: "football", label: "Football" },
  { id: "celebrity", label: "Celebrity / Entertainment" },
  { id: "viral", label: "Viral & Random" },
  { id: "news", label: "Breaking News" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];
export type Mode = "fast" | "deep";

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as readonly Category[];

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORY_IDS as readonly string[]).includes(value);
}

export function categoryLabel(id: Category): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

/** One reply candidate as returned by the model. */
export type Candidate = {
  angle: string;
  reply: string;
  media: string;
};

/** Shape of a successful /api/generate response. */
export type GenerateSuccess = {
  candidates: Candidate[];
  /** Present instead of `candidates` when the model's output would not parse as JSON. */
  raw?: string;
};

export type GenerateError = {
  error: string;
};

/** A past generation, persisted to localStorage. */
export type HistoryEntry = {
  id: string;
  timestamp: number;
  category: Category;
  mode: Mode;
  /** Truncated — see HISTORY_POST_TEXT_LIMIT. */
  postText: string;
  candidates: Candidate[];
  /** Indexes into `candidates` that were actually posted to X. */
  posted: number[];
};

/** Hard constraint from the spec — replies over this turn the counter red. */
export const CHAR_LIMIT = 200;
export const MAX_IMAGES = 4;
