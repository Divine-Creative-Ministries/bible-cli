/** Handing something on: to the clipboard, or to whatever the device shares with. */

/**
 * Copies words that take a moment to come. Safari only lets a page copy right
 * after a click, so it's handed the promise and not the words.
 */
export async function copySoon(words: Promise<string>): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': words.then((w) => new Blob([w], { type: 'text/plain' })) })]);
  } catch {
    // it takes only words that are here already, or they never came, which is said as it is
    await navigator.clipboard.writeText(await words);
  }
}

/** A phone or a tablet has a sheet of its own for sharing. At a computer, people paste. */
export const canSend = (): boolean => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
/** False when it was put away without choosing anywhere. */
export async function sendWhat(what: ShareData): Promise<boolean> {
  try {
    await navigator.share(what);
    return true;
  } catch (e) {
    const why = (e as { name?: string }).name;
    if (why === 'AbortError') return false;
    // the click it takes was too long ago, but now it's ready
    if (why === 'NotAllowedError') throw new Error('It’s ready now. Please press that again.');
    throw e;
  }
}
