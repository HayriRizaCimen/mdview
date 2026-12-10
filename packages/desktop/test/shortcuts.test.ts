import { readFileSync } from 'node:fs';
import { resolve } from 'node:path'; // vitest runs in the package directory
import { describe, expect, it } from 'vitest';
import { shortcutAction } from '../src/shortcuts.js';

const key = (key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) => ({
  key, ctrlKey: false, metaKey: false, shiftKey: false, ...mods,
});

describe('shortcutAction', () => {
  it('maps Ctrl (Windows/Linux) and Cmd (macOS) the same way', () => {
    expect(shortcutAction(key('o', { ctrlKey: true }))).toBe('open');
    expect(shortcutAction(key('o', { metaKey: true }))).toBe('open');
    expect(shortcutAction(key('W', { metaKey: true }))).toBe('close-tab');
    expect(shortcutAction(key('L', { ctrlKey: true, shiftKey: true }))).toBe('toggle-theme');
    expect(shortcutAction(key('Tab', { ctrlKey: true, shiftKey: true }))).toBe('prev-tab');
    expect(shortcutAction(key('F5'))).toBe('reload');
    expect(shortcutAction(key('O', { ctrlKey: true, shiftKey: true }))).toBe('open-folder');
    expect(shortcutAction(key('E', { metaKey: true, shiftKey: true }))).toBe('export-html');
    expect(shortcutAction(key('p', { ctrlKey: true }))).toBe('print');
  });

  it('ignores plain keys and unknown combinations', () => {
    expect(shortcutAction(key('o'))).toBeUndefined();
    expect(shortcutAction(key('f', { ctrlKey: true, shiftKey: true }))).toBeUndefined();
    expect(shortcutAction(key('x', { ctrlKey: true }))).toBeUndefined();
  });

  it('every menu id in menu.rs has a matching action in main.ts', () => {
    const menu = readFileSync(resolve('src-tauri/src/menu.rs'), 'utf8');
    const main = readFileSync(resolve('src/main.ts'), 'utf8');
    const ids = [...menu.matchAll(/\("([a-z-]+)", "[^"]+", "[^"]+"\)/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(main, id).toMatch(new RegExp(`['"]?${id}['"]?: `));
  });
});
