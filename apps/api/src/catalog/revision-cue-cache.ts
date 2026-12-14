import type { Cue } from '../subtitles/input';

/** Process-local LRU. The byte budget measures serialized payloads, not V8 heap. */
export class RevisionCueCache {
  private readonly entries = new Map<string, { cues: Cue[]; bytes: number }>();
  private readonly pending = new Map<string, Promise<Cue[]>>();
  private bytes = 0;
  private readonly maxEntries: number;
  private readonly maxBytes: number;

  constructor(maxEntries = 250, maxBytes = 16 * 1024 * 1024) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
  }

  get(id: string, load: () => Promise<Cue[]>): Promise<Cue[]> {
    const hit = this.entries.get(id);
    if (hit) {
      this.entries.delete(id);
      this.entries.set(id, hit);
      return Promise.resolve(hit.cues);
    }
    const flight = this.pending.get(id);
    if (flight) return flight;

    const request = Promise.resolve().then(load).then((cues) => {
      const bytes = Buffer.byteLength(JSON.stringify(cues));
      if (bytes > this.maxBytes || this.maxEntries < 1) return cues;
      while (this.entries.size >= this.maxEntries || this.bytes + bytes > this.maxBytes) {
        const oldest = this.entries.entries().next().value;
        if (!oldest) break;
        this.entries.delete(oldest[0]);
        this.bytes -= oldest[1].bytes;
      }
      this.entries.set(id, { cues, bytes });
      this.bytes += bytes;
      return cues;
    }).finally(() => this.pending.delete(id));
    this.pending.set(id, request);
    return request;
  }
}
