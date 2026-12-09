import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { realpath, rm } from "node:fs/promises";
import { extname, isAbsolute, join } from "node:path";
import { Readable, Transform } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { auth } from "@/auth";
import { backendFetch } from "@/lib/backend";

const limit = 100 * 1024 * 1024;

export async function POST(request: Request) {
  const url = new URL(request.url);
  const directory = process.env.CNWEB_ASR_UPLOAD_DIR;
  if (!directory || !isAbsolute(directory) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    return Response.json({ error: "Hãy cấu hình thư mục ASR local trên máy worker." }, { status: 404 });
  }
  if (request.headers.get("origin") !== url.origin || request.headers.get("x-asr-rights") !== "confirmed") {
    return Response.json({ error: "Cần xác nhận quyền xử lý và công bố học liệu." }, { status: 403 });
  }
  const accountId = (await auth())?.accountId;
  const me = accountId && await backendFetch("/identity/me", { accountId }).catch(() => null);
  if (!me || !me.ok || (await me.json() as { role: string }).role !== "EDITOR") {
    return Response.json({ error: "Trang này cần vai trò biên tập viên." }, { status: 403 });
  }
  const extension = extname(request.headers.get("x-media-name") ?? "").toLowerCase();
  if (!request.body || ![".mp4", ".mp3", ".wav", ".webm"].includes(extension) ||
      Number(request.headers.get("content-length")) > limit) {
    return Response.json({ error: "Chọn tệp MP4, MP3, WAV hoặc WebM tối đa 100 MB." }, { status: 400 });
  }
  const folder = await realpath(directory).catch(() => null);
  if (!folder) return Response.json({ error: "Thư mục nhập local chưa sẵn sàng." }, { status: 503 });
  const mediaPath = join(folder, randomUUID() + extension);
  let bytes = 0;
  const validateSize = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > limit) callback(new Error("Upload too large"));
      else callback(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(request.body as ReadableStream), validateSize,
      createWriteStream(mediaPath, { flags: "wx", mode: 0o600 }), { signal: request.signal });
    if (!bytes) throw new Error("Empty upload");
    return Response.json({ mediaPath });
  } catch {
    await rm(mediaPath, { force: true }).catch(() => undefined);
    return Response.json({ error: "Không lưu được tệp. Giới hạn mỗi tệp là 100 MB." }, { status: 400 });
  }
}
