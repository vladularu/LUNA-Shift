/** One wait per serialized publication. Backgrounding or cancellation wakes it immediately. */
export function createWidgetWorkPause() {
  let resume: (() => void) | undefined;
  function pause(): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        if (resume === finish) resume = undefined;
        resolve();
      };
      resume = finish;
      if (typeof requestIdleCallback === "function") requestIdleCallback(finish, { timeout: 50 });
      else setTimeout(finish, 0);
    });
  }
  return { pause, wake: () => resume?.() };
}

/** A step cannot be interrupted, so both elapsed time and a step count bound each turn. */
export async function prepareWidgetWork<T>(
  work: Generator<void, T>,
  {
    isCurrent,
    foreground = () => true,
    pause = createWidgetWorkPause().pause,
    clock = () => performance.now(),
    onSlice = (_duration: number) => {},
  }: {
    readonly isCurrent: () => boolean;
    readonly foreground?: () => boolean;
    readonly pause?: () => Promise<void>;
    readonly clock?: () => number;
    readonly onSlice?: (duration: number) => void;
  },
): Promise<T | null> {
  try {
    while (isCurrent()) {
      if (foreground()) await pause();
      if (!isCurrent()) return null;
      const started = clock();
      let steps = 0;
      try {
        do {
          if (!isCurrent()) return null;
          const next = work.next();
          if (next.done) return next.value;
          steps += 1;
        } while (!foreground() || (steps < 32 && clock() - started < 4));
      } finally {
        onSlice(Math.max(0, clock() - started));
      }
    }
    return null;
  } finally {
    work.return(undefined as never);
  }
}
