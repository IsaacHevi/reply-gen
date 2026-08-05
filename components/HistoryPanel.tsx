"use client";

import { useState } from "react";
import { ResultCard } from "./ResultCard";
import { categoryLabel, type HistoryEntry } from "@/lib/types";

function formatWhen(timestamp: number): string {
  const date = new Date(timestamp);
  const mins = Math.round((Date.now() - timestamp) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function HistoryRow({
  entry,
  onTogglePosted,
  onDelete,
}: {
  entry: HistoryEntry;
  onTogglePosted: (index: number) => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const postedCount = entry.posted?.length ?? 0;

  return (
    <li className="rounded-xl border border-black/10 bg-white dark:border-white/15 dark:bg-zinc-900">
      <div className="flex items-start gap-2 p-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="min-h-11 flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              {categoryLabel(entry.category)}
            </span>
            <span>·</span>
            <span>{formatWhen(entry.timestamp)}</span>
            <span>·</span>
            <span className="uppercase">{entry.mode}</span>
            {postedCount > 0 && (
              <span className="rounded bg-green-600 px-1.5 py-0.5 font-medium text-white">
                {postedCount} posted
              </span>
            )}
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-zinc-800 dark:text-zinc-200">
            {entry.postText || <em className="text-zinc-500">No post text</em>}
          </p>
        </button>

        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete this generation"
          className="min-h-11 rounded-lg px-2 text-sm text-zinc-400 active:bg-zinc-100 dark:active:bg-zinc-800"
        >
          ×
        </button>
      </div>

      {open && (
        <div className="grid gap-3 border-t border-black/10 p-3 dark:border-white/15">
          {entry.candidates.map((candidate, i) => (
            <ResultCard
              key={i}
              candidate={candidate}
              index={i}
              posted={entry.posted?.includes(i)}
              onTogglePosted={() => onTogglePosted(i)}
            />
          ))}
        </div>
      )}
    </li>
  );
}

export function HistoryPanel({
  history,
  onTogglePosted,
  onDelete,
  onClear,
}: {
  history: HistoryEntry[];
  onTogglePosted: (entryId: string, index: number) => void;
  onDelete: (entryId: string) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section className="mt-10 border-t border-black/10 pt-6 dark:border-white/15">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="min-h-12 w-full rounded-lg border border-black/15 px-4 text-sm font-semibold text-zinc-800 transition-colors active:bg-zinc-100 dark:border-white/20 dark:text-zinc-200 dark:active:bg-zinc-800"
      >
        {open ? "Hide history" : `History (${history.length})`}
      </button>

      {open && (
        <div className="mt-4">
          {history.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Nothing yet. Generations are saved here automatically.
            </p>
          ) : (
            <>
              <ul className="grid gap-3">
                {history.map((entry) => (
                  <HistoryRow
                    key={entry.id}
                    entry={entry}
                    onTogglePosted={(i) => onTogglePosted(entry.id, i)}
                    onDelete={() => onDelete(entry.id)}
                  />
                ))}
              </ul>

              <button
                type="button"
                onClick={() => {
                  if (confirm("Delete all history? This cannot be undone.")) onClear();
                }}
                className="mt-4 min-h-11 w-full rounded-lg text-sm font-medium text-red-600 active:bg-red-50 dark:text-red-400 dark:active:bg-red-950"
              >
                Clear all history
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
