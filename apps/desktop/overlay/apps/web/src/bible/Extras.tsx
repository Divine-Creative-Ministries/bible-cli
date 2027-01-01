/** What the engine underneath brings to our pages: the agents that run here, and the credit it's owed. The web app has its own of these (apps/web/src/frame/Extras.tsx). */
import { useNavigate } from '@tanstack/react-router';
import { APP_VERSION } from '~/branding';
import { AgentsSection } from '~/components/onboarding/WelcomePage';
import { updateClientSettings, useClientSettings } from '~/hooks/useSettings';
import { usePrimaryEnvironmentId } from '~/state/environments';
import { Head } from './Account';
import { Cursor, Icon, SwitchRow } from './art';
import { desk, useDesk } from './desk';
import { ListenButton } from './Listening';
import { go, tell } from './state';

export const ENGINE = `{{T3 Code}} ${APP_VERSION}`;

/** The ones that run here, with your own sign-ins. The setting up is the engine's own. */
export function Here() {
  const environment = usePrimaryEnvironmentId();
  return environment ? (
    <div className="b-here">
      <AgentsSection environmentId={environment} label="this computer" isPrimary setupInstanceId={undefined} onImportSourceEnabled={() => undefined} />
    </div>
  ) : (
    <p className="b-soft">
      Starting <Cursor blink />
    </p>
  );
}

/** How they run, in Settings. */
export function EngineRows() {
  const navigate = useNavigate();
  const told = useClientSettings((s) => s.notificationMode !== 'off');
  const tellMe = async (on: boolean) => {
    if (on && (await Notification.requestPermission()) !== 'granted') return tell('Allow notifications for Bible CLI in your computer’s settings first');
    await updateClientSettings({ notificationMode: on ? 'notifications' : 'off' });
  };
  return (
    <section>
      <Head>Agents</Head>
      <div className="b-rows">
        <SwitchRow title="Tell me when an answer is ready" says="Or when an agent needs something from you, while you’re in another app." on={told} set={(on) => void tellMe(on)} />
        <button type="button" className="b-row" onClick={() => go({ room: 'agents' })}>
          <Icon name="agents" size={20} />
          <div style={{ flex: 1 }}>
            <h3>Your agents</h3>
            <p className="b-soft b-note">Which ones you use, and what they can see and save</p>
          </div>
          <Icon name="right" size={16} />
        </button>
        <button type="button" className="b-row" onClick={() => void navigate({ to: '/settings/providers' })}>
          <Icon name="settings" size={20} />
          <div style={{ flex: 1 }}>
            <h3>How they run</h3>
            <p className="b-soft b-note">Sign-ins, models, typing and talking, in the engine underneath, which is {{T3 Code}}’s</p>
          </div>
          <Icon name="right" size={16} />
        </button>
      </div>
    </section>
  );
}

/** Under About: whether newer versions of this app come by themselves. */
export function Updates() {
  const { now: off, again } = useDesk(async () => (await desk.setting('updates')) === false, []);
  return off === undefined ? null : (
    <div className="b-rows" style={{ marginTop: 10 }}>
      <SwitchRow title="Keep it up to date" says="New versions come by themselves, and start the next time you open the app." on={!off} set={(on) => void desk.keepSetting('updates', on).then(again)} />
    </div>
  );
}

/** More at the top of the page. The browser reads aloud from there. */
export const PageExtras = ListenButton;
/** More under how the page looks. */
export const LooksMore = (_: { close: () => void }): null => null;

export function EngineCredit() {
  return (
    <p style={{ marginTop: 8 }}>
      The talks run on an unofficial fork based on the {{T3 Code}} source code, used under the MIT License. It isn’t made, endorsed or supported by T3 Tools.{' '}
      <button type="button" className="b-link" onClick={() => void desk.open('https://github.com/pingdotgg/t3code')}>
        The original
      </button>
    </p>
  );
}
/** Their license, word for word: it asks to go wherever the code does. */
const MIT = [
  'Copyright (c) 2026 T3 Tools Inc.',
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
  'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
];
export function EngineLicense({ close }: { close: () => void }) {
  const navigate = useNavigate();
  return (
    <div style={{ padding: '13px 16px' }}>
      <h3>{{T3 Code}}</h3>
      <p className="b-note">MIT License</p>
      <p className="b-note b-soft">This app is an unofficial fork based on the {{T3 Code}} source code.</p>
      {MIT.map((words) => (
        <p key={words} className="b-note b-soft" style={{ marginTop: 8 }}>
          {words}
        </p>
      ))}
      <button type="button" className="b-link b-note" style={{ marginTop: 8 }} onClick={() => (close(), void navigate({ to: '/settings/open-source-licenses' }))}>
        Everything it’s built from
      </button>
    </div>
  );
}
