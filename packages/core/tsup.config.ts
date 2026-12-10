import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', client: 'src/client.ts', export: 'src/export.ts' },
  format: ['esm'],
  dts: false, // .d.ts comes from `tsc -p tsconfig.build.json` (TS 7 has no compiler API for rollup-plugin-dts)
  sourcemap: true,
  clean: true,
  // Hosts bundle these themselves (and can tree-shake / code-split them).
  external: [/^@shikijs\//, 'mermaid', 'katex', '@vscode/markdown-it-katex', 'isomorphic-dompurify'],
});
