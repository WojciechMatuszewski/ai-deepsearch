import { env } from "~/env";
import Redis from "ioredis";
import { setTimeout } from "timers/promises";
import { withTracing } from "~/server/hooks";

export const redis = new Redis(env.REDIS_URL);

const CACHE_EXPIRY_SECONDS = 60 * 60 * 6; // 6 hours
const CACHE_KEY_SEPARATOR = ":";

// export const cacheWithRedis = <TFunc extends (...args: any[]) => Promise<any>>(
//   keyPrefix: string,
//   fn: TFunc,
// ): TFunc => {
//   return (async (...args: Parameters<TFunc>) => {
//     const key = `${keyPrefix}${CACHE_KEY_SEPARATOR}${JSON.stringify(args)}`;
//     const cachedResult = await redis.get(key);
//     if (cachedResult) {
//       console.log(`Cache hit for ${key}`);
//       return JSON.parse(cachedResult);
//     }

//     const result = await fn(...args);
//     await redis.set(key, JSON.stringify(result), "EX", CACHE_EXPIRY_SECONDS);
//     return result;
//   }) as TFunc;
// };

export const cacheWithRedis = <TArgs extends Array<unknown>, TReturn>(
  func: (...args: TArgs) => Promise<TReturn>,
  {
    name,
    keyArgs = (...args) => args,
  }: { name: string; keyArgs?: (...args: TArgs) => unknown },
): ((...args: TArgs) => Promise<TReturn>) => {
  return async (...args: TArgs) => {
    const key = `${name}${CACHE_KEY_SEPARATOR}${JSON.stringify(keyArgs(...args))}`;
    const cachedResult = await redis.get(key);
    if (cachedResult) {
      console.log(`Cache hit for ${key}`);
      return JSON.parse(cachedResult) as TReturn;
    }

    const result = await func(...args);
    await redis.set(key, JSON.stringify(result), "EX", CACHE_EXPIRY_SECONDS);
    return result;
  };
};

// export const cacheWithRedis = <<TArgs extends Array<unknown>, TReturn>() => {}
// export function withTracing

export const recordRateLimit = withTracing(
  async ({ windowMs, keyPrefix }: { windowMs: number; keyPrefix: string }) => {
    const { windowStart } = calculateWindow({
      nowTimestampMs: Date.now(),
      windowMs,
    });
    const key = `${keyPrefix}:${windowStart}`;

    const pipeline = redis.pipeline();
    pipeline.incr(key);
    pipeline.expire(key, Math.ceil(windowMs / 1000));

    const result = await pipeline.exec();
    if (!result) {
      throw new Error("Redis pipeline execution failed");
    }
  },
  { name: "recordRateLimit" },
);

export type RateLimitConfig = {
  maxRequests: number;
  windowMs: number;
  maxRetries: number;
  keyPrefix: string;
};

export const checkRateLimit = withTracing(
  async ({ maxRequests, windowMs, maxRetries, keyPrefix }: RateLimitConfig) => {
    const { windowStart, nextWindowStart } = calculateWindow({
      nowTimestampMs: Date.now(),
      windowMs,
    });
    const key = `${keyPrefix}:${windowStart}`;
    const { allowed, remaining } = await checkRateLimitOnce({
      maxRequests,
      key,
    });

    let retriesMade = 0;
    const retry = async () => {
      if (allowed) {
        return true;
      }

      const waitTime = nextWindowStart - Date.now();
      if (waitTime > 0) {
        await setTimeout(waitTime);
      }

      if (retriesMade >= maxRetries) {
        return false;
      }

      const { windowStart: retryWindowStart } = calculateWindow({
        nowTimestampMs: Date.now(),
        windowMs,
      });
      const key = `${keyPrefix}:${retryWindowStart}`;
      const checkResult = await checkRateLimitOnce({ maxRequests, key });
      if (checkResult.allowed) {
        return true;
      }

      retriesMade += 1;
      return retry();
    };

    return {
      allowed,
      remaining,
      retry,
    };
  },
  { name: "checkRateLimit" },
);

async function checkRateLimitOnce({
  maxRequests,
  key,
}: {
  maxRequests: number;
  key: string;
}) {
  const rawNumRequests = (await redis.get(key)) ?? "0";
  const numRequests = parseInt(rawNumRequests);

  console.log("checking", {
    key,
    maxRequests,
    numRequests,
  });

  const remaining = Math.max(0, maxRequests - numRequests);
  const allowed = numRequests <= maxRequests;
  return { allowed, remaining };
}

function calculateWindow({
  nowTimestampMs,
  windowMs,
}: {
  nowTimestampMs: number;
  windowMs: number;
}) {
  const windowStart = Math.floor(nowTimestampMs / windowMs) * windowMs;
  const nextWindowStart = windowStart + windowMs;

  return { windowStart, nextWindowStart };
}
