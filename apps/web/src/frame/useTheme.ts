/** Light, dark, or whatever the device is on. public/light.js puts it on before the first paint. */
import { useSyncExternalStore } from 'react';

export type Light = 'system' | 'light' | 'dark';
const KEY = 'bible-cli:light';
const dark = matchMedia('(prefers-color-scheme: dark)');
const hears = new Set<() => void>();

function read(): Light {
  try {
    const kept = localStorage.getItem(KEY);
    return kept === 'light' || kept === 'dark' ? kept : 'system';
  } catch {
    return 'system';
  }
}
let mode = read();
function put(): void {
  const night = mode === 'dark' || (mode === 'system' && dark.matches);
  document.documentElement.classList.toggle('dark', night);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#12131c' : '#f3ecdd');
}
dark.addEventListener('change', put);
put();

export function setAppearanceMode(m: Light): void {
  mode = m;
  try {
    if (m === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, m);
  } catch {
    // it holds until the page is closed
  }
  put();
  hears.forEach((f) => f());
}
/** the engine has colors of its own to set as well. Here it's one thing */
export const setTheme = (_: Light): void => undefined;
export const useTheme = (): { appearanceMode: Light } => ({
  appearanceMode: useSyncExternalStore(
    (f) => (hears.add(f), () => void hears.delete(f)),
    () => mode,
  ),
});
