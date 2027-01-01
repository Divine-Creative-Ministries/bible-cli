/**
 * A part of the app that's fetched the first time somebody asks for it. When it
 * doesn't come, because there's no connection, or a newer version is out and the
 * file this page knew is gone, that's said where it would have been, and the rest
 * goes on working.
 */
import { type ComponentType, type ReactNode, useEffect, useRef, useState } from 'react';
import { Btn } from './art';

/** `without` is what to show when it didn't come, around the words that say so. */
export function late<P extends object>(get: () => Promise<ComponentType<P>>, without: (sorry: ReactNode, props: P) => ReactNode = (sorry) => sorry): ComponentType<P> {
  let Here: ComponentType<P> | null = null;
  return function Late(props: P) {
    const [is, setIs] = useState<'coming' | 'here' | 'lost'>(Here ? 'here' : 'coming');
    const asked = useRef(0);
    const ask = () => {
      asked.current++;
      setIs('coming');
      get().then(
        (part) => ((Here = part), setIs('here')),
        () => setIs('lost'),
      );
    };
    useEffect(() => {
      if (!Here) ask();
    }, []);
    if (Here) return <Here {...props} />;
    if (is !== 'lost') return null;
    return without(
      <div className="b-empty" role="alert">
        <h2>This part didn’t come</h2>
        <p className="b-soft">Check your connection. What you’ve saved is still here.</p>
        <div style={{ marginTop: 18 }}>
          {/* some browsers remember a file that didn't come until the page is loaded again */}
          <Btn kind="main" onClick={() => (asked.current > 1 ? location.reload() : ask())}>
            {asked.current > 1 ? 'Load Bible CLI again' : 'Try again'}
          </Btn>
        </div>
      </div>,
      props,
    );
  };
}
