import { useRef } from "react";
import type { PlayerControls } from "./YouTubePlayer";

export function LicensedMediaPlayer({ url, startSeconds, segmentStart, segmentEnd, onReady, onTime,
  onPlayingChange, onError }: {
  url: string;
  startSeconds: number;
  segmentStart: number;
  segmentEnd: number | null;
  onReady: (controls: PlayerControls, duration: number) => void;
  onTime: (seconds: number, discontinuity?: boolean, action?: "ended") => void;
  onPlayingChange: (playing: boolean) => void;
  onError: (message: string) => void;
}) {
  const element = useRef<HTMLVideoElement>(null);
  const clampingEnd = useRef(false);
  return <video ref={element} src={url} controls playsInline preload="metadata"
    className="absolute inset-0 h-full w-full bg-black"
    onLoadedMetadata={(event) => {
      const player = event.currentTarget;
      const duration = () => Math.max(0, Math.min(segmentEnd ?? Infinity, player.duration) - segmentStart);
      const seek = (seconds: number) => { player.currentTime = segmentStart + Math.max(0, Math.min(duration(), seconds)); };
      seek(startSeconds < duration() ? startSeconds : 0);
      onReady({
        play: () => { if (player.currentTime >= segmentStart + duration()) seek(0);
          void player.play().catch(() => onError("Không phát được video nguồn.")); },
        pause: () => player.pause(), seek, getTime: () => player.currentTime - segmentStart, getDuration: duration,
        setRate: (rate) => { player.playbackRate = rate; },
      }, duration());
    }}
    onSeeking={({ currentTarget: player }) => {
      if (!clampingEnd.current || player.currentTime !== segmentEnd) {
        clampingEnd.current = false;
        onTime(Math.max(0, player.currentTime - segmentStart), true);
      }
    }}
    onSeeked={({ currentTarget: player }) => {
      if (!clampingEnd.current || player.currentTime !== segmentEnd) {
        onTime(Math.max(0, player.currentTime - segmentStart), true);
      }
      clampingEnd.current = false;
    }}
    onTimeUpdate={(event) => {
      const player = event.currentTarget;
      if (player.currentTime < segmentStart) player.currentTime = segmentStart;
      if (segmentEnd !== null && player.currentTime >= segmentEnd) {
        // Report the last interval before clamping. The corrective seek is not a user jump.
        if (!clampingEnd.current) onTime(segmentEnd - segmentStart, player.seeking, "ended");
        player.pause();
        if (player.currentTime > segmentEnd) {
          clampingEnd.current = true;
          player.currentTime = segmentEnd;
        }
        return;
      }
      onTime(Math.max(0, player.currentTime - segmentStart), player.seeking);
    }}
    onPlaying={() => onPlayingChange(true)}
    onPause={() => onPlayingChange(false)}
    onEnded={({ currentTarget: player }) => {
      onTime(Math.max(0, Math.min(player.currentTime, segmentEnd ?? Infinity) - segmentStart), player.seeking, "ended");
      onPlayingChange(false);
    }}
    onError={() => onError("Không phát được video nguồn. Bạn vẫn có thể đọc phụ đề.")}
  />;
}
