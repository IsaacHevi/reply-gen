"use client";

import { useEffect, useState } from "react";
import { CHAR_LIMIT, type Candidate } from "@/lib/types";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path — clipboard API needs a secure context.
  }

  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function ResultCard({
  candidate,
  index,
  posted,
  onTogglePosted,
}: {
  candidate: Candidate;
  index: number;
  posted?: boolean;
  onTogglePosted?: () => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const count = candidate.reply.length;
  const over = count > CHAR_LIMIT;

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1600);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <article className="rounded-xl border border-black/10 bg-white p-4 dark:border-white/15 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium tracking-wide text-zinc-700 uppercase dark:bg-zinc-800 dark:text-zinc-300">
          {candidate.angle}
        </span>
        <span
          className={`font-mono text-xs tabular-nums ${
            over ? "font-bold text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"
          }`}
          title={over ? `Over the ${CHAR_LIMIT} character limit` : undefined}
        >
          {count}
        </span>
      </div>

      <p className="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-zinc-900 dark:text-zinc-50">
        {candidate.reply}
      </p>

      {candidate.media && (
        <p className="mt-3 font-mono text-xs break-words text-zinc-600 dark:text-zinc-400">
          {candidate.media}
        </p>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={async () => setState((await copyText(candidate.reply)) ? "copied" : "failed")}
          className="min-h-11 flex-1 rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white transition-colors active:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:active:bg-zinc-300"
        >
          {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : "Copy"}
        </button>

        {onTogglePosted && (
          <button
            type="button"
            onClick={onTogglePosted}
            aria-pressed={posted}
            className={`min-h-11 rounded-lg border px-3 text-sm font-medium transition-colors ${
              posted
                ? "border-green-600 bg-green-600 text-white"
                : "border-black/15 text-zinc-700 active:bg-zinc-100 dark:border-white/20 dark:text-zinc-300 dark:active:bg-zinc-800"
            }`}
          >
            {posted ? "Posted ✓" : "Mark posted"}
          </button>
        )}
      </div>

      <span className="sr-only">Candidate {index + 1}</span>
    </article>
  );
}
