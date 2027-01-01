// Keeping something that isn't on the page up to date: a widget on the home screen, or a watch.

/** One at a time, so two rounds never read and write the same thing at once. A round asked for meanwhile runs once, after. */
export function steadily(work: () => unknown, failed: () => void): () => void {
  let running = false;
  let again = false;
  return async function run() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      try {
        await work();
      } catch {
        failed();
      }
    } while (again);
    running = false;
  };
}

/** Waits for a pause, so a run of changes is written once. */
export function soon(work: () => void, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(work, ms);
  };
}
