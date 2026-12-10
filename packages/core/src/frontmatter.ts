import { parse } from 'yaml';

const FRONTMATTER_RE = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

/** Splits a leading YAML frontmatter block from the markdown body. */
export function extractFrontmatter(src: string): {
  body: string;
  frontmatter: Record<string, unknown> | null;
} {
  const m = FRONTMATTER_RE.exec(src);
  if (!m) return { body: src, frontmatter: null };
  const body = src.slice(m[0].length);
  try {
    const data: unknown = parse(m[1] ?? '');
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return { body, frontmatter: data as Record<string, unknown> };
    }
    return { body, frontmatter: null };
  } catch {
    // Invalid YAML: still hide the block, report no frontmatter.
    return { body, frontmatter: null };
  }
}
