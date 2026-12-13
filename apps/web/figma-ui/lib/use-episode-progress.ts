import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { endpoints, type ApiEpisode } from "./api";

const empty: ReadonlyMap<string, number> = new Map();

// Keep results only for this mounted list and account. Zero also means a
// successful lookup, so pagination need not request unwatched episodes again.
export function useEpisodeProgress(items: readonly ApiEpisode[]) {
  const { data, status } = useSession();
  const accountId = status === "authenticated" ? data?.accountId : undefined;
  const [cache, setCache] = useState<{ accountId: string; positions: ReadonlyMap<string, number> }>();
  const positions = cache && cache.accountId === accountId ? cache.positions : empty;

  useEffect(() => {
    if (!accountId) {
      setCache(undefined);
      return;
    }
    const missing = items.map(({ id }) => id).filter((id) => !positions.has(id));
    if (!missing.length) return;
    const controller = new AbortController();
    const requests = [];
    for (let i = 0; i < missing.length; i += 32) {
      requests.push(endpoints.checkpoints(controller.signal, missing.slice(i, i + 32)));
    }
    Promise.all(requests).then((results) => {
      if (controller.signal.aborted) return;
      const next = new Map(positions);
      for (const id of missing) next.set(id, 0);
      for (const result of results) {
        for (const cp of result.items) next.set(cp.episodeId, cp.positionMs / 1000);
      }
      setCache({ accountId, positions: next });
    }).catch(() => {
      // Progress is optional. Leave failed IDs uncached for the next page.
    });
    return () => controller.abort();
  }, [accountId, items, positions]);

  return positions;
}
