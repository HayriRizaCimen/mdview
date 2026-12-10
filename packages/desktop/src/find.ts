/**
 * In-document search (Ctrl+F). Wraps matches in <mark class="mdv-find"> so it
 * works the same in WebView2, WKWebView and WebKitGTK.
 */
export class Finder {
  private marks: HTMLElement[] = [];
  private index = -1;

  constructor(private readonly root: HTMLElement) {}

  get count(): number {
    return this.marks.length;
  }

  /** 1-based position of the current match, 0 when there is none. */
  get position(): number {
    return this.index + 1;
  }

  search(query: string): number {
    this.clear();
    const q = query.toLocaleLowerCase('tr');
    if (!q) return 0;

    const doc = this.root.ownerDocument;
    const walker = doc.createTreeWalker(this.root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.parentElement?.closest('svg, math, .katex-mathml, .mdv-copy, .header-anchor')
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const nodes: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);

    for (const node of nodes) {
      const text = node.data;
      const lower = text.toLocaleLowerCase('tr');
      // Lowercasing must not change length for offsets to line up (true for TR/EN text).
      if (lower.length !== text.length) continue;
      let from = 0;
      let hit = lower.indexOf(q, from);
      if (hit < 0) continue;
      const frag = doc.createDocumentFragment();
      while (hit >= 0) {
        frag.append(text.slice(from, hit));
        const mark = doc.createElement('mark');
        mark.className = 'mdv-find';
        mark.textContent = text.slice(hit, hit + q.length);
        frag.append(mark);
        this.marks.push(mark);
        from = hit + q.length;
        hit = lower.indexOf(q, from);
      }
      frag.append(text.slice(from));
      node.replaceWith(frag);
    }
    if (this.marks.length) this.go(0);
    return this.marks.length;
  }

  next(): void {
    if (this.marks.length) this.go((this.index + 1) % this.marks.length);
  }

  prev(): void {
    if (this.marks.length) this.go((this.index - 1 + this.marks.length) % this.marks.length);
  }

  clear(): void {
    const parents = new Set<Node>();
    for (const m of this.marks) {
      const parent = m.parentNode;
      if (!parent) continue;
      parent.replaceChild(m.ownerDocument.createTextNode(m.textContent ?? ''), m);
      parents.add(parent);
    }
    for (const p of parents) p.normalize();
    this.marks = [];
    this.index = -1;
  }

  private go(i: number): void {
    this.marks[this.index]?.classList.remove('current');
    this.index = i;
    const m = this.marks[i]!;
    m.classList.add('current');
    m.scrollIntoView?.({ block: 'center' });
  }
}
