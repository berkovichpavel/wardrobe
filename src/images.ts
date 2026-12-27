import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { H, W } from "./layers.ts";

async function run(cmd: string[], input?: Uint8Array): Promise<Uint8Array> {
  const p = Bun.spawn(cmd, { stdin: input ? new Blob([input as Uint8Array<ArrayBuffer>]) : "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(p.stdout).bytes(), new Response(p.stderr).text()]);
  if ((await p.exited) !== 0) throw new Error(`${cmd[0]}: ${err.trim().split("\n").at(-1)}`);
  return out;
}

const FF = ["ffmpeg", "-v", "error"];

/** Any picture file -> RGBA, stretched to the given size (sheets are 3:2 already). */
export const readPixels = (path: string, w = W, h = H) =>
  run([...FF, "-i", path, "-vf", `scale=${w}:${h}`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);

export const toPng = (px: Uint8Array, w = W, h = H) =>
  run([...FF, "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-i", "-", "-f", "image2pipe", "-c:v", "png", "-"], px);

/** Transparent sheet on light grey: a model must not guess what is behind the figure. */
export const flatten = (path: string) =>
  run([...FF, "-i", path, "-filter_complex", `color=0xdcdde2:s=${W}x${H}[b];[b][0]overlay=shortest=1`, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"]);

/** Smaller to send; none is larger than a model takes. */
export const asJpeg = (path: string) =>
  run([...FF, "-i", path, "-vf", "scale='min(iw,4096)':-2", "-frames:v", "1", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "3", "-"]);

/** Several photos side by side on white, each whole in its own cell. */
export function contactSheet(paths: string[]): Promise<Uint8Array> {
  const cell = 720, cols = Math.ceil(Math.sqrt(paths.length));
  const cells = paths.map((_, n) => `[${n}]scale=${cell - 40}:${cell - 40}:force_original_aspect_ratio=decrease,pad=${cell}:${cell}:(ow-iw)/2:(oh-ih)/2:white,setsar=1[c${n}]`);
  const layout = paths.map((_, n) => `${(n % cols) * cell}_${Math.floor(n / cols) * cell}`).join("|");
  return run([...FF, ...paths.flatMap((p) => ["-i", p]), "-filter_complex",
    paths.length === 1 ? cells[0]!.replace(/\[c0\]$/, "") // xstack wants at least two
      : `${cells.join(";")};${paths.map((_, n) => `[c${n}]`).join("")}xstack=inputs=${paths.length}:layout=${layout}:fill=white`,
    "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"]);
}

/** HEIC -> JPEG with the tool built into macOS, or with libheif elsewhere. */
export async function toJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  const src = join(tmpdir(), `wardrobe-${crypto.randomUUID()}`), dst = `${src}.jpg`;
  await Bun.write(src, bytes);
  try {
    await run(Bun.which("sips") ? ["sips", "-s", "format", "jpeg", src, "--out", dst] : ["heif-convert", "-q", "92", src, dst]);
    return await Bun.file(dst).bytes();
  } finally {
    await Promise.all([src, dst].map((f) => unlink(f).catch(() => {})));
  }
}
