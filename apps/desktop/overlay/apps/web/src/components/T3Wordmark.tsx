/** Their mark isn't ours to show. Where a page of theirs had it, ours goes there. */
import { cursorBox, fanPath } from '@bible-cli/open-light/fan';
import type { SVGProps } from 'react';

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 300 150" xmlns="http://www.w3.org/2000/svg">
      <path d={fanPath.small} fill="var(--b-fan)" />
      <rect {...cursorBox('small')} fill="var(--b-cursor)" />
    </svg>
  );
}
