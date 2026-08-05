"use client";

import { useId, useRef, useState } from "react";
import { prepareImage, type PreparedImage } from "@/lib/images";
import { MAX_IMAGES } from "@/lib/types";

export function ImagePicker({
  images,
  onChange,
  disabled,
}: {
  images: PreparedImage[];
  onChange: (next: PreparedImage[]) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const full = images.length >= MAX_IMAGES;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    try {
      const room = MAX_IMAGES - images.length;
      const picked = Array.from(fileList).slice(0, room);
      const prepared = await Promise.all(picked.map(prepareImage));
      onChange([...images, ...prepared]);
    } finally {
      setBusy(false);
      // Reset so picking the same file twice still fires a change event.
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
          Images <span className="font-normal text-zinc-500 dark:text-zinc-400">(optional)</span>
        </label>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {images.length}/{MAX_IMAGES}
        </span>
      </div>

      {/*
        `accept="image/*"` with no `capture` attribute is deliberate: on iOS
        this opens the photo library so a screenshot you just took is one tap
        away. Adding `capture` would force the camera instead.
      */}
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        disabled={disabled || full || busy}
        onChange={(e) => handleFiles(e.target.files)}
        className="sr-only"
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || full || busy}
        className="mt-2 min-h-12 w-full rounded-lg border border-dashed border-black/20 px-4 text-sm font-medium text-zinc-700 transition-colors active:bg-zinc-100 disabled:opacity-50 dark:border-white/25 dark:text-zinc-300 dark:active:bg-zinc-800"
      >
        {busy ? "Processing…" : full ? `Maximum ${MAX_IMAGES} images` : "Add images"}
      </button>

      {images.length > 0 && (
        <ul className="mt-3 grid grid-cols-4 gap-2">
          {images.map((img, i) => (
            <li key={`${img.name}-${i}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.dataUrl}
                alt={img.name || `Image ${i + 1}`}
                className="aspect-square w-full rounded-lg border border-black/10 object-cover dark:border-white/15"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(images.filter((_, j) => j !== i))}
                aria-label={`Remove image ${i + 1}`}
                className="absolute -top-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-sm leading-none text-white shadow-md dark:bg-zinc-100 dark:text-zinc-900"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
