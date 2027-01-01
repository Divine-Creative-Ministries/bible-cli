/** Where this window is, and so what's said about it. The desktop app has its own (~/bible/place). */
export const HERE: string = 'this browser';
export const THIS: string = 'This browser';
/** they run in their own apps, and reach your study from there */
export const AGENTS_RUN_HERE: boolean = false;
/** The browser needs ⌘L, ⌘N, ⌘[ and the numbers for itself. */
export const keyIsOurs = (key: string): boolean => ['K', 'C', 'Enter', 'B', 'I'].includes(key);
/** what you do to something on the screen, as the start of a sentence */
export const CLICK: string = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
/** On a phone there's no room beside the page, so what's around a passage lies over it (web.css). */
export const covers = (): boolean => innerWidth < 760;
/** how what's only here could be gone */
export const IF_LOST: string = 'if this browser forgets it';
/** where Apple's and Google's own pages come up */
export const LOGIN_PAGE: { title: string; where: string } = { title: 'Finish in the other window', where: 'in a window of its own' };
/** Logging out takes your study off the browser, when all of it is in the account: somebody else may be next. */
export const LOG_OUT_CLEARS: boolean = true;
/** its picture, for the phone's or the computer's own controls of what's playing */
export const FACE = '/icon-512.png';
/** the browser keeps its buttons to itself */
export const FRAMED: boolean = false;
/** the giving page */
export const GIVE = 'https://biblecli.org/give/';
/** a note can be spoken here, where the browser can (~/bible/mic) */
export const RECORDS: boolean = true;
