"use client";

import { useEffect, useRef, useState } from "react";

type CaptureIdentity = { handle: string; origin: string };
type CaptureDevices = MediaDevices & {
  setCaptureHandleConfig?: (config: { handle: string; exposeOrigin: boolean; permittedOrigins: string[] }) => void;
};
type CaptureTrack = MediaStreamTrack & { getCaptureHandle?: () => CaptureIdentity | null };

export default function LocalAudio() {
  const active = useRef<MediaStream | null>(null);
  const recording = useRef<MediaRecorder | null>(null);
  const request = useRef(0);
  const [source, setSource] = useState("");
  const [file, setFile] = useState<File>();
  const [uploadedPath, setUploadedPath] = useState("");
  const [uploading, setUploading] = useState(false);
  const [output, setOutput] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [status, setStatus] = useState("Chưa ghi");
  const [busy, setBusy] = useState(false);

  useEffect(() => () => {
    request.current += 1;
    active.current?.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source); }, [source]);
  useEffect(() => () => { if (output) URL.revokeObjectURL(output); }, [output]);

  function stop() {
    request.current += 1;
    if (recording.current?.state === "recording") recording.current.stop();
    active.current?.getTracks().forEach((track) => track.stop());
    active.current = null;
    setBusy(false);
  }

  async function upload() {
    if (!file || !authorized) return;
    setUploading(true);
    setUploadedPath("");
    try {
      const response = await fetch("/editorial/local-audio/upload", { method: "POST", body: file,
        headers: { "x-media-name": "media" + file.name.slice(file.name.lastIndexOf(".")), "x-asr-rights": "confirmed" } });
      const result = await response.json() as { mediaPath?: string; error?: string };
      if (!response.ok || !result.mediaPath) throw new Error(result.error || "Không lưu được tệp local.");
      setUploadedPath(result.mediaPath);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Không lưu được tệp local.");
    } finally {
      setUploading(false);
    }
  }

  async function start() {
    const devices = navigator.mediaDevices as CaptureDevices | undefined;
    if (!source || !authorized || !devices?.getDisplayMedia || !devices.setCaptureHandleConfig ||
        typeof MediaRecorder !== "function" || !MediaRecorder.isTypeSupported("audio/webm")) {
      setStatus("Cần tệp được cấp quyền và trình duyệt hỗ trợ ghi audio của tab này.");
      return;
    }
    const attempt = ++request.current;
    const handle = crypto.randomUUID();
    let stream: MediaStream | undefined;
    setBusy(true);
    setOutput("");
    setStatus("Đang chờ chọn tab và chia sẻ audio");
    try {
      devices.setCaptureHandleConfig({ handle, exposeOrigin: true, permittedOrigins: [location.origin] });
      stream = await devices.getDisplayMedia({ audio: true, video: true });
      if (attempt !== request.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const video = stream.getVideoTracks()[0] as CaptureTrack | undefined;
      const identity = video?.getCaptureHandle?.();
      const audio = stream.getAudioTracks()[0];
      if (identity?.origin !== location.origin || identity.handle !== handle || !audio) {
        throw new Error("Hãy chọn chính tab này và bật chia sẻ audio.");
      }
      active.current = stream;
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(new MediaStream([audio]), { mimeType: "audio/webm" });
      recording.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        const result = new Blob(chunks, { type: recorder.mimeType });
        if (result.size) setOutput(URL.createObjectURL(result));
        setStatus(result.size ? "Đã dừng ghi. Tệp sẵn sàng lưu trên máy." : "Đã dừng ghi. Không có audio.");
      };
      stream.getTracks().forEach((track) => track.addEventListener("ended", stop, { once: true }));
      video?.addEventListener("capturehandlechange", stop, { once: true });
      recorder.start(1000);
      setStatus("Đang ghi audio của tab này");
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      setBusy(false);
      setStatus(error instanceof DOMException ? "Chưa cấp quyền chia sẻ tab hoặc trình duyệt không hỗ trợ."
        : error instanceof Error ? error.message : "Không thể bắt đầu capture.");
    }
  }

  return <main className="mx-auto grid max-w-2xl gap-4 p-6">
    <h1 className="text-xl font-semibold">Thử ghi audio từ tệp được cấp quyền</h1>
    <input aria-label="Tệp media local" type="file" accept=".mp4,.mp3,.wav,.webm" disabled={busy || uploading}
      onChange={(event) => {
        const file = event.target.files?.[0];
        setFile(file);
        setUploadedPath("");
        setSource(file ? URL.createObjectURL(file) : "");
        setOutput("");
        setAuthorized(false);
      }} />
    {source && <video src={source} controls className="w-full" />}
    <label>
      <input type="checkbox" checked={authorized} disabled={busy}
        onChange={(event) => setAuthorized(event.target.checked)} />
      {" "}Tôi có quyền xử lý audio và công bố học liệu từ tệp này.
    </label>
    <div className="flex gap-3">
      <button type="button" disabled={busy || uploading || !file || !authorized} onClick={() => void upload()}>
        {uploading ? "Đang lưu tệp" : "Lưu tệp vào thư mục ASR local"}
      </button>
      <button type="button" disabled={busy || !source || !authorized} onClick={() => void start()}>Bắt đầu chia sẻ tab</button>
      <button type="button" disabled={!busy} onClick={stop}>Dừng</button>
    </div>
    <p role="status">{status}</p>
    {uploadedPath && <p>Đường dẫn mediaPath cho hàng chờ <code>{uploadedPath}</code></p>}
    {output && <a href={output} download="authorized-tab-audio.webm">Lưu audio WebM trên máy</a>}
  </main>;
}
