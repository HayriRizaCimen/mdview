/** Shared public types of @mdview/core. */

export interface TocEntry {
  /** Heading level, 1–6. */
  level: number;
  /** Plain-text heading title. */
  title: string;
  /** Anchor id (GitHub-style slug, unique within the document). */
  slug: string;
}

export interface RenderOptions {
  /**
   * Base URI of the markdown document (e.g. `file:///C:/notes/README.md`
   * or `https://raw.githubusercontent.com/o/r/main/README.md`).
   * Relative links and image paths are resolved against it.
   */
  baseUri?: string;
  /**
   * Custom resolver for relative resources, tried before `baseUri`.
   * Hosts use it to map paths to their own scheme:
   * VS Code → `webview.asWebviewUri`, Tauri → `convertFileSrc`.
   * Return `undefined` to fall back to `baseUri` resolution (or keep the URL
   * unchanged when there is no `baseUri`).
   */
  resolveUrl?: (url: string, kind: 'image' | 'link') => string | undefined;
  /** Syntax highlighting with Shiki (lazy-loaded). Default: true. */
  highlight?: boolean;
  /** KaTeX math (`$…$`, `$$…$$`), lazy-loaded only when the document has math. Default: true. */
  math?: boolean;
}

export interface RenderResult {
  /** Sanitized HTML for the document body. Safe to assign to `innerHTML`. */
  html: string;
  /** Headings in document order. */
  toc: TocEntry[];
  /** Parsed YAML frontmatter, or `null` if the document has none (or it is invalid). */
  frontmatter: Record<string, unknown> | null;
  /** Document contains ```mermaid blocks → the client should load Mermaid. */
  hasMermaid: boolean;
  /** Document contains math → the host should load `katex/dist/katex.min.css`. */
  hasMath: boolean;
}
