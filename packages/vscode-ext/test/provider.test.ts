import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from './vscode-mock.js';
import { MdviewEditorProvider, VIEW_TYPE } from '../src/preview.js';
import { activate } from '../src/extension.js';

const context = { extensionUri: vscode.Uri.file('/ext'), subscriptions: [] as unknown[] } as never;

async function open(path = '/ws/docs/guide.md', text = '# Başlık') {
  const provider = new MdviewEditorProvider(context);
  const doc = vscode.createDocument(path, text);
  const p = vscode.createPanel();
  await provider.resolveCustomTextEditor(doc as never, p.panel as never);
  return { provider, doc, ...p };
}

beforeEach(() => {
  vi.useFakeTimers();
  vscode.commands.executeCommand.mockClear();
  vscode.env.openExternal.mockClear();
  for (const k of Object.keys(vscode.settings)) delete vscode.settings[k];
});

describe('webview setup', () => {
  it('uses a strict CSP with a nonce and limits resource roots', async () => {
    const { panel } = await open();
    const html = panel.webview.html;
    const csp = /content="([^"]+)"/.exec(html)![1]!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toMatch(/script-src 'nonce-[\w-]{20,}' https:\/\/webview\.test/);
    expect(csp).not.toContain('unsafe-eval');
    const nonce = /nonce-([\w-]+)/.exec(csp)![1];
    expect(html).toContain(`nonce="${nonce}" src="https://webview.test/res/ext/dist/webview/main.js"`);
    expect(panel.webview.options.enableScripts).toBe(true);
    expect(panel.webview.options.localResourceRoots!.map(String)).toEqual([
      'file:///ext/dist/webview',
      'file:///ws/docs',
      'file:///ws',
    ]);
  });

  it('passes settings to the webview', async () => {
    vscode.settings.theme = 'dark';
    vscode.settings.maxWidth = 700;
    const { panel } = await open();
    expect(panel.webview.html).toContain('&#34;theme&#34;:&#34;dark&#34;');
    expect(panel.webview.html).toContain('&#34;maxWidth&#34;:700');
  });
});

describe('updates', () => {
  it('sends the document once the webview is ready', async () => {
    const { posted, send } = await open('/ws/a.md', '# A');
    expect(posted).toEqual([]); // nothing before "ready"
    send({ type: 'ready' });
    expect(posted).toEqual([
      {
        type: 'update',
        text: '# A',
        documentUri: 'file:///ws/a.md',
        resourceBase: 'https://webview.test/res/ws/a.md',
        version: 1,
      },
    ]);
  });

  it('re-sends on changes, debounced', async () => {
    const { posted, send, doc } = await open('/ws/a.md', '# A');
    send({ type: 'ready' });
    doc.setText('# B');
    doc.setText('# C');
    expect(posted).toHaveLength(1);
    vi.advanceTimersByTime(150);
    expect(posted).toHaveLength(2);
    expect(posted[1]).toMatchObject({ text: '# C', version: 3 });
  });

  it('ignores changes to other documents and stops after dispose', async () => {
    const { posted, send, dispose } = await open('/ws/a.md');
    send({ type: 'ready' });
    vscode.createDocument('/ws/other.md', '').setText('x');
    vi.advanceTimersByTime(150);
    expect(posted).toHaveLength(1);
    dispose();
    vscode.onDidChangeTextDocument.fire({ document: { uri: vscode.Uri.file('/ws/a.md') } });
    vi.advanceTimersByTime(150);
    expect(posted).toHaveLength(1);
  });
});

