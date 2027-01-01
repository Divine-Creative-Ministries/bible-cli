import { router } from 'expo-router';
import { openAt } from '@/components/reader/travel';
import type { Arrival, EditPlace } from '@/data/user';

/** To what an agent changed. */
export function openPlace(to: EditPlace) {
  if (to.to === 'verses') openAt(to.start, { end: to.end });
  else if (to.to === 'colors') router.push('/legend');
  else if (to.to === 'deleted') router.push('/deleted');
  else if (to.to === 'folder') router.navigate({ pathname: '/journal', params: { folder: to.id } });
  else openArrival({ kind: to.to, id: to.id });
}

/** To something an agent made, wherever that kind of thing lives. */
export function openArrival(n: Pick<Arrival, 'kind' | 'id' | 'where'>) {
  if (n.where) openPlace(n.where);
  else if (n.kind === 'research') router.push({ pathname: '/research/[id]', params: { id: n.id } });
  else if (n.kind === 'note') router.push({ pathname: '/note', params: { id: n.id } });
  else if (n.kind === 'plan' || n.kind === 'guide') router.navigate({ pathname: '/plan/[id]', params: { id: n.id } });
  else if (n.kind === 'widget') router.push({ pathname: '/my-widget', params: { id: n.id } });
  else router.push({ pathname: '/question/[id]', params: { id: n.id } });
}
