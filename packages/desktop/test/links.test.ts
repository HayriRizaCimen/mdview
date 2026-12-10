import { describe, expect, it } from 'vitest';
import { classifyLink } from '../src/links.js';

const win = 'C:\\repo\\docs\\guide.md';
const nix = '/repo/docs/guide.md';

describe('classifyLink', () => {
  it('in-page anchors scroll', () => {
    expect(classifyLink('#güvenlik', nix)).toEqual({ kind: 'anchor', id: 'güvenlik' });
    expect(classifyLink('#g%C3%BCvenlik', nix)).toEqual({ kind: 'anchor', id: 'güvenlik' });
    expect(classifyLink('#', nix)).toEqual({ kind: 'ignore' });
  });

  it('links to the same file with a hash scroll instead of opening a tab', () => {
    expect(classifyLink('file:///C:/repo/docs/guide.md#kurulum', win)).toEqual({ kind: 'anchor', id: 'kurulum' });
  });

  it('other markdown files open in a tab', () => {
    expect(classifyLink('file:///C:/repo/README.md#x', win)).toEqual({ kind: 'markdown', path: 'C:\\repo\\README.md', id: 'x' });
    expect(classifyLink('file:///repo/docs/b%20c.md', nix)).toEqual({ kind: 'markdown', path: '/repo/docs/b c.md' });
  });

  it('other local files are only revealed, never executed', () => {
    expect(classifyLink('file:///C:/repo/tools/setup.exe', win)).toEqual({ kind: 'local', path: 'C:\\repo\\tools\\setup.exe' });
  });

  it('web and mail links go to the system handler', () => {
    expect(classifyLink('https://github.com/x', nix)).toEqual({ kind: 'external', url: 'https://github.com/x' });
    expect(classifyLink('mailto:a@b.c', nix)).toEqual({ kind: 'external', url: 'mailto:a@b.c' });
  });

  it('ignores anything else', () => {
    expect(classifyLink(null, nix)).toEqual({ kind: 'ignore' });
    expect(classifyLink('vscode://x', nix)).toEqual({ kind: 'ignore' });
    expect(classifyLink('relative/still.md', nix)).toEqual({ kind: 'ignore' });
  });
});
