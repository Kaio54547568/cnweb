/** One writer per mounted viewer/episode. Seeking backwards is intentional. */
export function createCheckpointWriter(write: (positionMs: number) => Promise<unknown>) {
  let pending: number | undefined;
  let flight: Promise<void> | undefined;
  let confirmed: number | undefined;

  async function drain() {
    while (pending !== undefined) {
      const position = pending;
      pending = undefined;
      if (confirmed !== undefined && Math.abs(position - confirmed) < 1_000) continue;
      try {
        await write(position);
        confirmed = position;
      } catch {
        // A lost response may still have committed. Allow the next event to retry.
        confirmed = undefined;
      }
    }
    flight = undefined;
  }

  return {
    save(seconds: number) {
      if (!Number.isFinite(seconds) || seconds < 1) return flight;
      pending = Math.round(seconds * 1_000);
      if (!flight) {
        flight = Promise.resolve().then(drain);
      }
      return flight;
    },
    hasSaved: () => confirmed !== undefined,
  };
}
