// vitest config (issue #7, the frontend test foundation; issue #139, the component-render harness).
// Independent of vite.config.ts: the latter loads @wailsio/runtime's wails vite plugin and
// generates bindings, which depend on the wails runtime; unit tests run in a wails-free vitest
// process on jsdom. The svelte plugin compiles .svelte components and .svelte.ts runes modules, so
// a test mounts the real component with svelte's mount() and fakes only the Wails boundary
// (vi.mock of '@wailsio/runtime' and the @bindings wrappers it imports), as in
// translateWindowPinDefault.test.ts. Assert rendered behavior that way, not by regexing the source.
//
// Node localStorage note: Node >= 25 defines its own localStorage / sessionStorage on globalThis,
// which vitest's jsdom environment does not replace; vitest.setup.ts points both at jsdom's
// Storage, so the tests need no NODE_OPTIONS on any Node version.
import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

// Issue #200: the svelte plugin lets a test mount a real component (mountedSourceSwitch.test.ts); the
// 'browser' condition makes svelte resolve its client build, which mount() needs.
export default defineConfig({
  plugins: [svelte()],
  // issue #52: lang.ts / i18n import the generated model enum via @bindings (a plain,
  // runtime-light TS file), so unit tests need the same alias vite.config.ts declares.
  resolve: {
    alias: { '@bindings': resolve(import.meta.dirname, 'bindings') },
    conditions: ['browser'],
  },
  test: {
    environment: 'jsdom',
    // Give jsdom an origin: otherwise some web globals need a window origin during initialization.
    environmentOptions: { jsdom: { url: 'http://localhost/' } },
    include: ['src/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
