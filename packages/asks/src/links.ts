/**
 * biblecli:// links, the same ones the phone opens: an agent's page asking to be
 * let in, a device showing its code, or something an agent just saved.
 */
import { readLink, type PassageLink } from '@bible-cli/study/links';
import { appPage } from '@bible-cli/study/openLinks';

export type Link =
  | PassageLink
  | { to: 'approve' | 'add-device'; code: string }
  | { to: 'note' | 'report' | 'question' | 'folder'; id: string }
  /** all of them, or one, opened up */
  | { to: 'plans'; id?: string }
  | { to: 'devices' | 'my-widget' };

export function linkIn(url: string): Link | null {
  let at: URL;
  try {
    at = new URL(url);
  } catch {
    return null;
  }
  // biblecli-dev is the same app while it's being worked on
  if (!/^biblecli(-dev)?:$/.test(at.protocol)) return null;
  const code = at.searchParams.get('code') ?? '';
  const id = at.host === 'note' ? (at.searchParams.get('id') ?? '') : at.pathname.slice(1);
  switch (at.host) {
    case 'approve':
    case 'add-device':
      return /^[A-Za-z0-9-]{8,9}$/.test(code) ? { to: at.host, code } : null;
    case 'note':
    case 'research':
    case 'question':
      return /^[\w-]{1,64}$/.test(id) ? { to: at.host === 'research' ? 'report' : at.host, id } : null;
    case 'journal': {
      const folder = at.searchParams.get('folder') ?? '';
      return /^[\w-]{1,64}$/.test(folder) ? { to: 'folder', id: folder } : null;
    }
    case 'plans': {
      const plan = at.searchParams.get('plan') ?? '';
      return { to: 'plans', ...(/^[\w-]{1,64}$/.test(plan) ? { id: plan } : {}) };
    }
    case 'devices':
    case 'my-widget':
      return { to: at.host };
    default:
      return null;
  }
}

/** One of our https:// links, which is what an agent asks to have open with. */
export function siteLink(url: string): Link | null {
  const page = appPage(url);
  if (page) return linkIn(`biblecli://${page}`);
  const link = readLink(url);
  return link?.to === 'passage' ? link : null;
}
