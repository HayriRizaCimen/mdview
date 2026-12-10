import { describe, expect, it } from 'vitest';
import { classifyLink } from '../src/links.js';

const doc = 'file:///c%3A/repo/docs/guide.md';

describe('classifyLink', () => {
  it('markdown files on the same scheme open in mdview', () => {
    expect(classifyLink('file:///c%3A/repo/README.md#kurulum', doc)).toEqual({
      kind: 'markdown',
      uri: 'file:///c%3A/repo/README.md',
      id: 'kurulum',
    });
    expect(classifyLink('file:///c%3A/repo/%C3%B6zet.md', doc)).toEqual({ kind: 'markdown', uri: 'file:///c%3A/repo/%C3%B6zet.md' });
  });

  it('works for remote workspaces (SSH / WSL / containers)', () => {
    const remote = 'vscode-remote://ssh-remote%2Bbox/home/u/notes/a.md';
    expect(classifyLink('vscode-remote://ssh-remote%2Bbox/home/u/notes/b.md', remote)).toEqual({
      kind: 'markdown',
      uri: 'vscode-remote://ssh-remote%2Bbox/home/u/notes/b.md',
    });
    expect(classifyLink('file:///etc/passwd', remote)).toEqual({ kind: 'ignore' });
  });

  it('other files open in the editor', () => {
    expect(classifyLink('file:///c%3A/repo/src/app.ts', doc)).toEqual({ kind: 'open', uri: 'file:///c%3A/repo/src/app.ts' });
  });

  it('web and mail links are external', () => {
    expect(classifyLink('https://x.dev/a', doc)).toEqual({ kind: 'external', url: 'https://x.dev/a' });
    expect(classifyLink('mailto:a@b.c', doc)).toEqual({ kind: 'external', url: 'mailto:a@b.c' });
  });

  it('command:, vscode: and javascript: links do nothing', () => {
    for (const href of ['command:workbench.action.terminal.new', 'vscode://settings', 'javascript:alert(1)', 'not a url']) {
      expect(classifyLink(href, doc), href).toEqual({ kind: 'ignore' });
    }
  });
});
