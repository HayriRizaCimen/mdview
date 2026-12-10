/** Keyboard shortcut → action id (ids match the native menu in menu.rs). */
export function shortcutAction(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): string | undefined {
  if (e.key === 'F5') return 'reload';
  if (!(e.ctrlKey || e.metaKey)) return undefined; // Ctrl on Windows/Linux, Cmd on macOS
  if (e.key === 'Tab') return e.shiftKey ? 'prev-tab' : 'next-tab';
  const k = e.key.toLowerCase();
  if (e.shiftKey) return ({ l: 'toggle-theme', o: 'open-folder', e: 'export-html' } as Record<string, string>)[k];
  return ({ o: 'open', f: 'find', w: 'close-tab', b: 'toggle-sidebar', r: 'reload', p: 'print' } as Record<string, string>)[k];
}
