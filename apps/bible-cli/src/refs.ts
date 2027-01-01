/** Several references written as one, the way people and assistants write them. */

/** "Ruth 1:8, 2:20, 22" as a person writes it: each part with the book, and the chapter, it leaves out. */
export function eachRef(refs: string): string[] {
  let book = '';
  let chapter = '';
  return refs
    .split(/[,;]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((part) => {
      const bare = /^\d+(?=[:.]\d|\s*$|\s*[-–])/.test(part);
      const whole = !bare || !book ? part : /^\d+[:.]\d/.test(part) || !chapter ? `${book} ${part}` : `${book} ${chapter}:${part}`;
      const m = /^((?:[1-3]\s*)?[A-Za-z.\s]+?)\s*(\d+)?(?:([:.])\d|[-–]|$)/.exec(whole);
      if (m) {
        book = m[1]!;
        chapter = m[3] ? m[2]! : '';
      }
      return whole;
    });
}
