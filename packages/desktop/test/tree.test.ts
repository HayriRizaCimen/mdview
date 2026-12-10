import { describe, expect, it } from 'vitest';
import { buildTree, renderTree, type TreeNode } from '../src/tree.js';

const names = (n: TreeNode): unknown => (n.path ? n.name : { [n.name]: n.children.map(names) });

describe('buildTree', () => {
  it('nests files by folder, folders first, Turkish-aware sorting', () => {
    const root = '/repo';
    const t = buildTree(root, ['/repo/README.md', '/repo/docs/zeta.md', '/repo/docs/Çizim.md', '/repo/docs/api/ref.md', '/repo/a.md']);
    expect(names(t)).toEqual({ repo: [{ docs: [{ api: ['ref.md'] }, 'Çizim.md', 'zeta.md'] }, 'a.md', 'README.md'] });
  });

  it('handles Windows paths and a trailing separator', () => {
    const t = buildTree('C:\\notes\\', ['C:\\notes\\x\\y.md', 'C:\\notes\\a.md', 'D:\\other\\z.md']);
    expect(names(t)).toEqual({ notes: [{ x: ['y.md'] }, 'a.md'] });
  });
});

describe('renderTree', () => {
  it('marks the active file and opens its folders', () => {
    const t = buildTree('/r', ['/r/a/b/c.md', '/r/a/x.md', '/r/top.md']);
    const el = renderTree(t, '/r/a/b/c.md');
    expect(el.querySelector('[aria-current="true"]')?.textContent).toBe('c.md');
    const details = [...el.querySelectorAll('details')];
    expect(details.map((d) => [d.querySelector('summary')!.textContent, d.open])).toEqual([['a', true], ['b', true]]);
  });
});
