const MAX = 2048;

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Chrome cannot read iPhone HEIC; the server converts it with macOS sips.
    const res = await fetch("/api/convert", { method: "POST", body: file });
    if (!res.ok) throw new Error((await res.json()).error);
    return createImageBitmap(await res.blob(), { imageOrientation: "from-image" });
  }
}

/** Upright JPEG on white, at most MAX px on the long side, without EXIF (so no GPS). */
export async function normalize(file: Blob): Promise<Blob> {
  const bmp = await decode(file);
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}
