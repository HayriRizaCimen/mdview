import { describe, expect, it } from 'vitest';
import { samePath, Tabs } from '../src/tabs.js';
import { Recent } from '../src/recent.js';

describe('Tabs', () => {
  it('opens next to the active tab and focuses existing ones', () => {
    const t = new Tabs();
    expect(t.open('/a.md')).toBe(true);
    expect(t.open('/b.md')).toBe(true);
    t.activate(0);
    t.open('/c.md');
    expect(t.items.map((x) => x.title)).toEqual(['a.md', 'c.md', 'b.md']);
    expect(t.open('/b.md')).toBe(false);
    expect(t.active).toBe(2);
  });

  it('treats Windows paths case-insensitively', () => {
    const t = new Tabs();
    t.open('C:\\Notes\\A.md');
    expect(t.open('c:/notes/a.md')).toBe(false);
    expect(samePath('/a/B.md', '/a/b.md')).toBe(false);
  });

  it('keeps a sensible active tab when closing', () => {
    const t = new Tabs();
    ['/1.md', '/2.md', '/3.md'].forEach((p) => t.open(p));
    t.activate(2);
    t.close(0);
    expect(t.current?.path).toBe('/3.md');
    t.close();
    expect(t.current?.path).toBe('/2.md');
    t.close();
    expect(t.current).toBeUndefined();
    expect(t.active).toBe(-1);
  });

  it('cycles with wrap-around', () => {
    const t = new Tabs();
    ['/1.md', '/2.md'].forEach((p) => t.open(p));
    t.cycle(1);
    expect(t.active).toBe(0);
    t.cycle(-1);
    expect(t.active).toBe(1);
  });
});

describe('Recent', () => {
  it('keeps the 10 most recent unique files', () => {
    const store = new Map<string, string>();
    const r = new Recent({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) });
    for (let i = 0; i < 12; i++) r.add(`/f${i}.md`);
    r.add('/f5.md');
    expect(r.list()).toHaveLength(10);
    expect(r.list()[0]).toBe('/f5.md');
    expect(r.list().filter((p) => p === '/f5.md')).toHaveLength(1);
  });

  it('survives corrupted storage', () => {
    const r = new Recent({ getItem: () => '{oops', setItem: () => {} });
    expect(r.list()).toEqual([]);
  });
});
