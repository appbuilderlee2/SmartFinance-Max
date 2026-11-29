// Post-build guard for backend sync shipping (the FuelMate lesson: a sync
// file that never reaches the built app fails silently with a 404/blank
// page). This repo has no hand-maintained service-worker file list —
// vite.config.ts generates precache-manifest.json from the emitted bundle
// and the service worker precaches exactly that manifest — so the guard
// asserts the built output instead: every emitted JS asset is listed in
// the manifest, and the sync code is inside one of those assets.
//
// `npm test` runs before `npm run build` in CI, so this test skips when
// dist/ does not exist yet. The e2e/backend-sync.spec.ts "ships in the
// precache manifest" test performs the same check against the preview
// server after the build, which is the check that runs in CI.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const manifestPath = 'dist/precache-manifest.json';
const hasDist = existsSync(manifestPath);

describe('backend sync ships in the built app', () => {
  it.skipIf(!hasDist)('precache manifest covers every emitted JS asset', () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      buildId: string;
      assets: { path: string; sha256: string }[];
    };
    expect(manifest.buildId).toMatch(/^[a-f0-9]{20}$/);
    const listed = new Set(manifest.assets.map((asset) => asset.path.replace(/^\.\//, '')));
    const emitted = readdirSync('dist/assets').filter((name) => name.endsWith('.js'));
    expect(emitted.length).toBeGreaterThan(0);
    for (const file of emitted) expect(listed.has(`assets/${file}`)).toBe(true);
  });

  it.skipIf(!hasDist)('sync code is bundled into the emitted JS', () => {
    const emitted = readdirSync('dist/assets').filter((name) => name.endsWith('.js'));
    const bundled = emitted.map((file) => readFileSync(`dist/assets/${file}`, 'utf8')).join('\n');
    // The backend-sync localStorage keys and the shared-app room selector
    // only exist in utils/backendSync.ts; if they are missing from dist,
    // the sync UI would ship without its implementation.
    expect(bundled).toContain('smartfinance_backend_token');
    expect(bundled).toContain('smartfinance-max');
  });
});
