/** "Today", "Yesterday", "Tuesday", "Mar 3", and the year once it isn't this one. */
export function ago(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const days = Math.floor((now - ts) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date(now).getFullYear() ? null : { year: 'numeric' }) });
}
