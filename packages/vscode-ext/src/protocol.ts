/** Messages between the extension host and the preview webview. */

export interface ViewConfig {
  theme: 'vscode' | 'light' | 'dark';
  maxWidth: number;
  showToc: boolean;
}

export type HostMessage =
  | {
      type: 'update';
      text: string;
      /** The document's own URI (file:, vscode-remote:, …): links resolve against it. */
      documentUri: string;
      /** `webview.asWebviewUri(document.uri)`: images resolve against it. */
      resourceBase: string;
      version: number;
    }
  | { type: 'config'; config: ViewConfig }
  | { type: 'scrollTo'; id: string }
  | { type: 'requestExport' };

export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'link'; href: string }
  | { type: 'openSource' }
  | { type: 'export'; title: string; body: string; hasMath: boolean; theme: 'auto' | 'light' | 'dark' };
