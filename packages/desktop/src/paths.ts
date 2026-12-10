/**
 * Cross-platform file path ⇄ file:// URL helpers for the webview side.
 * Windows paths (C:\a\b.md, \\server\share\x.md) and POSIX paths are both handled,
 * independent of the platform the code runs on (so it is unit-testable anywhere).
 */

const WIN_DRIVE_RE = /^[A-Za-z]:[\\/]/;
const WIN_UNC_RE = /^\\\\[^\\]+\\[^\\]+/;

export function isWindowsPath(p: string): boolean {
  return WIN_DRIVE_RE.test(p) || WIN_UNC_RE.test(p);
}

function encodeSegments(path: string): string {
  return path
    .split('/')
    .map((s) => encodeURIComponent(s).replace(/%3A/gi, ':'))
    .join('/');
}

export function toFileUrl(path: string): string {
  if (WIN_UNC_RE.test(path)) {
    const [host, ...rest] = path.slice(2).split('\\');
    return `file://${host}/${encodeSegments(rest.join('/'))}`;
  }
  if (WIN_DRIVE_RE.test(path)) {
    return `file:///${encodeSegments(path.replace(/\\/g, '/'))}`;
  }
  return `file://${encodeSegments(path)}`;
}

/** Inverse of `toFileUrl`. `windows` decides the separator of the result. */
export function fromFileUrl(url: string, windows: boolean): string {
  const u = new URL(url);
  const pathname = decodeURIComponent(u.pathname);
  if (!windows) return pathname;
  if (u.host) return `\\\\${u.host}${pathname.replace(/\//g, '\\')}`;
  return pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\');
}

export function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function dirname(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i <= 0 ? path.slice(0, i + 1) : path.slice(0, i);
}

const MD_EXT_RE = /\.(md|markdown|mdown|mkdn?|mdx)$/i;
export function isMarkdownPath(path: string): boolean {
  return MD_EXT_RE.test(path);
}
