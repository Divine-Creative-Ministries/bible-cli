/** What of the engine's own settings belongs in a Bible app: who runs it, how you type to it, and how you talk to it. */
const OURS: ReadonlySet<string> = new Set(['/settings/providers', '/settings/chat', '/settings/voice']);
export const inSettings = (path: string): boolean => OURS.has(path);

/** There's one desk on one computer here, so nothing asks which project a setting is for. */
export const ONE_DESK: boolean = true;
