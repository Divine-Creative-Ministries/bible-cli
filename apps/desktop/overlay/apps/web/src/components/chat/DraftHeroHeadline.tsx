/** Over a talk that hasn't started: what it's about, and a few ways to begin. */
import type { ComponentProps } from 'react';
import { Hero } from '~/bible/Talk';
import type { DraftHeroHeadline as Theirs } from './DraftHeroHeadline.upstream';

export const DraftHeroHeadline = ({ draftId }: ComponentProps<typeof Theirs>) => <Hero draft={draftId} />;
