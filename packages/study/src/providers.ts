/**
 * The AI apps Bible CLI works with: how each one adds a connector, and how a
 * passage gets to it. Every connection is the same standard one (MCP with
 * OAuth); only the way in differs. Steps checked 2026-12-23. Apps move their
 * buttons, so the words here say what to look for rather than where it sits.
 */
import { agentApp, type AgentAppId } from '@bible-cli/api-schema';
import type { ArtName } from './providerArt.ts';

export type ProviderId = AgentAppId;

export interface Step {
  text: string;
  /** what to put on the clipboard, or send to a computer */
  copy?: { label: string; value: string };
  open?: { label: string; url: string };
}

export interface Provider {
  id: ProviderId;
  name: string;
  art: ArtName;
  /** where its connector is set up */
  setUp: 'phone' | 'computer';
  /** one line for the list */
  line: string;
  steps: (server: string) => Step[];
  /** worth knowing before starting */
  note?: string;
  /** a chat app a passage can be handed to; the rest pick things up from the inbox */
  chat?: {
    androidPackage?: string;
    /** opens it with the message already typed, where that works */
    prefill?: (text: string) => string;
    /** longest message that fits in the link */
    max?: number;
    /** opens it empty, for pasting */
    web?: string;
  };
}

export const CONNECTOR_NAME = 'Bible CLI';

const address = (server: string) => ({ label: 'Copy the address', value: server });
const approve: Step = { text: 'It opens a Bible CLI page with a number on it. Come back here and choose the same number.' };
const json = (server: string) => JSON.stringify({ mcpServers: { biblecli: { url: server } } }, null, 2);

