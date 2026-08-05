"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HistoryPanel } from "@/components/HistoryPanel";
import { ImagePicker } from "@/components/ImagePicker";
import { ResultCard } from "@/components/ResultCard";
import * as history from "@/lib/history";
import type { PreparedImage } from "@/lib/images";
import { CATEGORIES, type Candidate, type Category, type Mode } from "@/lib/types";

export default function Home() {
  const [category, setCategory] = useState<Category>("football");
  const [postText, setPostText] = useState("");
  const [videoDescription, setVideoDescription] = useState("");
  const [images, setImages] = useState<PreparedImage[]>([]);
  const [mode, setMode] = useState<Mode>("fast");

  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [rawFallback, setRawFallback] = useState<string | null>(null);

  // History lives in localStorage — read it as an external store so there's no
  // hydration mismatch and no state-sync effect.
  const entries = useSyncExternalStore(
    history.subscribe,
    history.getSnapshot,
    history.getServerSnapshot,
  );

  const resultsRef = useRef<HTMLDivElement>(null);

  // Deep mode is slow — show elapsed seconds so it's obvious nothing has hung.
  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [loading]);

  const hasInput = postText.trim().length > 0 || videoDescription.trim().length > 0;

  async function generate() {
    if (loading) return;

    if (!hasInput) {
      setError("Add the post text or describe the video first.");
      setCandidates(null);
      setRawFallback(null);
      return;
    }

    setLoading(true);
    setElapsed(0);
    setError(null);
    setCandidates(null);
    setRawFallback(null);

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          postText,
          videoDescription,
          images: images.map((img) => img.dataUrl),
          mode,
        }),
      });

      let payload: { candidates?: Candidate[]; raw?: string; error?: string } = {};
      try {
        payload = await response.json();
      } catch {
        // Non-JSON body (a gateway timeout page, say) — handled below.
      }

      if (!response.ok) {
        setError(`${payload.error ?? "Request failed."} (HTTP ${response.status})`);
        return;
      }

      if (payload.candidates?.length) {
        setCandidates(payload.candidates);
        history.addEntry({
          category,
          mode,
          postText: postText.trim() || videoDescription.trim(),
          candidates: payload.candidates,
        });
      } else if (payload.raw) {
        // Parse failed server-side — show the raw text rather than a blank screen.
        setRawFallback(payload.raw);
      } else {
        setError("The response came back empty. Try again.");
      }

      requestAnimationFrame(() =>
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? `Could not reach the server: ${e.message}`
          : "Could not reach the server.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 pb-16 sm:px-6 sm:py-10">
      <header className="mb-6">
        <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Reply Generator
        </h1>
      </header>

      <div className="grid gap-5">
        {/* 1. Category */}
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Category
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIES.map((c) => {
              const active = c.id === category;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  aria-pressed={active}
                  className={`min-h-12 rounded-lg border px-3 text-sm font-medium transition-colors ${
                    active
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-black/15 text-zinc-700 active:bg-zinc-100 dark:border-white/20 dark:text-zinc-300 dark:active:bg-zinc-800"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 2. Post text */}
        <div>
          <label
            htmlFor="post-text"
            className="mb-2 block text-sm font-medium text-zinc-800 dark:text-zinc-200"
          >
            Post text
          </label>
          <textarea
            id="post-text"
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
            rows={4}
            placeholder="Paste the X post you're replying to."
            className="w-full resize-y rounded-lg border border-black/15 bg-white px-3 py-3 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-white/20 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-100"
          />
        </div>

        {/* 3. Images */}
        <ImagePicker images={images} onChange={setImages} disabled={loading} />

        {/* 4. Video description */}
        <div>
          <label
            htmlFor="video-description"
            className="mb-2 block text-sm font-medium text-zinc-800 dark:text-zinc-200"
          >
            Describe the video (I can&apos;t download X videos)
          </label>
          <textarea
            id="video-description"
            value={videoDescription}
            onChange={(e) => setVideoDescription(e.target.value)}
            rows={3}
            placeholder="Guy tries to jump a fence, catches his shorts, faceplants into a hedge. Filmed from a car."
            className="w-full resize-y rounded-lg border border-black/15 bg-white px-3 py-3 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-white/20 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-zinc-100"
          />
        </div>

        {/* 5. Mode */}
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Mode
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: "fast", label: "Fast", hint: "No web search" },
                { id: "deep", label: "Deep", hint: "Web search · slower" },
              ] as const
            ).map((m) => {
              const active = m.id === mode;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  aria-pressed={active}
                  className={`min-h-14 rounded-lg border px-3 text-sm font-medium transition-colors ${
                    active
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-black/15 text-zinc-700 active:bg-zinc-100 dark:border-white/20 dark:text-zinc-300 dark:active:bg-zinc-800"
                  }`}
                >
                  <span className="block">{m.label}</span>
                  <span
                    className={`block text-xs font-normal ${active ? "opacity-70" : "opacity-60"}`}
                  >
                    {m.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 6. Generate */}
        <button
          type="button"
          onClick={generate}
          disabled={loading}
          className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-zinc-900 px-4 text-base font-semibold text-white transition-colors active:bg-zinc-700 disabled:opacity-70 dark:bg-zinc-100 dark:text-zinc-900 dark:active:bg-zinc-300"
        >
          {loading && (
            <span
              aria-hidden
              className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          )}
          {loading ? `Generating… ${elapsed}s` : "Generate"}
        </button>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
          >
            {error}
          </p>
        )}
      </div>

      {/* 7. Results */}
      <div ref={resultsRef} className="scroll-mt-4">
        {candidates && (
          <section className="mt-8 grid gap-3">
            <h2 className="text-sm font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
              {candidates.length} candidates
            </h2>
            {candidates.map((candidate, i) => (
              <ResultCard key={i} candidate={candidate} index={i} />
            ))}
          </section>
        )}

        {rawFallback && (
          <section className="mt-8">
            <h2 className="text-sm font-semibold tracking-wide text-amber-700 uppercase dark:text-amber-500">
              Couldn&apos;t parse the response — raw output
            </h2>
            <pre className="mt-2 overflow-x-auto rounded-xl border border-amber-300 bg-amber-50 p-3 font-mono text-xs whitespace-pre-wrap text-zinc-800 dark:border-amber-900 dark:bg-amber-950 dark:text-zinc-100">
              {rawFallback}
            </pre>
          </section>
        )}
      </div>

      <HistoryPanel
        history={entries}
        onTogglePosted={history.togglePosted}
        onDelete={history.deleteEntry}
        onClear={history.clearHistory}
      />
    </main>
  );
}
