import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

function prune(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  keyPrefix: string;
  keyGenerator?: (req: Request) => string;
}

/**
 * In-memory fixed-window rate limiter. Suitable for a single-process deployment.
 * Returns 429 with Retry-After when the limit is exceeded.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const { limit, windowMs, keyPrefix, keyGenerator } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > 10000) {
      prune(now);
    }

    const rawKey = keyGenerator ? keyGenerator(req) : req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${rawKey}`;

    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Muitas tentativas. Aguarde alguns instantes e tente novamente.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    next();
  };
}