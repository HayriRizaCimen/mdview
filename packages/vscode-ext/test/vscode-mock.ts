import { posix } from 'node:path';
/** Minimal fake of the `vscode` module: just what the extension uses. */
import { vi } from 'vitest';

type Listener<T> = (e: T) => void;
export class EventEmitter<T> {
  private listeners = new Set<Listener<T>>();
  event = (l: Listener<T>) => {
    this.listeners.add(l);
    return { dispose: () => this.listeners.delete(l) };
  };
  fire(e: T) {
    for (const l of [...this.listeners]) l(e);
  }
}

export class Uri {
  private constructor(private readonly url: URL) {}
  static parse(s: string) {
    return new Uri(new URL(s));
  }
  static file(p: string) {
    return new Uri(new URL(`file://${p}`));
  }
  /** Like the real one: POSIX join on the path, so `..` removes the last segment. */
  static joinPath(base: Uri, ...parts: string[]) {
    const u = new URL(base.url.href);
    u.pathname = posix.join(decodeURIComponent(u.pathname), ...parts);
    return new Uri(u);
  }
  get scheme() {
    return this.url.protocol.slice(0, -1);
  }
  get path() {
    return decodeURIComponent(this.url.pathname);
  }
  toString() {
    return this.url.href;
  }
}

export enum ViewColumn {
  Beside = -2,
}

export const onDidChangeTextDocument = new EventEmitter<{ document: { uri: Uri } }>();
export const onDidChangeConfiguration = new EventEmitter<{ affectsConfiguration(s: string): boolean }>();
export const settings: Record<string, unknown> = {};

export const files = new Map<string, Uint8Array>();
export const workspace = {
  fs: {
    readFile: vi.fn(async (u: Uri) => {
      const f = files.get(u.toString());
      if (!f) throw new Error(`ENOENT ${u}`);
      return f;
    }),
    writeFile: vi.fn(async (u: Uri, data: Uint8Array) => void files.set(u.toString(), data)),
  },
  workspaceFolders: [{ uri: Uri.file('/ws') }],
  onDidChangeTextDocument: onDidChangeTextDocument.event,
  onDidChangeConfiguration: onDidChangeConfiguration.event,
  getConfiguration: () => ({ get: <T>(k: string, d: T) => (k in settings ? (settings[k] as T) : d) }),
};

export const registered: { provider?: unknown } = {};
export const window = {
  showSaveDialog: vi.fn(async (_o: { defaultUri: Uri }): Promise<Uri | undefined> => undefined),
  showInformationMessage: vi.fn(async (..._a: unknown[]): Promise<string | undefined> => undefined),
  activeTextEditor: undefined as undefined | { document: { uri: Uri } },
  registerCustomEditorProvider: vi.fn((_type: string, provider: unknown) => {
    registered.provider = provider;
    return { dispose() {} };
  }),
};

export const commands = {
  executeCommand: vi.fn(async (..._args: unknown[]) => undefined),
  registerCommand: vi.fn((_id: string, _fn: (...a: unknown[]) => unknown) => ({ dispose() {} })),
};

export const env = { openExternal: vi.fn(async (_u: Uri) => true) };

/** A fake WebviewPanel that records what the extension posts. */
export function createPanel() {
  const fromWebview = new EventEmitter<unknown>();
  const viewState = new EventEmitter<void>();
  const disposeEmitter = new EventEmitter<void>();
  const posted: any[] = [];
  const webview = {
    html: '',
    options: {} as { enableScripts?: boolean; localResourceRoots?: Uri[] },
    cspSource: 'https://webview.test',
    asWebviewUri: (u: Uri) => Uri.parse(`https://webview.test/res${u.path}`),
    postMessage: vi.fn(async (m: unknown) => (posted.push(m), true)),
    onDidReceiveMessage: fromWebview.event,
  };
  return {
    panel: {
      webview,
      active: true,
      reveal: vi.fn(),
      onDidChangeViewState: viewState.event,
      onDidDispose: disposeEmitter.event,
    },
    posted,
    send: (m: unknown) => fromWebview.fire(m),
    dispose: () => disposeEmitter.fire(),
  };
}

export function createDocument(path: string, text: string) {
  let version = 1;
  return {
    uri: Uri.file(path),
    get version() {
      return version;
    },
    getText: () => text,
    setText(t: string) {
      text = t;
      version++;
      onDidChangeTextDocument.fire({ document: this });
    },
  };
}
