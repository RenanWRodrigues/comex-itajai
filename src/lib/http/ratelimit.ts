/**
 * Token bucket: holds up to `perMinute` tokens (allowing that burst) and refills one token every 60 000 / perMinute ms.
 * The clock is injectable so tests and fake timers control time.
 */
export type Bucket = {
  /** Takes a token if one is available. */
  tryTake(): boolean;
  /** Milliseconds until a token is available (0 = now). */
  waitMs(): number;
  /** Waits (with the given sleep) until a token is available, then takes it. */
  take(sleep: (ms: number) => Promise<void>): Promise<void>;
};

/**
 * `burst` = how many requests may go at once (default `perMinute`). `burst: 1` spaces every request evenly
 * (60 000 / perMinute ms apart) — for sources that count requests per minute strictly (Portal Único).
 */
export function createBucket({
  perMinute,
  burst,
  now = () => Date.now(),
}: {
  perMinute: number;
  burst?: number;
  now?: () => number;
}): Bucket {
  if (!(perMinute > 0)) throw new RangeError('perMinute deve ser maior que zero');
  if (burst !== undefined && !(burst >= 1)) throw new RangeError('burst deve ser pelo menos 1');
  const capacity = burst ?? perMinute;
  const msPerToken = 60_000 / perMinute;
  let tokens = capacity;
  let last = now();

  const refill = () => {
    const t = now();
    if (t > last) {
      tokens = Math.min(capacity, tokens + (t - last) / msPerToken);
      last = t;
    }
  };

  const bucket: Bucket = {
    tryTake() {
      refill();
      // Tolerance for float rounding of the refill.
      if (tokens >= 1 - 1e-9) {
        tokens = Math.max(0, tokens - 1);
        return true;
      }
      return false;
    },
    waitMs() {
      refill();
      return tokens >= 1 - 1e-9 ? 0 : Math.ceil((1 - tokens) * msPerToken);
    },
    async take(sleep) {
      while (!bucket.tryTake()) await sleep(bucket.waitMs());
    },
  };
  return bucket;
}
