import { preloadYouTubeApi } from "../components/YouTubePlayer";

// Start loading the player and the screen together on intent, before navigation.
export function preloadWatch() {
  void import("../screens/WatchScreen").catch(() => undefined);
  void preloadYouTubeApi().catch(() => undefined);
}
