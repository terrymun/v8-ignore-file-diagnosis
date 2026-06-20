# `/* v8 ignore file */` is ignored when the directive sits above a type-only import

> [!IMPORTANT]
> AI use disclaimer: this reproduction is created with Claude Code after using it to diagnose an actual issue with the `/* v8 ignore file -- @preserve */` comment on another monorepo I have been working on.

## TL;DR

To reproduce the error, run `npm test` and check the generated coverage file:

- `broken.ts`, even with `/* v8 ignore file -- @preserve */` comment at the top, is still included in code coverage reports. Claude Code has narrowed this down to the use of type imports and how its ordering relative to the ignore comment is breaking things.
- `works.ts` is correctly ignored, because it has no type imports.

```text
-----------|---------|----------|---------|---------|-------------------
File       | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-----------|---------|----------|---------|---------|-------------------
All files  |     100 |       50 |     100 |     100 |                   
 broken.ts |     100 |       50 |     100 |     100 | 7                 
 types.ts  |       0 |        0 |       0 |       0 |                   
 value.ts  |     100 |      100 |     100 |     100 |                   
-----------|---------|----------|---------|---------|-------------------
```

## Summary

After upgrading to Vite 8, the file-level coverage directive `/* v8 ignore file -- @preserve */` stops working for any
file whose **first import is a type-only import** (`import type { … }` / `export type { … } from …`). The file is still
included in the V8 coverage report.

The line-range directives (`/* v8 ignore start */` … `/* v8 ignore stop */`) are **not** affected and continue to work
in the same files.

The root cause is an interaction between two things:

1. Vite 8 transforms TypeScript with **oxc**, which **elides type-only imports** during transform. When the
   `v8 ignore file` comment is the leading comment attached to an elided `import type` statement, the comment is dropped
   together with that statement.
2. `ast-v8-to-istanbul` (used by `@vitest/coverage-v8` v4) detects the **file**-level directive by scanning the
   **transformed** code, whereas it detects **start/stop** directives from the **original** source via the sourcemap. So
   once the comment is stripped from the transformed output, the file directive is silently lost — but start/stop keeps
   working.

## Environment

| Package               | Version                                     |
| --------------------- | ------------------------------------------- |
| `vite`                | `8.0.16`                                    |
| `vitest`              | `4.1.9`                                     |
| `@vitest/coverage-v8` | `4.1.9`                                     |
| `ast-v8-to-istanbul`  | `1.0.4` (resolved by `@vitest/coverage-v8`) |
| `node`                | `v24.16.0`                                  |

## Minimal reproduction

```
v8-ignore-file-repro/
├─ package.json
├─ vitest.config.ts
└─ src/
   ├─ broken.ts      # directive above a type-only import → STILL COUNTED (bug)
   ├─ works.ts       # directive above a value import     → excluded (correct)
   ├─ types.ts
   ├─ value.ts
   └─ repro.test.ts
```

**`package.json`**

```json
{
  "name": "v8-ignore-file-repro",
  "private": true,
  "type": "module",
  "scripts": { "test": "vitest run --coverage" },
  "devDependencies": {
    "@vitest/coverage-v8": "4.1.9",
    "vite": "8.0.16",
    "vitest": "4.1.9"
  }
}
```

**`vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['json', 'text'],
      all: true,
    },
  },
});
```

**`src/broken.ts`** — directive above a **type-only** import (bug):

```ts
/* v8 ignore file -- @preserve */
import type { Foo } from './types';
import { value } from './value';

export const broken = (x: number): Foo | string => (x > 0 ? value('a') : 'b');
```

**`src/works.ts`** — directive above a **value** import (works):

```ts
/* v8 ignore file -- @preserve */
import { value } from './value';
import type { Foo } from './types';

export const works = (x: number): Foo | string => (x > 0 ? value('a') : 'b');
```

**`src/types.ts`**

```ts
export type Foo = { a: number };
```

**`src/value.ts`**

```ts
export const value = (s: string) => s.toUpperCase();
```

**`src/repro.test.ts`**

