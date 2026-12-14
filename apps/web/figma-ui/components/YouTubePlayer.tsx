import React, { useEffect, useRef } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<any> | null = null;
export function preloadYouTubeApi(): Promise<any> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error("Không tải được trình phát YouTube"));
      };
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

export interface PlayerControls {
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  getTime: () => number;
  getDuration: () => number;
  setRate: (rate: number) => void;
}

/**
 * Trình phát YouTube IFrame (chỉ nhúng chính thức). Mặc định ẩn thanh điều khiển gốc để dùng điều khiển
 * của Kotoba; `nativeControls` bật thanh điều khiển của YouTube (màn Xem tập kiểu transcript-video).
 */
export const YouTubePlayer: React.FC<{
  videoId: string;
  startSeconds?: number;
  segmentStart?: number;
  segmentEnd?: number | null;
  autoplay?: boolean;
  nativeControls?: boolean;
  onReady: (controls: PlayerControls, durationSeconds: number) => void;
  onDuration?: (durationSeconds: number) => void;
  onTime: (seconds: number, discontinuity?: boolean, action?: "ended") => void;
  onPlayingChange: (playing: boolean) => void;
  onError: (message: string, code?: number) => void;
}> = React.memo(({
  videoId,
  startSeconds = 0,
  segmentStart = 0,
  segmentEnd = null,
  autoplay = true,
  nativeControls = false,
  onReady,
  onDuration,
  onTime,
  onPlayingChange,
  onError,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onDuration, onTime, onPlayingChange, onError });
  callbacks.current = { onReady, onDuration, onTime, onPlayingChange, onError };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let player: any = null;
    let timer = 0;
    type Sample = { seconds: number; at: number };
    let last: Sample | undefined;
    let candidate: Sample | undefined;
    let buffered = false;
    // seekTo is asynchronous. Publish the requested time immediately, but keep
    // the exact pre-seek timestamp out of circulation until the iframe catches up.
    let pending: Sample | undefined;
    let settleUntil = 0;
    const limit = segmentEnd === null ? Infinity : segmentEnd - segmentStart;
    const clamp = (seconds: number) => Math.max(0, Math.min(seconds, limit));
    const position = () => clamp((player?.getCurrentTime?.() ?? segmentStart) - segmentStart);
    const duration = () => segmentEnd === null
      ? Math.max(0, (player.getDuration?.() ?? 0) - segmentStart) : limit;

    const seek = (seconds: number) => {
      const target = clamp(seconds);
      pending = { seconds: target, at: Date.now() };
      settleUntil = pending.at + 1500;
      candidate = undefined;
      player.seekTo(segmentStart + target, true);
      callbacks.current.onTime(target, true);
    };

    // Allow for the iframe publishing its clock less often than we poll, and
    // for delayed timer callbacks (e.g. after switching tabs or changing speed).
    const maxAdvance = (from: Sample, now: number) =>
      0.35 + Math.max(0, now - from.at) / 1000 * (player.getPlaybackRate?.() || 1);

    const sample = () => {
      if (cancelled) return;
      const state = player.getPlayerState?.();
      // Buffering alone is not a seek. In particular the first timestamp when
      // resuming can be just before the cue boundary we have already passed.
      if (state === 3) buffered = true;
      if (state !== 1 && state !== 2) return;
      const raw = player.getCurrentTime?.();
      if (!Number.isFinite(raw)) return;
      const seconds = clamp(raw - segmentStart);
      const now = Date.now();
      let discontinuity = !!pending;
      if (pending) {
        const delta = raw - segmentStart - pending.seconds;
        const stale = last?.seconds === seconds && Math.abs(delta) > 0.01;
        if (now < settleUntil && (stale || delta < -0.01 || delta > maxAdvance(pending, now))) return;
        pending = undefined;
      } else if (last && (seconds < last.seconds || seconds - last.seconds > maxAdvance(last, now))) {
        // Native scrubs do not have a dedicated event. Require a second coherent
        // sample for an unexpected clock change in *either* direction. Cached
        // duplicates while playing aren't independent evidence of a seek.
        if (!candidate || seconds < candidate.seconds || seconds - candidate.seconds > maxAdvance(candidate, now)) {
          candidate = { seconds, at: now };
          return;
        }
        if (seconds === candidate.seconds && (state === 1 || now < settleUntil) && now - candidate.at < 500) return;
        // A small negative correction is normally jitter. A repeated position
        // while paused after buffering can also be a fine native scrub.
        const backstep = last.seconds - candidate.seconds;
        if (backstep > 0 && backstep < 0.15 && !(buffered && state === 2)) return;
        discontinuity = true;
      }
      candidate = undefined;
      buffered = false;
      if (state === 1 && raw < segmentStart - 1) {
        seek(0);
        return;
      }
      last = { seconds, at: now };
      if (state === 1 && seconds >= limit) player.pauseVideo();
      callbacks.current.onTime(seconds, discontinuity);
    };

    host.innerHTML = "";
    const mount = document.createElement("div");
    host.appendChild(mount);

    preloadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(mount, {
          videoId,
          playerVars: {
            controls: nativeControls ? 1 : 0,
            disablekb: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            fs: nativeControls ? 1 : 0,
            iv_load_policy: 3,
            cc_load_policy: 0,
            start: Math.floor(segmentStart + (startSeconds >= limit ? 0 : clamp(startSeconds))),
            ...(segmentEnd !== null && { end: segmentEnd }),
            autoplay: autoplay ? 1 : 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              const controls: PlayerControls = {
                play: () => {
                  if (!pending && position() >= limit) seek(0);
                  player.playVideo();
                },
                pause: () => player.pauseVideo(),
                seek,
                getTime: position,
                getDuration: duration,
                setRate: (rate) => player.setPlaybackRate?.(rate),
              };
              callbacks.current.onReady(controls, duration());
              timer = window.setInterval(sample, 80);
            },
            onStateChange: (event: { data: number }) => {
              if (cancelled) return;
              if (event.data === 3) buffered = true;
              if (event.data === 0) {
                // A delayed end event can arrive even after the first good replay sample.
                const anchor = pending ?? last;
                const now = Date.now();
                const end = duration() || position();
                if (anchor && now < settleUntil && end - anchor.seconds > maxAdvance(anchor, now)) return;
                const discontinuity = !!pending;
                pending = last = candidate = undefined;
                settleUntil = 0;
                buffered = false;
                callbacks.current.onTime(end, discontinuity, "ended");
              }
              callbacks.current.onPlayingChange(event.data === 1 || event.data === 3);
              // Phụ đề của Kotoba đã hiện riêng: tắt phụ đề YouTube (người xem có thể đã bật CC từ trước).
              if (event.data === 1 && nativeControls) player.unloadModule?.("captions");
              if (event.data === 1) {
                const length = duration();
                if (length) callbacks.current.onDuration?.(length);
              }
            },
            onError: (event: { data: number }) => {
              if (cancelled) return;
              const embedBlocked = event.data === 101 || event.data === 150;
              callbacks.current.onError(
                embedBlocked
                  ? "Video này không cho phép phát nhúng."
                  : "Không phát được video.", event.data,
              );
            },
          },
        });
      })
      .catch((error: Error) => !cancelled && callbacks.current.onError(error.message));

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      try {
        player?.destroy?.();
      } catch {
        // Bỏ qua lỗi khi hủy trình phát
      }
      host.innerHTML = "";
    };
    // Tạo lại khi đổi video hoặc đoạn trong video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, segmentStart, segmentEnd]);

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full"
    />
  );
});
YouTubePlayer.displayName = "YouTubePlayer";
