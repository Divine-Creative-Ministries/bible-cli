/** Where this window is, and so what's said about it. The web app has its own (apps/web/src/frame/place.ts). */
export const HERE: string = 'this computer';
export const THIS: string = 'This computer';
/** agents run in this window, next to the page */
export const AGENTS_RUN_HERE: boolean = true;
/** A browser keeps some shortcuts for itself. Nothing here does. */
export const keyIsOurs = (_key: string): boolean => true;
/** what you do to something on the screen, as the start of a sentence */
export const CLICK: string = 'Click';
/** On a phone there's no room beside the page, so what's around a passage lies over it. A window here always has some. */
export const covers = (): boolean => false;
/** how what's only here could be gone */
export const IF_LOST: string = 'if you lose this computer';
/** where Apple's and Google's own pages come up */
export const LOGIN_PAGE: { title: string; where: string } = { title: 'Finish in your browser', where: 'in your browser' };
/** Logging out takes your study off a browser, where somebody else may be next. A computer keeps it: the terminal reads the same one. */
export const LOG_OUT_CLEARS: boolean = false;
/** its picture, for the computer's own controls of what's playing */
export const FACE = '/icon-512x512.png';
/** the window has its own buttons in the corner */
export const FRAMED: boolean = true;
/** The microphone isn't asked for in this window. What's recorded on a phone or in a browser plays here. */
export const RECORDS: boolean = false;
