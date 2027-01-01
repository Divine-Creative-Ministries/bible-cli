/**
 * Our part of the background process. It runs before T3 Code's: it says where
 * things are kept, and then waits to be told that the window is open and the
 * engine is running.
 */
import './where.ts';
import { app } from 'electron';
import { found, makeWay } from './agents.ts';
import { does, lookForUpdate } from './desk.ts';
import { goMenu, undoItem } from './menu.ts';
import { serve } from './serve.ts';

/** ours, from package.json, and T3 Code's, from upstream.json: make.mjs writes them in */
declare const VERSION: string;
declare const UNDER: string;

// T3 Code's part calls these: see apps/desktop/edits.mjs
Object.assign(globalThis, { bibleCli: { makeWay, engine: found, version: VERSION, under: UNDER, menu: goMenu(does), undo: undoItem(does), update: lookForUpdate } });
void app.whenReady().then(serve);
