/**
 * One Durable Object per thing that's counted for a day (limits.ts): one for
 * each connection, under a keyed hash, and one for everyone. It holds a number
 * and when the day is over, and then nothing.
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env.ts';
import { add, type Count } from './limits.ts';

const COUNT = 'count';

export class Meter extends DurableObject<Env> {
  /** Counts it if it fits under `most`, and says whether it did. */
  async take(n: number, most: number): Promise<boolean> {
    const was = (await this.ctx.storage.get<Count>(COUNT)) ?? null;
    const now = add(was, n, most, Date.now());
    if (!now) return false;
    await this.ctx.storage.put(COUNT, now);
    if (now.until !== was?.until) await this.ctx.storage.setAlarm(now.until);
    return true;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
