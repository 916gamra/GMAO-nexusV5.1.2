/**
 * @file mutationLock.ts
 * @module core/concurrency/mutationLock
 * @description
 * FIFO serialized mutation lock with a bounded execution TTL watchdog.
 *
 * Preserves strict in-order execution for concurrent mutations while preventing
 * permanent head-of-line deadlocks if a critical section stalls indefinitely.
 */

export const DEFAULT_MUTATION_LOCK_TTL_MS = 15_000;

export class MutationLockTimeoutError extends Error {
  public readonly code = 'MUTATION_LOCK_TIMEOUT';
  public readonly timeoutMs: number;
  public readonly lockLabel: string;

  constructor(lockLabel: string, timeoutMs: number) {
    super(`Mutation lock '${lockLabel}' timed out after ${timeoutMs}ms.`);
    this.name = 'MutationLockTimeoutError';
    this.timeoutMs = timeoutMs;
    this.lockLabel = lockLabel;
  }
}

export interface SerializedMutationLock {
  withLock: <T>(fn: () => Promise<T>, timeoutMsOverride?: number) => Promise<T>;
  isLocked: () => boolean;
  getQueueDepth: () => number;
}

/**
 * Creates a FIFO serialized mutation lock with a per-task TTL watchdog.
 * If an active task exceeds `timeoutMs`, its promise rejects with `MutationLockTimeoutError`
 * and the lock advances to the next queued caller so the server cannot deadlock.
 */
export function createSerializedMutationLock(options?: {
  timeoutMs?: number;
  label?: string;
}): SerializedMutationLock {
  const defaultTimeoutMs =
    typeof options?.timeoutMs === 'number' &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? Math.floor(options.timeoutMs)
      : DEFAULT_MUTATION_LOCK_TTL_MS;
  const label = options?.label || 'state-mutation';

  let tail: Promise<void> = Promise.resolve();
  let pendingCount = 0;

  const withLock = <T>(
    fn: () => Promise<T>,
    timeoutMsOverride?: number
  ): Promise<T> => {
    const effectiveTimeoutMs =
      typeof timeoutMsOverride === 'number' &&
      Number.isFinite(timeoutMsOverride) &&
      timeoutMsOverride > 0
        ? Math.floor(timeoutMsOverride)
        : defaultTimeoutMs;

    pendingCount += 1;

    const runGuarded = async (): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new MutationLockTimeoutError(label, effectiveTimeoutMs));
          }, effectiveTimeoutMs);
          if (typeof (timer as { unref?: () => void }).unref === 'function') {
            (timer as { unref: () => void }).unref();
          }
        });

        const taskPromise = Promise.resolve().then(fn);
        // Prevent unhandled rejection if `fn()` rejects after timeout has already won the race
        taskPromise.catch(() => undefined);

        return await Promise.race([taskPromise, timeoutPromise]);
      } finally {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        pendingCount = Math.max(0, pendingCount - 1);
      }
    };

    const task = tail.then(runGuarded, runGuarded);
    tail = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  };

  return {
    withLock,
    isLocked: () => pendingCount > 0,
    getQueueDepth: () => pendingCount,
  };
}
