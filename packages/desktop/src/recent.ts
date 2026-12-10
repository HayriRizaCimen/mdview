import { samePath } from './tabs.js';

const KEY = 'mdview.recent';
const MAX = 10;

/** Recently opened files, most recent first, persisted in localStorage. */
export class Recent {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'>) {}

  list(): string[] {
    try {
      const v: unknown = JSON.parse(this.storage.getItem(KEY) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  add(path: string): void {
    const next = [path, ...this.list().filter((p) => !samePath(p, path))].slice(0, MAX);
    this.storage.setItem(KEY, JSON.stringify(next));
  }
}
