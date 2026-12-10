import * as vscode from 'vscode';
import { standaloneHtml } from '@mdview/core/export';
import { buildHtml, createNonce } from './html.js';
import { classifyLink } from './links.js';
import type { HostMessage, ViewConfig, WebviewMessage } from './protocol.js';

export const VIEW_TYPE = 'mdview.preview';
const UPDATE_DELAY_MS = 120;

interface Panel {
  panel: vscode.WebviewPanel;
  document: vscode.TextDocument;
  post(msg: HostMessage): void;
}

export function readConfig(): ViewConfig {
  const c = vscode.workspace.getConfiguration('mdview');
  const theme = c.get<string>('theme', 'vscode');
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'vscode',
    maxWidth: c.get<number>('maxWidth', 920),
    showToc: c.get<boolean>('showToc', true),
  };
}

/**
 * Custom editor that shows .md files rendered. Rendering itself happens in the
 * webview with @mdview/core; the host only sends text and handles navigation,
 * which keeps extension activation light.
 */
export class MdviewEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly panels = new Set<Panel>();
  /** Heading to scroll to once a just-opened preview is ready (from `other.md#id` links). */
  private readonly pendingScroll = new Map<string, string>();
  private active: Panel | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {}

  static register(context: vscode.ExtensionContext): MdviewEditorProvider {
    const provider = new MdviewEditorProvider(context);
    context.subscriptions.push(
      vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: true,
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (!e.affectsConfiguration('mdview')) return;
        const config = readConfig();
        for (const p of provider.panels) p.post({ type: 'config', config });
      }),
    );
    return provider;
  }

  /** Asks the focused preview for its rendered HTML; the reply triggers the save. */
  requestExport(): boolean {
    if (!this.active) return false;
    void this.active.panel.webview.postMessage({ type: 'requestExport' } satisfies HostMessage);
    return true;
  }

  private async saveExport(document: vscode.TextDocument, msg: Extract<WebviewMessage, { type: 'export' }>) {
    const cssUri = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview', 'main.css');
    const css = new TextDecoder().decode(await vscode.workspace.fs.readFile(cssUri));
    const html = standaloneHtml({ title: msg.title, body: msg.body, css, theme: msg.theme, math: msg.hasMath });
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.joinPath(document.uri, '..', `${msg.title.replace(/[\\/:*?"<>|]+/g, '_')}.html`),
      filters: { HTML: ['html'] },
    });
    if (!target) return;
    await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(html));
    const open = await vscode.window.showInformationMessage(`Dışa aktarıldı: ${target.path.split('/').pop()}`, 'Tarayıcıda aç');
    if (open) await vscode.env.openExternal(target);
  }

  /** The document of the focused preview, for the "open source" commands. */
  get activeDocument(): vscode.TextDocument | undefined {
    return this.active?.document;
  }

  async resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): Promise<void> {
    const webview = panel.webview;
    const dist = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview');
    const roots = [dist, vscode.Uri.joinPath(document.uri, '..')];
    for (const f of vscode.workspace.workspaceFolders ?? []) roots.push(f.uri);
    webview.options = { enableScripts: true, localResourceRoots: roots };
    webview.html = buildHtml({
      cspSource: webview.cspSource,
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(dist, 'main.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(dist, 'main.css')).toString(),
      nonce: createNonce(),
      config: readConfig(),
    });

    let ready = false;
    const entry: Panel = {
      panel,
      document,
      post: (msg) => {
        if (ready) void webview.postMessage(msg);
      },
    };
    this.panels.add(entry);
    if (panel.active) this.active = entry;

    const sendUpdate = () =>
      entry.post({
        type: 'update',
        text: document.getText(),
        documentUri: document.uri.toString(),
        resourceBase: webview.asWebviewUri(document.uri).toString(),
        version: document.version,
      });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const disposables: vscode.Disposable[] = [
      // Fires for edits in a text editor and for changes on disk (e.g. an agent writing the file).
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document.uri.toString() !== document.uri.toString()) return;
        clearTimeout(timer);
        timer = setTimeout(sendUpdate, UPDATE_DELAY_MS);
      }),
      panel.onDidChangeViewState(() => {
        if (panel.active) this.active = entry;
        else if (this.active === entry) this.active = undefined;
      }),
      webview.onDidReceiveMessage((msg: WebviewMessage) => {
        switch (msg.type) {
          case 'ready': {
            ready = true;
            sendUpdate();
            const id = this.pendingScroll.get(document.uri.toString());
            if (id) {
              this.pendingScroll.delete(document.uri.toString());
              entry.post({ type: 'scrollTo', id });
            }
            break;
          }
          case 'link':
            void this.followLink(msg.href, document);
            break;
          case 'openSource':
            void openSource(document.uri);
            break;
          case 'export':
            void this.saveExport(document, msg);
            break;
        }
      }),
    ];

    panel.onDidDispose(() => {
      clearTimeout(timer);
      this.panels.delete(entry);
      if (this.active === entry) this.active = undefined;
      for (const d of disposables) d.dispose();
    });
  }

  private async followLink(href: string, document: vscode.TextDocument): Promise<void> {
    const action = classifyLink(href, document.uri.toString());
    switch (action.kind) {
      case 'external':
        await vscode.env.openExternal(vscode.Uri.parse(action.url, true));
        break;
      case 'markdown': {
        const uri = vscode.Uri.parse(action.uri, true);
        const open = [...this.panels].find((p) => p.document.uri.toString() === uri.toString());
        if (open) {
          open.panel.reveal();
          if (action.id) open.post({ type: 'scrollTo', id: action.id });
        } else {
          if (action.id) this.pendingScroll.set(uri.toString(), action.id);
          await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
        }
        break;
      }
      case 'open':
        await vscode.commands.executeCommand('vscode.open', vscode.Uri.parse(action.uri, true));
        break;
    }
  }
}

export function openSource(uri: vscode.Uri, toSide = false): Thenable<unknown> {
  return vscode.commands.executeCommand(
    'vscode.openWith',
    uri,
    'default',
    toSide ? vscode.ViewColumn.Beside : undefined,
  );
}
