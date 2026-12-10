import { basename } from './paths.js';

export interface Tab {
  path: string;
  title: string;
  scrollTop: number;
  /** File changed on disk while the tab was in the background. */
  stale: boolean;
}

/** Tab list state, free of DOM and Tauri so it can be unit-tested. */
export class Tabs {
  readonly items: Tab[] = [];
  active = -1;

  get current(): Tab | undefined {
    return this.items[this.active];
  }

  /** Opens (or focuses, if already open) a file. Returns true when a new tab was created. */
  open(path: string): boolean {
    const i = this.indexOf(path);
    if (i >= 0) {
      this.active = i;
      return false;
    }
    this.items.splice(this.active + 1, 0, { path, title: basename(path), scrollTop: 0, stale: false });
    this.active += 1;
    return true;
  }

  indexOf(path: string): number {
    return this.items.findIndex((t) => samePath(t.path, path));
  }

  close(index = this.active): Tab | undefined {
    const [removed] = this.items.splice(index, 1);
    if (!removed) return undefined;
    if (this.items.length === 0) this.active = -1;
    else if (index < this.active || this.active >= this.items.length) this.active -= 1;
    return removed;
  }

  activate(index: number): void {
    if (index >= 0 && index < this.items.length) this.active = index;
  }

  /** Ctrl+Tab / Ctrl+Shift+Tab with wrap-around. */
  cycle(step: 1 | -1): void {
    const n = this.items.length;
    if (n > 0) this.active = (this.active + step + n) % n;
  }

  /** Same file opened under another path (e.g. renamed tab) keeps its slot. */
  rename(oldPath: string, newPath: string): void {
    const t = this.items[this.indexOf(oldPath)];
    if (t) {
      t.path = newPath;
      t.title = basename(newPath);
    }
  }
}

/** Windows paths are case-insensitive; POSIX ones are not. */
export function samePath(a: string, b: string): boolean {
  const win = /^[A-Za-z]:[\\/]|^\\\\/;
  if (win.test(a) && win.test(b)) {
    return a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();
  }
  return a === b;
}
