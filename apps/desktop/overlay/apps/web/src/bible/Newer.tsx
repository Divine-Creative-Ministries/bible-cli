/** At the foot of the sidebar, when there's a newer version of the app: one line, and the one thing to do about it. */
import { useEffect, useState } from 'react';
import { Btn } from './art';
import { desk, onNews } from './desk';
import { tell } from './state';

type Update = Awaited<ReturnType<typeof desk.update>>;

export function Newer() {
  const [now, set] = useState<Update | null>(null);
  useEffect(() => {
    const look = () => void desk.update().then(set, () => undefined);
    look();
    return onNews((n) => {
      if (n.kind !== 'update') return;
      look();
      if (n.says) tell(n.says);
    });
  }, []);
  if (now?.is !== 'ready' && now?.is !== 'out') return null;
  const ready = now.is === 'ready';
  return (
    <div className="b-newer" role="status">
      <span>{ready ? `Version ${now.version} is ready` : `Version ${now.version} is out`}</span>
      <Btn small onClick={() => void (ready ? desk.restart() : desk.open('https://biblecli.org/#get'))}>
        {ready ? 'Restart' : 'Get it'}
      </Btn>
    </div>
  );
}
