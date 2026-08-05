/**
 * Phone screenshots are routinely 3–8MB. Sending those as base64 in a JSON
 * body is slow on mobile data and will hit request size limits once you have
 * four of them, so downscale in the browser before upload.
 *
 * 1568px on the long edge is the point above which the API gains nothing —
 * larger images are scaled down server-side anyway.
 */
const MAX_EDGE = 1568;
const JPEG_QUALITY = 0.85;

export type PreparedImage = {
  /** Data URL — used directly as the thumbnail `src` and sent to the API. */
  dataUrl: string;
  name: string;
};

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through — some browsers refuse HEIC/exotic formats here.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not decode image"));
      img.src = url;
    });
  } finally {
    // Safe to revoke once decoding has settled; the bitmap is already in memory.
    URL.revokeObjectURL(url);
  }
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  try {
    const source = await loadBitmap(file);
    const width = "width" in source ? source.width : 0;
    const height = "height" in source ? source.height : 0;
    if (!width || !height) throw new Error("Zero-sized image");

    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const targetW = Math.round(width * scale);
    const targetH = Math.round(height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas context");

    // Screenshots are mostly flat colour and text; white behind any alpha
    // keeps JPEG from turning transparent pixels black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(source as CanvasImageSource, 0, 0, targetW, targetH);

    if ("close" in source && typeof source.close === "function") source.close();

    return { dataUrl: canvas.toDataURL("image/jpeg", JPEG_QUALITY), name: file.name };
  } catch {
    // Downscaling failed — send the original rather than dropping the image.
    return { dataUrl: await readAsDataUrl(file), name: file.name };
  }
}
