import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Regression guard for #22708.
//
// The 2.19.0 esbuild->rolldown switch inlines CommonJS dependencies into the
// ESM (`.mjs`) CLI bundle. Those modules call `require(...)` and read
// `__filename` / `__dirname` at runtime — none of which exist in an ES module —
// so the CLI crashed on startup ("Calling `require` for \"fs\" ...",
// "__filename is not defined in ES module scope"). The `createRequire` /
// `__filename` / `__dirname` banner in vite.config.node.ts restores them.
//
// This must run against the BUILT bundle: running the TypeScript source (as the
// other integration tests do via tsx) never reproduces the crash, because there
// is no rolldown shim in that path. `--help` is enough — the crashing chunk is
// imported at startup regardless of the command.

const currentDir = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(currentDir, '../../../../..');
const bundledCliEntry = resolve(packageRoot, 'dist/cli.mjs');
const isBundleBuilt = existsSync(bundledCliEntry);

describe('CLI ESM bundle startup', () => {
  // Locally the bundle may not be built; skip rather than fail. In CI the
  // sdk-test job always runs `nx build twenty-sdk` first, so we require it there
  // and never let a missing artifact pass as green.
  const runOrSkip = isBundleBuilt || process.env.CI ? it : it.skip;

  runOrSkip(
    'runs `--help` from the bundled .mjs entry without a CJS-in-ESM crash',
    () => {
      if (!isBundleBuilt) {
        throw new Error(
          `Expected the built ESM entry at ${bundledCliEntry}. Run \`npx nx build twenty-sdk\` before this test.`,
        );
      }

      const result = spawnSync('node', [bundledCliEntry, '--help'], {
        encoding: 'utf8',
        timeout: 30_000,
      });

      const combinedOutput = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;

      expect(combinedOutput).not.toMatch(/Calling `require` for/);
      expect(combinedOutput).not.toMatch(/is not defined in ES module scope/);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('Usage: twenty');
    },
  );
});
