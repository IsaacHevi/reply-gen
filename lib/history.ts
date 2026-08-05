import type { Candidate, Category, HistoryEntry, Mode } from "./types";

const STORAGE_KEY = "reply-gen:history:v1";
const CAP = 100;
export const HISTORY_POST_TEXT_LIMIT = 280;

/**
 * History lives in localStorage, which is an external store as far as React is
 * concerned. Exposing it through subscribe/getSnapshot lets components read it
 * with `useSyncExternalStore` instead of syncing it into state from an effect.
 */

const EMPTY: HistoryEntry[] = [];

/** Cached so getSnapshot returns a stable reference between renders. */
let snapshot: HistoryEntry[] | null = null;
const listeners = new Set<() => void>();

function canUseStorage(): boolean {
  return typeof window !== "undefined" && !!window.localStorage;
}

function read(): HistoryEntry[] {
  if (!canUseStorage()) return EMPTY;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return EMPTY;
    return parsed.filter(
      (e): e is HistoryEntry =>
        !!e &&
        typeof e === "object" &&
        typeof (e as HistoryEntry).id === "string" &&
        Array.isArray((e as HistoryEntry).candidates),
    );
  } catch {
    return EMPTY;
  }
}

function commit(entries: HistoryEntry[]): void {
  // Most recent first, oldest dropped past the cap.
  let capped = entries.slice(0, CAP);

  if (canUseStorage()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(capped));
    } catch {
      // Quota exceeded — halve the history and retry once rather than losing
      // the generation that was just made.
      try {
        capped = capped.slice(0, Math.floor(CAP / 2));
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(capped));
      } catch {
        // Give up on persistence; in-memory state still works this session.
      }
    }
  }

  snapshot = capped;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): HistoryEntry[] {
  if (snapshot === null) snapshot = read();
  return snapshot;
}

/** Server render has no localStorage — always start empty, then hydrate. */
export function getServerSnapshot(): HistoryEntry[] {
  return EMPTY;
}

export function addEntry(args: {
  category: Category;
  mode: Mode;
  postText: string;
  candidates: Candidate[];
}): void {
  const entry: HistoryEntry = {
    id:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    timestamp: Date.now(),
    category: args.category,
    mode: args.mode,
    postText: args.postText.slice(0, HISTORY_POST_TEXT_LIMIT),
    candidates: args.candidates,
    posted: [],
  };
  commit([entry, ...getSnapshot()]);
}

/** Toggle whether candidate `index` of `entryId` was the one actually posted. */
export function togglePosted(entryId: string, index: number): void {
  commit(
    getSnapshot().map((entry) => {
      if (entry.id !== entryId) return entry;
      const posted = entry.posted ?? [];
      return {
        ...entry,
        posted: posted.includes(index)
          ? posted.filter((i) => i !== index)
          : [...posted, index].sort((a, b) => a - b),
      };
    }),
  );
}

export function deleteEntry(entryId: string): void {
  commit(getSnapshot().filter((entry) => entry.id !== entryId));
}

export function clearHistory(): void {
  commit([]);
}
