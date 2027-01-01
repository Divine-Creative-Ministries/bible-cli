import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { dayOf, timeOf } from '@bible-cli/study/days';

/** Today, by this phone's calendar. A page that's open past midnight, or that you come back to the next morning, has the new day. */
export function useToday(): string {
  const [today, setToday] = useState(() => dayOf(Date.now()));
  useEffect(() => {
    const look = () => setToday(dayOf(Date.now()));
    const back = AppState.addEventListener('change', (s) => s === 'active' && look());
    // twelve hours after noon, and a minute
    const midnight = setTimeout(look, Math.max(60_000, timeOf(today) + 43_260_000 - Date.now()));
    return () => {
      back.remove();
      clearTimeout(midnight);
    };
  }, [today]);
  return today;
}