```ts
import { expect, test } from 'vitest';
import { broken } from './broken';
import { works } from './works';

test('both run', () => {
  expect(broken(1)).toBe('A');
  expect(works(1)).toBe('A');
});
```

## Expected vs. actual

Both `broken.ts` and `works.ts` carry `/* v8 ignore file -- @preserve */`, so **neither** should appear in the coverage
report.

**Actual** — `broken.ts` is reported, `works.ts` is correctly excluded:

```
 % Coverage report from v8
-----------|---------|----------|---------|---------|-------------------
File       | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-----------|---------|----------|---------|---------|-------------------
All files  |     100 |       50 |     100 |     100 |
 broken.ts |     100 |       50 |     100 |     100 | 5
-----------|---------|----------|---------|---------|-------------------
```

The only difference between the two files is the **order** of the type-only import relative to the value import.

## Diagnosis

### 1. Vite 8 / oxc strips the comment along with the elided `import type`

Inspecting the transform output that the coverage provider feeds to `ast-v8-to-istanbul`:

```js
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
```

Output:

```
broken.ts:
  comment in TRANSFORMED code:         false   ← stripped
  comment in sourcemap.sourcesContent: true
works.ts:
  comment in TRANSFORMED code:         true
  comment in sourcemap.sourcesContent: true
```

In `broken.ts`, oxc elides `import type { Foo } from './types'` (its only purpose is types), and the leading
`/* v8 ignore file -- @preserve */` comment is attached to that statement, so it is removed with it. `@preserve` does
not help — the entire statement (and its leading comments) is gone before codegen. In `works.ts`, the leading comment is
attached to the surviving value import, so it stays.

### 2. `ast-v8-to-istanbul` reads the file directive from transformed code, but start/stop from source

In `ast-v8-to-istanbul/dist/index.mjs`:

```js
// File-level directive — scans the TRANSFORMED code (`e.code`)
async function convert(e) {
  let t = getIgnoreHints(e.code);
  if (t.length === 1 && t[0].type === 'file') return {}; // whole-file skip
  // …
}
```

`getIgnoreHints()` tokenizes `e.code` (the transformed module) with `js-tokens` and looks for the `file` hint in the
comment tokens. Because the comment is no longer present in the transformed code, the hint is never found and the
whole-file skip never triggers.

By contrast, the start/stop path resolves ignored lines from the **original** source obtained via the sourcemap
(`sourceContentFor`) or the file on disk:

```js
// inside Locator.getLoc — start/stop path
f = getIgnoredLines(c(this.#n, d) ?? tryReadFileSync(d));
```

Since `sourcesContent` still contains the original comment (see output above), start/stop directives keep working
regardless of what the transform did to the emitted code. This asymmetry is why start/stop survives the Vite 8 upgrade
and `file` does not.

## Why this is a regression in Vite 8 specifically

The comment survival depends on the transformer. A bare `transformWithOxc` / `transformWithEsbuild` call with default
options keeps the comment, but Vite 8's resolved config sets `esbuild.legalComments: "none"` and routes TS through the
`vite:oxc` plugin, under which the leading comment on an **elided** type-only import is dropped. The same source under
the previous esbuild-based pipeline retained the directive.

## Suggested fix (for maintainers)

Make the file-level directive detection consistent with start/stop by reading from the **original source** (sourcemap
`sourcesContent` / on-disk file) instead of the transformed code. The original source reliably contains the comment in
all cases shown above. Alternatively, oxc could preserve leading comments when eliding a type-only import, but resolving
it in `ast-v8-to-istanbul` (where start/stop is already handled correctly from source) seems like the more targeted fix.

## Workarounds (until fixed)

Any of these keep the comment in the transformed output:

- Place `/* v8 ignore file -- @preserve */` **below** the import block, directly above the first runtime statement.
- Ensure the **first** import after the directive is a value import, not `import type`.
- Use `/* v8 ignore start -- @preserve */` (with no `stop`, or wrapping the whole body) instead of `v8 ignore file`,
  since the start/stop path is unaffected.
