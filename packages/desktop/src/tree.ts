import { basename } from './paths.js';

export interface TreeNode {
  name: string;
  /** Set for files. */
  path?: string;
  children: TreeNode[];
}

/**
 * Nested tree of `files` (absolute paths under `root`), folders first, both
 * sorted case-insensitively. Works with \\ and / separators.
 */
export function buildTree(root: string, files: string[]): TreeNode {
  const tree: TreeNode = { name: basename(root.replace(/[\\/]+$/, '')), children: [] };
  const prefix = root.replace(/[\\/]+$/, '');
  for (const file of files) {
    if (!file.startsWith(prefix)) continue;
    const parts = file.slice(prefix.length).split(/[\\/]/).filter(Boolean);
    let node = tree;
    parts.forEach((part, i) => {
      if (i === parts.length - 1) {
        node.children.push({ name: part, path: file, children: [] });
        return;
      }
      let dir = node.children.find((c) => !c.path && c.name === part);
      if (!dir) {
        dir = { name: part, children: [] };
        node.children.push(dir);
      }
      node = dir;
    });
  }
  sort(tree);
  return tree;
}

function sort(node: TreeNode) {
  node.children.sort((a, b) => Number(!!a.path) - Number(!!b.path) || a.name.localeCompare(b.name, 'tr', { sensitivity: 'base' }));
  node.children.forEach(sort);
}

/** Renders the tree as nested lists; folders are collapsible <details>. */
export function renderTree(node: TreeNode, activePath: string | undefined, depth = 0): HTMLElement {
  const ul = document.createElement('ul');
  for (const child of node.children) {
    const li = document.createElement('li');
    if (child.path) {
      const a = document.createElement('a');
      a.href = '#';
      a.className = 'file';
      a.dataset.path = child.path;
      a.textContent = child.name;
      a.title = child.path;
      if (activePath && child.path === activePath) a.setAttribute('aria-current', 'true');
      li.append(a);
    } else {
      const d = document.createElement('details');
      // Open the first levels, and any folder that contains the active file.
      d.open = depth < 1 || (!!activePath && contains(child, activePath));
      const s = document.createElement('summary');
      s.textContent = child.name;
      d.append(s, renderTree(child, activePath, depth + 1));
      li.append(d);
    }
    ul.append(li);
  }
  return ul;
}

function contains(node: TreeNode, path: string): boolean {
  return node.children.some((c) => c.path === path || (!c.path && contains(c, path)));
}
