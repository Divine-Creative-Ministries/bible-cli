/**
 * One icon set for the phone app, the desktop app and the website: circles, stems
 * and straight cuts on a 24-unit grid, like Compass Sans. Each is one path, drawn
 * as a line 2 units wide with round ends. The Bible is the one that isn't: that's
 * the logo itself.
 */
import { cursorBox, fanPath } from './fan.ts';

const circle = 'M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 0 1 0-17z';
const shield = 'M12 3.5l7 2.6v5.2c0 4.4-2.9 7.6-7 9.2c-4.1-1.6-7-4.8-7-9.2V6.1z';
const eye = 'M3 12s3.2-6 9-6s9 6 9 6s-3.2 6-9 6s-9-6-9-6zM12 9.6a2.4 2.4 0 1 1 0 4.8a2.4 2.4 0 0 1 0-4.8z';
const link = 'M9.5 14.5l5-5M8 11l-2.6 2.6a3.5 3.5 0 0 0 5 5L13 16M16 13l2.6-2.6a3.5 3.5 0 0 0-5-5L11 8';
const { x, y, width, height } = cursorBox('small');

/** The logo is filled in, not drawn as a line, and it's in its own numbers: 300 across, in the middle of a square. */
export const LOGO_BOX = '0 -75 300 300';

