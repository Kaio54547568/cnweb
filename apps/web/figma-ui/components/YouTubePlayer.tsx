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
    let correctedStart = false;
    let seeking = false;
    const limit = segmentEnd === null ? Infinity : segmentEnd - segmentStart;
    const clamp = (seconds: number) => Math.max(0, Math.min(seconds, limit));
    const position = () => clamp((player?.getCurrentTime?.() ?? segmentStart) - segmentStart);
    const duration = () => segmentEnd === null
      ? Math.max(0, (player.getDuration?.() ?? 0) - segmentStart) : limit;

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
                  if (position() >= limit) {
                    seeking = true;
                    player.seekTo(segmentStart, true);
                  }
                  player.playVideo();
                },
                pause: () => player.pauseVideo(),
                seek: (seconds) => {
                  seeking = true;
                  player.seekTo(segmentStart + clamp(seconds), true);
                },
                getTime: position,
                getDuration: duration,
                setRate: (rate) => player.setPlaybackRate?.(rate),
              };
              callbacks.current.onReady(controls, duration());
              timer = window.setInterval(() => {
                const seconds = player?.getCurrentTime?.();
                if (typeof seconds !== "number") return;
                const state = player.getPlayerState?.();
                if (state === 0) return; // The end event already delivered the final sample.
                if (state === 1) {
                  if (segmentEnd !== null && seconds >= segmentEnd) player.pauseVideo();
                  else if (!correctedStart && seconds < segmentStart - 1) {
                    correctedStart = true;
                    seeking = true;
                    player.seekTo(segmentStart, true);
                  }
                }
                callbacks.current.onTime(position(), seeking || state === 3);
                seeking = state === 3;
              }, 250);
            },
            onStateChange: (event: { data: number }) => {
              if (cancelled) return;
              if (event.data === 3) seeking = true;
              if (event.data === 0) {
                callbacks.current.onTime(duration() || position(), seeking, "ended");
                seeking = false;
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
