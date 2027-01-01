// what the pages ask. It's there before anything is drawn, but not always before their files run: a build puts those in an order of its own
import './bridge.ts';
import './frame/base.css';
import './frame/fonts.css';
import '~/bible/look.css';
import '~/bible/hear.css';
import '~/bible/say.css';
import './frame/web.css';
import { createRoot } from 'react-dom/client';
import { Room } from './frame/Room.tsx';

createRoot(document.getElementById('root')!).render(<Room />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