export const icons = {
  bible: `${fanPath.small}M${x} ${y}h${width}v${height}h${-width}Z`,
  journal: 'M6 3.5h12v17H6zM9.5 8.5h5M9.5 12h5M9.5 15.5h2.5',
  questions: 'M12 3.5a8.5 8.5 0 1 1-4.6 15.65L3.5 20.5l1.35-3.9A8.5 8.5 0 0 1 12 3.5zM9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.8-1.1 1.6M12 16.2v.1',
  plans: `${circle}M8.4 12.2l2.5 2.5l4.8-5.2`,
  agents: 'M3.5 5h17v14h-17zM7.5 9.5l2.7 2.5l-2.7 2.5M13 14.7h3.8',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13zM15.3 15.3L20.5 20.5',
  close: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
  up: 'M6.5 14.5L12 9l5.5 5.5',
  down: 'M6.5 9.5L12 15l5.5-5.5',
  left: 'M14.5 5.5L8 12l6.5 6.5',
  right: 'M9.5 5.5L16 12l-6.5 6.5',
  return: 'M8.5 5L4 9.5L8.5 14M4 9.5h10.5a5 5 0 0 1 0 10H10',
  refs: 'M4 19.5h16M12 19.5V9M12 19.5L5.5 12.5M12 19.5l6.5-7M12 5.4a1.3 1.3 0 1 1 0 .1M3.4 9.8a1.3 1.3 0 1 1 0 .1M18 9.8a1.3 1.3 0 1 1 0 .1',
  around: `${circle}M15.6 8.4l-2.1 5.1l-5.1 2.1l2.1-5.1z`,
  more: 'M5.5 12v.1M12 12v.1M18.5 12v.1',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.6 4.6L19 7.4',
  share: 'M12 15V3.8M7.8 7.6L12 3.6l4.2 4M5 12.5V20h14v-7.5',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  eye,
  eyeOff: `${eye}M4.5 19.5l15-15`,
  note: 'M5 4h14v11l-5 5H5zM19 15h-5v5M8.5 8.5h7M8.5 12h4',
  folder: 'M3.5 5h6.2l2.3 3h8.5v11h-17z',
  link,
  unlink: `${link}M4 4l16 16`,
  settings: 'M4 7h9M17 7h3M15 5a2 2 0 1 1 0 4a2 2 0 0 1 0-4zM4 17h3M11 17h9M9 15a2 2 0 1 1 0 4a2 2 0 0 1 0-4z',
  list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5v.1M4.5 12v.1M4.5 17.5v.1',
  numbers: 'M10.5 6.5H20M10.5 12H20M10.5 17.5H20M4.2 5l1.5-.9v4.3M3.9 15.9c.4-1.2 2.7-1.1 2.5.4c-.1.9-1.6 1.6-2.5 2.7h2.7',
  indent: 'M4 5.5h16M11.5 10H20M11.5 14H20M4 18.5h16M4 9.4l3.2 2.6L4 14.6',
  outdent: 'M4 5.5h16M11.5 10H20M11.5 14H20M4 18.5h16M7.2 9.4L4 12l3.2 2.6',
  trash: 'M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4',
  send: 'M20.5 3.5L3.5 10.2l7 3.3l3.3 7zM10.5 13.5l4-4',
  compare: 'M3.5 5h17v14h-17zM12 5v14',
  split: 'M4.5 3.5h15v17h-15zM4.5 12h15',
  scan: 'M4 8.5v-4h4M16 4.5h4v4M20 15.5v4h-4M8 19.5H4v-4M7.5 9.8h9M7.5 14.2h5.5',
  torch: 'M7.5 3.5h9v4.5l-2.2 3v9.5H9.7V11L7.5 8zM7.5 7.5h9M12 13v2.2',
  original: 'M3.5 7h9.5M8.2 4.5V7M10.8 7c0 4-2.8 7-6.3 8.5M5.6 7c.5 3.3 3 6 5.6 7.2M11.8 20l4.3-10.5L20.5 20M13.4 16.4h5.5',
  download: 'M12 4v11M7.5 11l4.5 4.5l4.5-4.5M5 19.5h14',
  restore: 'M12 15.5v-11M7.5 9l4.5-4.5L16.5 9M5 19.5h14',
  inStep: 'M5 8.5h13M14.5 5L18 8.5L14.5 12M19 15.5H6M9.5 12L6 15.5L9.5 19',
  info: `${circle}M12 11v5M12 8v.1`,
  live: 'M12 10.7a1.3 1.3 0 1 1 0 2.6a1.3 1.3 0 0 1 0-2.6zM8.1 15.9a5.5 5.5 0 0 1 0-7.8M15.9 8.1a5.5 5.5 0 0 1 0 7.8M5.3 18.7a9.5 9.5 0 0 1 0-13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4',
  clock: `${circle}M12 7.5V12l3 2.2`,
  pen: 'M4.5 19.5l1-4.2L16.3 4.5l3.2 3.2L8.7 18.5zM13.8 7l3.2 3.2',
  heart: 'M12 19.5s-7.5-4.4-7.5-9.9a4.1 4.1 0 0 1 7.5-2.3a4.1 4.1 0 0 1 7.5 2.3c0 5.5-7.5 9.9-7.5 9.9z',
  shield,
  shieldCheck: `${shield}M9 11.8l2.2 2.2l3.9-4.2`,
  shieldOff: `${shield}M9.4 9.4l5.2 5.2M14.6 9.4l-5.2 5.2`,
  people: 'M9 5a3 3 0 1 1 0 6a3 3 0 0 1 0-6zM3.5 19c0-3 2.4-5 5.5-5s5.5 2 5.5 5M15.5 5.3a3 3 0 0 1 0 5.4M17 14.3c2.1.6 3.5 2.3 3.5 4.7',
  signIn: 'M14 4.5h5.5v15H14M4 12h11M11 8l4 4l-4 4',
  signOut: 'M10 4.5H4.5v15H10M10 12h10M16.5 8l4 4l-4 4',
  message: 'M4 5h16v11.5h-9L6.5 20v-3.5H4z',
  mail: 'M3.5 5.5h17v13h-17zM3.5 7.5l8.5 6l8.5-6',
  key: 'M8 7.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 0 1 0-9zM12.5 12h8M17 12v3.6M20.5 12v2.6',
  none: `${circle}M6 18L18 6`,
  external: 'M13 5h6v6M19 5l-9 9M10 6H5v13h13v-5',
  phone: 'M7 3.5h10v17H7zM11 17.6h2',
  computer: 'M4 5h16v10.5H4zM2.5 19h19M9.5 15.5V19M14.5 15.5V19',
  keypad: 'M4 6.5h16v11H4zM8 10.2v.1M12 10.2v.1M16 10.2v.1M8 13.8v.1M12 13.8v.1M16 13.8v.1',
  play: 'M8 5.2v13.6L18.6 12z',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  back: 'M18.5 6v12L10 12zM6 6v12',
  next: 'M5.5 6v12l8.5-6zM18 6v12',
  listen: 'M4.5 14.5V12a7.5 7.5 0 0 1 15 0v2.5M4.5 14h3v5.5h-3zM16.5 14h3v5.5h-3z',
  mic: 'M12 3.5a3 3 0 0 1 3 3v4.5a3 3 0 0 1-6 0V6.5a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M9 20.5h6',
  quiz: 'M4.5 5h15v14h-15zM8 9.2l1.4 1.4l2.4-2.6M14.5 9.5h2M8 14.6l1.4 1.4l2.4-2.6M14.5 14.9h2',
  say: 'M4 9.5v5h3.4l5.1 4v-13l-5.1 4zM15.6 9.4a4 4 0 0 1 0 5.2M18.2 6.8a7.6 7.6 0 0 1 0 10.4',
  moon: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z',
  bell: 'M6.5 16.5v-6a5.5 5.5 0 0 1 11 0v6l1.5 1.5H5zM10.3 20.5h3.4',
  picture: 'M4 4.5h16v15H4zM4 16l4.5-4.5l3.5 3.5l2.5-2.5l5.5 5.5M15.5 8.6a1.2 1.2 0 1 1 0 .1',
  widget: 'M4 4h7v7H4zM13.5 4H20v7h-6.5zM4 13.5h16V20H4z',
  sun: 'M12 8a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM12 3v1.6M12 19.4V21M3 12h1.6M19.4 12H21M5.6 5.6l1.2 1.2M17.2 17.2l1.2 1.2M18.4 5.6l-1.2 1.2M6.8 17.2l-1.2 1.2',
} as const;
export type IconName = keyof typeof icons;
