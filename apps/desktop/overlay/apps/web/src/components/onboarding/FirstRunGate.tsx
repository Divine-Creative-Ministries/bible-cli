/** Nothing to go through first: our own welcome is laid over the window once (bible/Welcome.tsx). */
import { type ComponentProps, useEffect } from 'react';
import { completeOnboarding } from '../../onboarding/firstRun';
import type { FirstRunGate as Theirs } from './FirstRunGate.upstream';

export function FirstRunGate({ children }: ComponentProps<typeof Theirs>) {
  useEffect(() => void completeOnboarding().catch(() => undefined), []);
  return children;
}
