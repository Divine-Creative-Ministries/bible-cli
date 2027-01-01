/**
 * Who answers a `bible` command. The study tools are this folder's own, and
 * start at once, for the agents and scripts that call them all day. Everything
 * else is the reader's: `bible` on its own, a passage to read, your notes,
 * asking. It's built from apps/terminal and comes along in `app/`.
 */
export const TOOLS = new Set([
  'passage', 'read', 'outline', 'study', 'search', 'compare',
  'interlinear', 'original', 'lemma', 'word', 'morph', 'grep-morph', 'syntax', 'variants',
  'survey', 'before', 'xref', 'quotes', 'parallels', 'freq', 'cooccur', 'similar', 'name', 'pattern',
  'books', 'translations', 'editions', 'licenses', 'morph-codes', 'ref', 'schema', 'sql',
  'db', 'mcp', 'agent-setup', 'import', 'doctor',
]);

/** The reader keeps its Bibles with node:sqlite, which Node has without a flag since 22.13. */
export function readerRuns(version) {
  const [major, minor] = version.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 13);
}

/** `tools`, `reader`, or `old`: it's the reader's, and this Node can't run it. */
export function route(first, { reader, version }) {
  if (!reader || TOOLS.has(first)) return 'tools';
  if (readerRuns(version)) return 'reader';
  return ['help', '--help', '-h', '--version', '-V'].includes(first) ? 'tools' : 'old';
}
