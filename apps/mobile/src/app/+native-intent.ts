import { linkIn } from '@/lib/linkIn';

/**
 * Links from outside, before the router sees them. A login in the browser comes
 * back as biblecli://signed-in, which the code that opened the browser is waiting
 * for (sync/logins.ts), so there's no page to go to.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (!/^(biblecli:\/\/)?\/?signed-in(\?|$)/.test(path)) return linkIn(path);
  // the phone closed the app meanwhile, and the secret that login needs went with it
  return initial ? '/sign-in?late=1' : null;
}
