// Before the first paint, so a dark page never flashes light. src/frame/useTheme.ts has the rest.
try {
  var kept = localStorage.getItem('bible-cli:light');
  if (kept === 'dark' || (kept !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark');
} catch (e) {}
