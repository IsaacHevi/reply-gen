import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { buildSystemPrompt, buildUserText } from "@/lib/prompt";
import { isCategory, MAX_IMAGES, type Candidate, type Mode } from "@/lib/types";

export const runtime = "nodejs";
// Deep mode runs web search and can take a while. Vercel clamps this to the
// maximum your plan allows, so it is safe to ask for more than you have.
export const maxDuration = 300;

const MODEL = "claude-sonnet-5";

// Verified against platform.claude.com — this is the current web search tool
// version. The `_20260209` variant has dynamic filtering built in, so we do
// NOT separately declare a code execution tool alongside it.
const WEB_SEARCH_TOOL = {
  type: "web_search_20260209",
  name: "web_search",
  max_uses: 5,
} as const;

const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
] as const;

type ImageMediaType = (typeof SUPPORTED_IMAGE_TYPES)[number];

/**
 * The client sends downscaled JPEG data URLs, but accept a bare base64 string
 * too — the spec's body shape is `images: string[] (base64)`.
 */
function parseImage(
  input: unknown,
): { mediaType: ImageMediaType; data: string } | null {
  if (typeof input !== "string" || input.length === 0) return null;

  const match = input.match(/^data:([^;,]+);base64,([\s\S]*)$/);
  if (match) {
    const declared = match[1].toLowerCase();
    const mediaType = (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(declared)
      ? (declared as ImageMediaType)
      : "image/jpeg";
    return match[2] ? { mediaType, data: match[2] } : null;
  }

  // Bare base64 — the client only ever produces JPEG in this path.
  return { mediaType: "image/jpeg", data: input };
}

/**
 * The model is told to return a bare JSON array, but models drift. Strip any
 * stray fences, and if that still doesn't parse, fall back to slicing out the
 * outermost array.
 */
function extractJsonArray(text: string): string {
  let s = text.trim();

  const fenced = s.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
  if (fenced) s = fenced[1].trim();

  if (s.startsWith("[")) return s;

  const first = s.indexOf("[");
  const last = s.lastIndexOf("]");
  if (first !== -1 && last > first) return s.slice(first, last + 1);

  return s;
}

function coerceCandidates(parsed: unknown): Candidate[] | null {
  if (!Array.isArray(parsed)) return null;

  const candidates: Candidate[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const reply = typeof row.reply === "string" ? row.reply.trim() : "";
    if (!reply) continue;
    candidates.push({
      angle: typeof row.angle === "string" ? row.angle.trim() : "Reply",
      reply,
      media: typeof row.media === "string" ? row.media.trim() : "",
    });
  }

  return candidates.length > 0 ? candidates : null;
}

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "ANTHROPIC_API_KEY is not set. Add it to .env.local and restart the dev server.",
      },
      { status: 500 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body was not valid JSON." }, { status: 400 });
  }

  const {
    category,
    postText = "",
    videoDescription = "",
    images = [],
    mode = "fast",
  } = (body ?? {}) as {
    category?: unknown;
    postText?: unknown;
    videoDescription?: unknown;
    images?: unknown;
    mode?: unknown;
  };

  if (!isCategory(category)) {
    return NextResponse.json({ error: "Pick a category first." }, { status: 400 });
  }

  const post = typeof postText === "string" ? postText : "";
  const video = typeof videoDescription === "string" ? videoDescription : "";

  // The client guards this too, but never trust the client.
  if (!post.trim() && !video.trim()) {
    return NextResponse.json(
      { error: "Add the post text or describe the video before generating." },
      { status: 400 },
    );
  }

  const resolvedMode: Mode = mode === "deep" ? "deep" : "fast";

  const parsedImages = (Array.isArray(images) ? images : [])
    .slice(0, MAX_IMAGES)
    .map(parseImage)
    .filter((img): img is { mediaType: ImageMediaType; data: string } => img !== null);

  const content: Anthropic.ContentBlockParam[] = parsedImages.map((img) => ({
    type: "image",
    source: { type: "base64", media_type: img.mediaType, data: img.data },
  }));

  content.push({
    type: "text",
    text: buildUserText({
      postText: post,
      videoDescription: video,
      imageCount: parsedImages.length,
    }),
  });

  const client = new Anthropic({ apiKey });

  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: MODEL,
    max_tokens: 4000,
    system: buildSystemPrompt(category, resolvedMode),
    messages: [{ role: "user", content }],
    ...(resolvedMode === "deep"
      ? {
          // Deep: search the live web, think properly about it.
          tools: [WEB_SEARCH_TOOL],
          thinking: { type: "adaptive" },
          output_config: { effort: "high" },
        }
      : {
          // Fast: no tools, no thinking — the spec asks for this to be instant.
          thinking: { type: "disabled" },
          output_config: { effort: "medium" },
        }),
  };

  try {
    let response = await client.messages.create(params);

    // A server-side tool loop can stop at `pause_turn`; re-send to resume.
    // Without this, deep mode can silently return a truncated answer.
    let continuations = 0;
    while (response.stop_reason === "pause_turn" && continuations < 3) {
      response = await client.messages.create({
        ...params,
        messages: [
          ...params.messages,
          { role: "assistant", content: response.content },
        ],
      });
      continuations += 1;
    }

    if (response.stop_reason === "refusal") {
      return NextResponse.json(
        { error: "The model declined to answer this one. Try rewording the post text." },
        { status: 422 },
      );
    }

    const raw = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();

    if (!raw) {
      return NextResponse.json(
        { error: "The model returned an empty response. Try again." },
        { status: 502 },
      );
    }

    // Parse in a try/catch — on failure show the raw text rather than a blank screen.
    try {
      const candidates = coerceCandidates(JSON.parse(extractJsonArray(raw)));
      if (!candidates) throw new Error("no usable candidates");
      return NextResponse.json({ candidates });
    } catch {
      return NextResponse.json({ raw });
    }
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      return NextResponse.json(
        { error: error.message || "The Anthropic API rejected the request." },
        { status: error.status ?? 502 },
      );
    }
    console.error("[/api/generate]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unexpected server error." },
      { status: 500 },
    );
  }
}