describe('links', () => {
  it('opens web links externally', async () => {
    const { send } = await open();
    send({ type: 'link', href: 'https://github.com/x' });
    await vi.runAllTimersAsync();
    expect(vscode.env.openExternal).toHaveBeenCalledOnce();
    expect(String(vscode.env.openExternal.mock.calls[0]![0])).toBe('https://github.com/x');
  });

  it('opens other markdown files in mdview and scrolls to the heading', async () => {
    const { provider, send } = await open('/ws/docs/guide.md');
    send({ type: 'link', href: 'file:///ws/README.md#kurulum' });
    await vi.runAllTimersAsync();
    const [cmd, uri, viewType] = vscode.commands.executeCommand.mock.calls[0]!;
    expect([cmd, String(uri), viewType]).toEqual(['vscode.openWith', 'file:///ws/README.md', VIEW_TYPE]);

    // The newly opened preview receives the scroll target once ready.
    const doc = vscode.createDocument('/ws/README.md', '## Kurulum');
    const p = vscode.createPanel();
    await provider.resolveCustomTextEditor(doc as never, p.panel as never);
    p.send({ type: 'ready' });
    expect(p.posted.at(-1)).toEqual({ type: 'scrollTo', id: 'kurulum' });
  });

  it('opens non-markdown files in the editor instead of executing them', async () => {
    const { send } = await open('/ws/a.md');
    send({ type: 'link', href: 'file:///ws/tools/setup.exe' });
    await vi.runAllTimersAsync();
    const [cmd, uri] = vscode.commands.executeCommand.mock.calls[0]!;
    expect([cmd, String(uri)]).toEqual(['vscode.open', 'file:///ws/tools/setup.exe']);
  });

  it('ignores command: and other schemes', async () => {
    const { send } = await open('/ws/a.md');
    send({ type: 'link', href: 'command:workbench.action.terminal.new' });
    await vi.runAllTimersAsync();
    expect(vscode.commands.executeCommand).not.toHaveBeenCalled();
  });
});

describe('export', () => {
  it('asks the active preview for HTML, then saves a standalone file next to the document', async () => {
    const { provider, send, posted } = await open('/ws/docs/guide.md');
    send({ type: 'ready' });
    vscode.files.set('file:///ext/dist/webview/main.css', new TextEncoder().encode('.markdown-body{color:red}'));
    vscode.window.showSaveDialog.mockImplementationOnce(async (o) => vscode.Uri.parse(`${o.defaultUri}`));

    expect(provider.requestExport()).toBe(true);
    expect(posted.at(-1)).toEqual({ type: 'requestExport' });

    send({ type: 'export', title: 'Rehber: v2', body: '<h1>Rehber</h1>', hasMath: false, theme: 'dark' });
    await vi.waitFor(() => expect(vscode.workspace.fs.writeFile).toHaveBeenCalled());
    const [uri, data] = vscode.workspace.fs.writeFile.mock.calls[0]!;
    expect(String(uri)).toBe('file:///ws/docs/Rehber_%20v2.html');
    const html = new TextDecoder().decode(data);
    expect(html).toContain('<title>Rehber: v2</title>');
    expect(html).toContain('.markdown-body{color:red}');
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('<h1>Rehber</h1>');
  });

  it('does nothing when the save dialog is cancelled', async () => {
    const { send } = await open();
    send({ type: 'ready' });
    vscode.workspace.fs.writeFile.mockClear();
    send({ type: 'export', title: 't', body: '', hasMath: false, theme: 'auto' });
    await vi.runAllTimersAsync();
    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });
});

describe('commands', () => {
  it('"open source" from the webview opens the default text editor', async () => {
    const { send } = await open('/ws/a.md');
    send({ type: 'openSource' });
    const [cmd, uri, editor] = vscode.commands.executeCommand.mock.calls[0]!;
    expect([cmd, String(uri), editor]).toEqual(['vscode.openWith', 'file:///ws/a.md', 'default']);
  });

  it('activate registers the custom editor and its commands', () => {
    vscode.commands.registerCommand.mockClear();
    activate({ extensionUri: vscode.Uri.file('/ext'), subscriptions: [] } as never);
    expect(vscode.window.registerCustomEditorProvider).toHaveBeenCalledWith(
      VIEW_TYPE,
      expect.anything(),
      expect.objectContaining({ webviewOptions: { retainContextWhenHidden: true } }),
    );
    expect(vscode.commands.registerCommand.mock.calls.map((c) => c[0])).toEqual([
      'mdview.openSource',
      'mdview.openSourceToSide',
      'mdview.exportHtml',
      'mdview.openPreview',
    ]);
  });

  it('pushes setting changes to open previews', async () => {
    MdviewEditorProvider.register(context);
    const provider = vscode.registered.provider as MdviewEditorProvider;
    const doc = vscode.createDocument('/ws/a.md', '');
    const p = vscode.createPanel();
    await provider.resolveCustomTextEditor(doc as never, p.panel as never);
    p.send({ type: 'ready' });
    vscode.settings.theme = 'light';
    vscode.onDidChangeConfiguration.fire({ affectsConfiguration: (s) => s === 'mdview' });
    expect(p.posted.at(-1)).toEqual({ type: 'config', config: { theme: 'light', maxWidth: 920, showToc: true } });
  });
});
