/** The words of a chapter as they're spoken. The web app shows them the same way, so how they're cut is in @bible-cli/scripture. */
export * from '@bible-cli/scripture/spoken';

/** Which of these has started last, or -1 before the first. */
export function lastBegun(starts: number[], time: number): number {
  'worklet';
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (starts[middle]! <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}
