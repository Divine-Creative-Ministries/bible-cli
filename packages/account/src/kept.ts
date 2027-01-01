/** What an account keeps on a device. On a computer it's a file (home.ts), and in a browser it's the browser's own storage (apps/web). */
/** What's kept between runs. Its token opens the account and its key opens the study, so only this user can read the file. */
export interface Kept {
  device_id: string;
  /** the gateway all of this is for */
  gateway: string;
  token?: string;
  /** "Private account ·7F3K", or the address of a login */
  name?: string;
  study_key?: string;
  /** The key to the study on the account this device logged out of. What was written is still here to be read, so it gives nothing away, and logging in there again opens the study */
  left_key?: string;
  /** what the agents on this computer use to reach the study */
  agents?: { id: string; token: string };
  /** accounts this computer has moved on from and couldn't tell yet. `agent` is the one that ran here */
  leaving?: Array<{ token: string; before: 'erase' | 'leave'; agent?: string }>;
}

/** Where that's kept. It's read fresh every time: another window may have changed it. */
export interface Keeps {
  read(): Partial<Kept>;
  write(change: Partial<Kept>): Partial<Kept>;
}
