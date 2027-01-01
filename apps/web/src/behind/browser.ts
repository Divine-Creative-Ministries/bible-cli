/** What your other devices call this one: "Chrome on Mac". */
export function browserName(agent: string): string {
  const browser = /\bEdg(?:A|iOS)?\//.test(agent) ? 'Edge' : /\bOPR\//.test(agent) ? 'Opera' : /\bFirefox\/|\bFxiOS\//.test(agent) ? 'Firefox' : /\bSamsungBrowser\//.test(agent) ? 'Samsung Internet' : /\bChrome\/|\bCriOS\//.test(agent) ? 'Chrome' : /\bSafari\//.test(agent) ? 'Safari' : 'Browser';
  const on = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /CrOS/.test(agent) ? 'Chromebook' : /Mac OS X/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return on ? `${browser} on ${on}` : browser;
}
