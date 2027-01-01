/** Android's calendar and clock come up over the page (PickIn.android.tsx). An iPhone's are on the line itself, so there's nothing to open. */
export interface Pick {
  mode: 'date' | 'time';
  at: Date;
  /** the last day there is to pick */
  most?: Date;
  onPick: (d: Date) => void;
  onClose: () => void;
}

export function PickIn(_: Pick) {
  return null;
}
