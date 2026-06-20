// Shows WHY `broken.ts` is still counted: the `v8 ignore file` comment is stripped
// from the transformed code (because oxc elides the leading type-only import), even
// though it is still present in the sourcemap's original sourcesContent.
//
//   node diag.mjs
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  optimizeDeps: { noDiscovery: true },
});

for (const f of ['broken.ts', 'works.ts']) {
  const r = await server.transformRequest(`/src/${f}`, { ssr: true });
  console.log(`${f}:`);
  console.log('  comment in TRANSFORMED code:        ', r.code.includes('ignore file'));
  console.log('  comment in sourcemap.sourcesContent:', !!r.map?.sourcesContent?.[0]?.includes('ignore file'));
}

await server.close();