export const PROVIDERS: readonly Provider[] = [
  {
    id: 'claude',
    name: 'Claude',
    art: 'claude',
    setUp: 'phone',
    line: 'The quickest: everything is filled in for you',
    steps: (server) => [
      {
        text: 'Open Claude’s connector page. The name and address are already filled in.',
        open: { label: 'Open Claude', url: `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(CONNECTOR_NAME)}&connectorUrl=${encodeURIComponent(server)}` },
      },
      { text: 'Choose Add, then Connect.' },
      approve,
    ],
    chat: { androidPackage: 'com.anthropic.claude', prefill: (t) => `https://claude.ai/new?q=${encodeURIComponent(t)}`, max: 1500, web: 'https://claude.ai/new' },
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    art: 'chatgpt',
    setUp: 'phone',
    line: 'Set up on its website, then use it anywhere',
    steps: (server) => [
      { text: 'Copy the Bible CLI address.', copy: address(server) },
      { text: 'Open ChatGPT’s plugins page in your browser, choose +, then Add custom MCP server.', open: { label: 'Open ChatGPT', url: 'https://chatgpt.com/plugins' } },
      { text: `Name it ${CONNECTOR_NAME}, paste the address, pick OAuth, and choose Create.` },
      approve,
    ],
    note: 'ChatGPT only offers this on its website, and which plans include it keeps changing. Once it’s added, it works in the app too.',
    chat: { androidPackage: 'com.openai.chatgpt', prefill: (t) => `https://chatgpt.com/?q=${encodeURIComponent(t)}`, max: 1500, web: 'https://chatgpt.com/' },
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    art: 'gemini',
    setUp: 'phone',
    line: 'Add it as a custom app on the web',
    steps: (server) => [
      { text: 'Copy the Bible CLI address.', copy: address(server) },
      { text: 'Open Gemini’s connectors page in your browser, choose Custom, and paste the address.', open: { label: 'Open Gemini', url: 'https://gemini.google.com/customize/connectors' } },
      approve,
    ],
    note: 'Google has been adding this gradually. If you don’t see Custom, it hasn’t reached your account or country yet.',
    chat: { androidPackage: 'com.google.android.apps.bard', web: 'https://gemini.google.com/app' },
  },
  {
    id: 'grokbot',
    name: 'Grok Bot',
    art: 'grokbot',
    setUp: 'computer',
    line: 'Add it in the desktop app, or just ask the Bot',
    steps: (server) => [
      { text: 'In Grok Bot on your computer, open Connect apps, then Add a custom connector.' },
      { text: 'Choose Remote HTTPS and paste the Bible CLI address.', copy: address(server) },
      approve,
    ],
    note: 'You can also send the address to your Bot in a chat and ask it to connect.',
    // the one link of these its maker documents
    chat: { androidPackage: 'ai.x.grok.bot', prefill: (t) => `grokbot://app/v1/prompt?text=${encodeURIComponent(t)}`, max: 1000 },
  },
  {
    id: 'grok',
    name: 'Grok',
    art: 'grok',
    setUp: 'phone',
    line: 'Add it on grok.com',
    steps: (server) => [
      { text: 'Copy the Bible CLI address.', copy: address(server) },
      { text: 'Open Grok’s connectors page, choose New Connector, then Custom, and paste the address.', open: { label: 'Open Grok', url: 'https://grok.com/connectors' } },
      approve,
    ],
    chat: { androidPackage: 'ai.x.grok', web: 'https://grok.com/' },
  },
  {
    id: 'hermes',
    name: 'Hermes Agent',
    art: 'hermes',
    setUp: 'computer',
    line: 'One command in your terminal',
    steps: (server) => [
      { text: 'Run this where Hermes lives.', copy: { label: 'Copy the command', value: `hermes mcp add biblecli --url ${server} --auth oauth` } },
      approve,
    ],
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    art: 'perplexity',
    setUp: 'phone',
    line: 'Add it as a remote connector on the web',
    steps: (server) => [
      { text: 'Copy the Bible CLI address.', copy: address(server) },
      { text: 'Open Perplexity’s plugins page in your browser. Choose Add custom, then Add MCP connector, then Remote.', open: { label: 'Open Perplexity', url: 'https://www.perplexity.ai/computer/plugins' } },
      { text: `Name it ${CONNECTOR_NAME} and paste the address. Under Advanced, pick OAuth. Add it, then choose Connect.` },
      approve,
    ],
    note: 'Custom connectors may need one of Perplexity’s paid plans.',
    chat: { androidPackage: 'ai.perplexity.app.android', web: 'https://www.perplexity.ai/' },
  },
  {
    id: 'mistral',
    name: 'Mistral Vibe',
    art: 'mistral',
    setUp: 'phone',
    line: 'Add it as a custom connector on the web',
    steps: (server) => [
      { text: 'Copy the Bible CLI address.', copy: address(server) },
      { text: 'In Vibe, open Connectors, choose Add Connector, then the Custom MCP Connector tab.', open: { label: 'Open Vibe', url: 'https://chat.mistral.ai/' } },
      { text: 'Name it biblecli, with no spaces, paste the address, and choose Connect.' },
      approve,
    ],
    note: 'Vibe is what Mistral now calls Le Chat.',
    chat: { androidPackage: 'ai.mistral.chat', web: 'https://chat.mistral.ai/chat' },
  },
  {
    id: 'claudecode',
    name: 'Claude Code',
    art: 'claudecode',
    setUp: 'computer',
    line: 'One command in your terminal',
    steps: (server) => [
      { text: 'Run this in your terminal.', copy: { label: 'Copy the command', value: `claude mcp add --transport http biblecli ${server}` } },
      { text: 'In Claude Code, type /mcp, pick biblecli, and sign in.' },
      approve,
    ],
  },
  {
    id: 'codex',
    name: 'Codex',
    art: 'codex',
    setUp: 'computer',
    line: 'One command in your terminal',
    steps: (server) => [
      { text: 'Run this in your terminal. It opens your browser to sign in.', copy: { label: 'Copy the command', value: `codex mcp add biblecli --url ${server}` } },
      approve,
    ],
    note: 'If your browser doesn’t open, run codex mcp login biblecli.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    art: 'cursor',
    setUp: 'computer',
    line: 'Paste a few lines into its settings',
    steps: (server) => [
      { text: 'In Cursor’s settings, open MCP and add a new server. Paste this.', copy: { label: 'Copy the settings', value: json(server) } },
      { text: 'Choose Connect next to biblecli.' },
      approve,
    ],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    art: 'copilot',
    setUp: 'computer',
    line: 'For Copilot’s agent mode',
    steps: (server) => [
      { text: 'Open the Command Palette and run MCP: Add Server. Choose HTTP and paste the address.', copy: address(server) },
      approve,
    ],
  },
];

export const providerById = (id: string | null | undefined): Provider | null => PROVIDERS.find((p) => p.id === id) ?? null;

/** The app behind a name an agent gave for itself. It's only a label: a name proves nothing. */
export const providerNamed = (name: string | null | undefined): Provider | null => providerById(agentApp(name));
