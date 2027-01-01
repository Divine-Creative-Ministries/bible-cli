/** The page a browser opens. Coming back from Apple or Google, it's only there to say so. */
import { BACK, LOGIN_CHANNEL } from './behind/talk.ts';

if (location.pathname === BACK) {
  // the window that started the login is listening. Nobody else can hear this, and the ticket is no use without its secret
  const channel = new BroadcastChannel(LOGIN_CHANNEL);
  channel.postMessage(location.search.slice(1));
  history.replaceState(null, '', BACK);
  const p = document.createElement('p');
  p.className = 'web-back';
  p.textContent = 'You can close this window and go back to Bible CLI.';
  document.getElementById('root')!.append(p);
  void import('./frame/web.css');
  setTimeout(() => window.close(), 300);
} else void import('./app.tsx');
