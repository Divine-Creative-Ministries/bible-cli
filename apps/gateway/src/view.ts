/**
 * What a chat app loads to draw a report, a widget or a page of the app (MCP Apps, `ui://`). It's one
 * file with everything in it but the typefaces, which it fetches from here, and
 * the recordings.
 * packages/report-view builds it.
 */
import { CARD_VIEW_URI, CARDS_VIEW_URI, CHANGE_VIEW_URI, PAGE_VIEW_URI, PICTURES_VIEW_URI, PRACTICE_VIEW_URI, REPORT_VIEW_MIME, REPORT_VIEW_URI } from '@bible-cli/api-schema';
import { REPORT_VIEW_HTML } from '@bible-cli/report-view';
import { origin, type Env } from './env.ts';
import { audioHome } from './sound.ts';

export const VIEWS = [
  { uri: REPORT_VIEW_URI, name: 'study-report', title: 'Study report', description: 'Draws a Bible CLI study report in the chat.', mimeType: REPORT_VIEW_MIME },
  { uri: PAGE_VIEW_URI, name: 'app-page', title: 'Bible CLI', description: 'Shows a page of the Bible CLI app in the chat: a chapter, a verse, a note, a question or a plan.', mimeType: REPORT_VIEW_MIME },
  { uri: CARD_VIEW_URI, name: 'verse-card', title: 'Verse', description: 'Shows a verse, where it leads, or a Greek or Hebrew word as a card in the chat.', mimeType: REPORT_VIEW_MIME },
  { uri: CARDS_VIEW_URI, name: 'study-card', title: 'Card', description: 'Shows a card in the chat: something the user kept, everywhere the Bible says something, or passages side by side.', mimeType: REPORT_VIEW_MIME },
  { uri: PICTURES_VIEW_URI, name: 'picture-card', title: 'Picture', description: 'Draws a timeline, a family, a map, a journey, the echoes of a chapter or something dug up on a card in the chat.', mimeType: REPORT_VIEW_MIME },
  { uri: PRACTICE_VIEW_URI, name: 'practice', title: 'Practice', description: 'A quiz to take, or a verse to learn by heart, on a card in the chat.', mimeType: REPORT_VIEW_MIME },
  { uri: CHANGE_VIEW_URI, name: 'study-change', title: 'Change', description: 'Shows what an agent changed in the study, with a way to take it back.', mimeType: REPORT_VIEW_MIME },
];

export function readView(uri: unknown, env: Env): Array<Record<string, unknown>> | null {
  if (!VIEWS.some((v) => v.uri === uri)) return null;
  const home = origin(env);
  return [
    {
      uri,
      mimeType: REPORT_VIEW_MIME,
      text: REPORT_VIEW_HTML.replaceAll('__ORIGIN__', home),
      _meta: {
        // the clipboard is for copying a verse. A chat that won't share it gets the older way, or an honest no
        ui: { csp: { connectDomains: [], resourceDomains: [home, audioHome(env)] }, permissions: { clipboardWrite: {} }, prefersBorder: false },
        // ChatGPT wants a home for the page when the app is listed; others choose their own
        'openai/widgetDomain': home,
      },
    },
  ];
}
