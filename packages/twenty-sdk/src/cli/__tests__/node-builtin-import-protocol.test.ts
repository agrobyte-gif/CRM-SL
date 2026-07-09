import { readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Regression guard for #22708.
//
// The CLI is bundled to ESM (`.mjs`) with rolldown (Vite 8). Rolldown treats a
// bare Node builtin specifier (`import fs from 'fs'`) as possibly-CJS and wraps
// it in a `__require()` interop helper that throws at runtime in an ESM
// context ("Calling `require` for \"fs\" ..."), crashing every CLI command.
// The `node:` prefix tells rolldown the specifier is a genuine builtin ESM
// module, so it emits a native import instead. This test enforces that no
// bundled CLI source imports a builtin without the `node:` protocol.

const cliDir = dirname(dirname(fileURLToPath(import.meta.url)));

const builtinNames = new Set(
  builtinModules.map((name) => name.replace(/^node:/, '')),
);

const isTestFile = (filePath: string) =>
  filePath.includes('__tests__') ||
  /\.(test|spec)\.tsx?$/.test(filePath) ||
  /\.stories\.tsx?$/.test(filePath);

const collectSourceFiles = () =>
  readdirSync(cliDir, { recursive: true })
    .map((entry) => join(cliDir, entry.toString()))
    .filter((filePath) => /\.tsx?$/.test(filePath) && !isTestFile(filePath));

// Matches the specifier of any `import ... from '<spec>'` / `export ... from '<spec>'`.
const fromClauseRegex = /\bfrom\s*(['"])([^'"]+)\1/g;

const findBareBuiltinImports = (filePath: string) => {
  const contents = readFileSync(filePath, 'utf8');
  const offenders: string[] = [];

  for (const match of contents.matchAll(fromClauseRegex)) {
    const specifier = match[2];

    if (specifier.startsWith('node:')) {
      continue;
    }

    if (builtinNames.has(specifier)) {
      offenders.push(specifier);
    }
  }

  return offenders;
};

describe('node: protocol for builtin imports', () => {
  it('never imports a Node builtin without the node: protocol in bundled CLI source', () => {
    const violations = collectSourceFiles()
      .flatMap((filePath) =>
        findBareBuiltinImports(filePath).map(
          (specifier) =>
            `${relative(cliDir, filePath)}: import from '${specifier}'`,
        ),
      )
      .sort();

    expect(violations).toEqual([]);
  });
});
