/*
 * Loaded before every test file (see "test" in package.json).
 * Node 24 names the mock.module option `exports`; Node 22 calls it `namedExports`.
 * The tests use `exports`, and this translates it on Node 22 so `npm test` works on both.
 */
import { mock } from 'node:test';

const [major] = process.versions.node.split('.').map(Number);

if (major < 24) {
  const original = mock.module;
  mock.module = function moduleWithExports(specifier, options = {}) {
    if (!options.exports) return original.call(this, specifier, options);
    const { exports, ...rest } = options;
    const { default: defaultExport, ...namedExports } = exports;
    const resolved = new URL(specifier, callerUrl()).href;
    return original.call(this, resolved, { ...rest, namedExports, ...(defaultExport !== undefined && { defaultExport }) });
  };
}

/** The URL of the test file that called mock.module, so relative paths resolve from there. */
function callerUrl() {
  const lines = new Error().stack.split('\n');
  const line = lines.find((l) => l.includes('file://') && !l.includes('/tests/setup.js'));
  return line.match(/(file:\/\/[^\s)]+?):\d+:\d+/)[1];
}
