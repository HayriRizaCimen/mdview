/**
 * Everything the viewer needs from its environment. The Tauri host is the real
 * app; the browser host lets the same UI run under `vite dev` (no Rust needed)
 * for quick iteration and automated screenshots.
 */
export interface FileChange {
  path: string;
  removed: boolean;
}

export interface Host {
  readonly kind: 'tauri' | 'browser';
  /** Paths use `\` and are case-insensitive. */
  readonly windows: boolean;
  takePendingFiles(): Promise<string[]>;
  read(path: string): Promise<{ path: string; content: string }>;
  watch(path: string): Promise<void>;
  unwatch(path: string): Promise<void>;
  onOpenFiles(cb: (paths: string[]) => void): void;
  onFileChanged(cb: (change: FileChange) => void): void;
  onDropFiles(cb: (paths: string[]) => void): void;
  /** Folder mode. */
  pickFolder(): Promise<string | undefined>;
  listMarkdown(dir: string): Promise<string[]>;
  classifyPaths(paths: string[]): Promise<{ files: string[]; dirs: string[] }>;
  takePendingFolder(): Promise<string | undefined>;
  onOpenFolder(cb: (dir: string) => void): void;
  /** Asks where to save, then writes. Returns false if cancelled. */
  saveHtml(suggestedName: string, contents: string): Promise<boolean>;
  print(): Promise<void>;
  /** Native menu item clicked (macOS menu bar). */
  onMenu(cb: (id: string) => void): void;
  pickFiles(): Promise<string[]>;
  openExternal(url: string): Promise<void>;
  reveal(path: string): Promise<void>;
  /** URL the webview can load a local image from. */
  assetUrl(path: string): string;
  setTitle(title: string): void;
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function createHost(): Promise<Host> {
  return isTauri() ? createTauriHost() : createBrowserHost();
}

async function createTauriHost(): Promise<Host> {
  const [{ invoke, convertFileSrc }, { listen }, { getCurrentWebview }, { getCurrentWindow }, dialog, opener] =
    await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
      import('@tauri-apps/api/webview'),
      import('@tauri-apps/api/window'),
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-opener'),
    ]);
  const extensions = await invoke<string[]>('markdown_extensions');

  return {
    kind: 'tauri',
    windows: navigator.userAgent.includes('Windows'),
    takePendingFiles: () => invoke<string[]>('take_pending_files'),
    read: (path) => invoke('read_markdown', { path }),
    watch: (path) => invoke('watch_file', { path }),
    unwatch: (path) => invoke('unwatch_file', { path }),
    onOpenFiles: (cb) => void listen<string[]>('open-files', (e) => cb(e.payload)),
    onFileChanged: (cb) => void listen<FileChange>('file-changed', (e) => cb(e.payload)),
    onMenu: (cb) => void listen<string>('menu', (e) => cb(e.payload)),
    onDropFiles: (cb) =>
      void getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === 'drop') cb(e.payload.paths);
      }),
    async pickFiles() {
      const picked = await dialog.open({
        multiple: true,
        directory: false,
        filters: [{ name: 'Markdown', extensions }],
      });
      return picked ?? [];
    },
    async pickFolder() {
      const picked = await dialog.open({ directory: true, multiple: false });
      return typeof picked === 'string' ? picked : undefined;
    },
    listMarkdown: (dir) => invoke('list_markdown', { dir }),
    classifyPaths: (paths) => invoke('classify_paths', { paths }),
    takePendingFolder: async () => (await invoke<string | null>('take_pending_folder')) ?? undefined,
    onOpenFolder: (cb) => void listen<string>('open-folder', (e) => cb(e.payload)),
    async saveHtml(suggestedName, contents) {
      const path = await dialog.save({ defaultPath: suggestedName, filters: [{ name: 'HTML', extensions: ['html'] }] });
      if (!path) return false;
      await invoke('save_html', { path: /\.html?$/i.test(path) ? path : `${path}.html`, contents });
      return true;
    },
    print: () => invoke('print_page'),
    openExternal: (url) => opener.openUrl(url),
    reveal: (path) => opener.revealItemInDir(path),
    assetUrl: (path) => convertFileSrc(path),
    setTitle: (title) => void getCurrentWindow().setTitle(title),
  };
}

/** In-memory host for `vite dev`: files come from drag & drop, the picker or `?demo`. */
async function createBrowserHost(): Promise<Host> {
  const files = new Map<string, string>();
  const changeListeners: Array<(c: FileChange) => void> = [];
  const pending: string[] = [];

  if (new URLSearchParams(location.search).has('demo')) {
    const { default: demo } = await import('../../core/test/fixtures/kitchen-sink.md?raw');
    files.set('/demo/kitchen-sink.md', demo);
    files.set('/demo/second.md', '# İkinci dosya\n\n[Geri dön](./kitchen-sink.md#tablo)\n');
    files.set('/demo/docs/guide.md', '# Rehber\n\nAlt klasördeki dosya.\n');
    pending.push('/demo/kitchen-sink.md');
  }

  const addFiles = async (list: FileList | File[]) => {
    const paths: string[] = [];
    for (const f of list) {
      const path = `/local/${f.name}`;
      files.set(path, await f.text());
      paths.push(path);
    }
    return paths;
  };

  // Test hook: simulate an external edit, like an agent rewriting the file.
  (window as unknown as { __mdvWrite: (p: string, c: string) => void }).__mdvWrite = (p, c) => {
    files.set(p, c);
    for (const l of changeListeners) l({ path: p, removed: false });
  };

  return {
    kind: 'browser',
    windows: false,
    takePendingFiles: async () => pending.splice(0),
    async read(path) {
      const content = files.get(path);
      if (content === undefined) throw new Error(`${path}: not found`);
      return { path, content };
    },
    watch: async () => {},
    unwatch: async () => {},
    onOpenFiles: () => {},
    onFileChanged: (cb) => void changeListeners.push(cb),
    onMenu: () => {},
    onDropFiles(cb) {
      addEventListener('dragover', (e) => e.preventDefault());
      addEventListener('drop', async (e) => {
        e.preventDefault();
        if (e.dataTransfer?.files.length) cb(await addFiles(e.dataTransfer.files));
      });
    },
    pickFolder: async () => (files.size ? '/demo' : undefined),
    listMarkdown: async (dir) => [...files.keys()].filter((p) => p.startsWith(`${dir}/`)).sort(),
    classifyPaths: async (paths) => ({ files: paths, dirs: [] }),
    takePendingFolder: async () => undefined,
    onOpenFolder: () => {},
    async saveHtml(suggestedName, contents) {
      const a = Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(new Blob([contents], { type: 'text/html' })),
        download: suggestedName,
      });
      a.click();
      return true;
    },
    print: async () => print(),
    pickFiles: () =>
      new Promise((resolve) => {
        const input = Object.assign(document.createElement('input'), {
          type: 'file',
          multiple: true,
          accept: '.md,.markdown,.mdown,.mkd,.mkdn,.mdx,text/markdown',
        });
        input.onchange = async () => resolve(input.files ? await addFiles(input.files) : []);
        input.click();
      }),
    openExternal: async (url) => void window.open(url, '_blank', 'noopener'),
    reveal: async () => {},
    assetUrl: (path) => path,
    setTitle: (title) => void (document.title = title),
  };
}
