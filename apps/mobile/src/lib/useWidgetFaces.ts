import { useEffect, useMemo, useState } from 'react';
import { dayNumberOf, type WidgetDesign, type WidgetFace } from '@bible-cli/api-schema';
import { quote } from '@/data/quote';
import { useSettings } from '@/data/settings';
import { widgetFaces } from '@/data/user';
import { stoppedAt } from '@/widgets/build';
import { useRevision } from './store';

/** What these designs show today, in the translation you read. Null until the words are looked up; after that the last ones stay while new ones come. */
export function useWidgetFaces(designs: readonly WidgetDesign[] | null): WidgetFace[] | null {
  const translation = useSettings((s) => s.translation);
  const position = useSettings((s) => s.position);
  const place = useSettings((s) => s.place);
  // all that a part can follow
  const kept = [useRevision('questions'), useRevision('highlights'), useRevision('legend'), useRevision('notes'), useRevision('plans')].join();
  const key = JSON.stringify(designs?.map(({ name, look, blocks }) => ({ name, look, blocks })) ?? null);
  const wanted = useMemo(() => JSON.parse(key) as WidgetDesign[] | null, [key]);
  const [faces, setFaces] = useState<WidgetFace[] | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    void widgetFaces(wanted, dayNumberOf(new Date()), (at) => quote(translation, at.start, at.end), stoppedAt(position, place)).then((f) => on && setFaces(f));
    return () => {
      on = false;
    };
  }, [wanted, translation, position, place, kept]);
  return faces;
}
