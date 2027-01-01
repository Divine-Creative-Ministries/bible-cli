/** Playing a recording with whatever this computer has for it, so nothing has to be installed on a Mac or in Windows. */
import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { inHome } from '@bible-cli/account';
import { AUDIO_HOME, VOICES, type VoiceId } from '@bible-cli/scripture/voices';
import { from } from './mp3.ts';

type Player = [program: string, ...args: string[]];
const PLAYERS: Player[] = [
  ['afplay'],
  ['mpv', '--no-video', '--no-terminal', '--no-config'],
  ['ffplay', '-nodisp', '-autoexit', '-loglevel', 'quiet'],
  ['mpg123', '-q'],
];
const has = (program: string): boolean =>
  (process.env.PATH ?? '').split(delimiter).some((folder) => {
    try {
      accessSync(join(folder, program), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
// the file's name reaches it as a variable, so nothing in it can be taken for a command
const WINDOWS = `Add-Type -AssemblyName presentationCore; $p = New-Object System.Windows.Media.MediaPlayer; $p.Open([uri]$env:BIBLE_CLI_SOUND); while (-not $p.NaturalDuration.HasTimeSpan) { Start-Sleep -Milliseconds 20 }; $p.Play(); while ($p.Position -lt $p.NaturalDuration.TimeSpan) { Start-Sleep -Milliseconds 100 }`;

export function findPlayer(): Player | null {
  if (process.platform === 'win32') return ['powershell', '-NoProfile', '-NonInteractive', '-Command', WINDOWS];
  return PLAYERS.find(([program]) => has(program)) ?? null;
}

const FOLDER = inHome('audio');
/** Chapters kept for the next time. More would fill a disk without anybody having asked for it. */
const KEPT = 6;
const nameOf = (voice: VoiceId, book: number, chapter: number) => `${voice}-${book}-${chapter}.mp3`;

/** A chapter's recording, from this computer when it was heard lately. */
export async function recording(voice: VoiceId, book: number, chapter: number, stop?: AbortSignal): Promise<Uint8Array> {
  const file = join(FOLDER, nameOf(voice, book, chapter));
  try {
    return readFileSync(file);
  } catch {
    // it has to come down first
  }
  const r = await fetch(`${AUDIO_HOME}/${VOICES.find((v) => v.id === voice)!.path(book, chapter)}`, { signal: stop });
  if (!r.ok) throw new Error(`The recording didn’t come (${r.status}).`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  try {
    mkdirSync(FOLDER, { recursive: true });
    // all there under its own name, or not there
    writeFileSync(`${file}.${process.pid}`, bytes);
    renameSync(`${file}.${process.pid}`, file);
    const old = readdirSync(FOLDER)
      .filter((f) => f.endsWith('.mp3') && !f.startsWith('now-'))
      .map((f) => ({ f, at: statSync(join(FOLDER, f)).mtimeMs }))
      .sort((a, b) => b.at - a.at)
      .slice(KEPT);
    for (const { f } of old) rmSync(join(FOLDER, f), { force: true });
  } catch {
    // a full disk only means that it's fetched again
  }
  return bytes;
}

/** A player takes this long to be heard, about. */
const STARTS_IN = 0.18;

/** One recording at a time. Stopping it ends the program that plays it, so it starts again from a new copy. */
export class Speaker {
  private playing: { child: ChildProcess; at: number; since: number } | null = null;
  private readonly player: Player;
  private readonly file = join(FOLDER, `now-${process.pid}.mp3`);
  private readonly bye = () => void this.playing?.child.kill();
  constructor(player: Player) {
    this.player = player;
    process.once('exit', this.bye);
  }
  get on(): boolean {
    return !!this.playing;
  }
  /** How far into the recording it is. Null while nothing plays. */
  get time(): number | null {
    return this.playing && this.playing.at + Math.max(0, (Date.now() - this.playing.since) / 1000 - STARTS_IN);
  }
  /** `over` when it got to its end, `failed` when the player couldn't play it. */
  play(sound: Uint8Array, at: number, over: () => void, failed: () => void): void {
    this.stop();
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(this.file, from(sound, at));
    const [program, ...args] = this.player;
    const child = spawn(program, process.platform === 'win32' ? args : [...args, this.file], { stdio: 'ignore', windowsHide: true, env: { ...process.env, BIBLE_CLI_SOUND: this.file } });
    const mine = (this.playing = { child, at, since: Date.now() });
    const done = (how: () => void) => {
      if (this.playing !== mine) return;
      this.playing = null;
      how();
    };
    child.once('error', () => done(failed));
    child.once('exit', (code) => done(code === 0 ? over : failed));
  }
  stop(): void {
    const was = this.playing;
    this.playing = null;
    was?.child.kill();
  }
  end(): void {
    this.stop();
    process.off('exit', this.bye);
    rmSync(this.file, { force: true });
  }
}
