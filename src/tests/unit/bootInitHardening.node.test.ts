import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const BOOT_INIT_SOURCE = fs.readFileSync(
  path.resolve(process.cwd(), 'public/boot-init.js'),
  'utf8'
);

function runBootInitSandbox(opts: {
  origin?: string;
  pathname?: string;
  search?: string;
  hash?: string;
  booted?: boolean;
}) {
  const replacedUrls: string[] = [];
  let errorListener: ((ev: { target?: { tagName?: string } }) => void) | null = null;
  let scheduledTimeout: (() => void) | null = null;
  const attrs = new Map<string, string>();
  const classSet = new Set<string>();

  const locationObj = {
    origin: opts.origin ?? 'http://192.168.1.40:3000',
    pathname: opts.pathname ?? '/',
    search: opts.search ?? '',
    hash: opts.hash ?? '',
    href: `${opts.origin ?? 'http://192.168.1.40:3000'}${opts.pathname ?? '/'}${opts.search ?? ''}${opts.hash ?? ''}`,
    replace(next: string) {
      replacedUrls.push(next);
    },
  };

  const sandboxWindow: Record<string, unknown> = {
    __GMAO_BOOTED__: Boolean(opts.booted),
    location: locationObj,
    caches: {
      keys: async () => ['stale-v1'],
      delete: async () => true,
    },
    addEventListener(type: string, fn: (ev: { target?: { tagName?: string } }) => void) {
      if (type === 'error') errorListener = fn;
    },
  };

  const context = vm.createContext({
    window: sandboxWindow,
    navigator: {
      serviceWorker: {
        getRegistrations: async () => [{ unregister: async () => true }],
      },
    },
    document: {
      documentElement: {
        setAttribute(k: string, v: string) {
          attrs.set(k, v);
        },
        classList: {
          add(c: string) {
            classSet.add(c);
          },
          remove(c: string) {
            classSet.delete(c);
          },
        },
      },
      createElement() {
        return {};
      },
      head: {
        appendChild() {},
      },
    },
    localStorage: {
      getItem: () => null,
    },
    setTimeout(fn: () => void) {
      scheduledTimeout = fn;
      return 1;
    },
    URL,
    URLSearchParams,
    Date,
    Promise,
  });

  vm.runInContext(BOOT_INIT_SOURCE, context);
  return {
    replacedUrls,
    triggerScriptError: () => errorListener?.({ target: { tagName: 'SCRIPT' } }),
    triggerWatchdogTimeout: () => scheduledTimeout?.(),
  };
}

test('boot-init.js builds strictly same-origin relative retry path and preserves safe hash/query', async () => {
  const run = runBootInitSandbox({
    pathname: '//evil.example/app/',
    search: '?shell=mobile',
    hash: '#mobile',
    booted: false,
  });

  run.triggerScriptError();
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(run.replacedUrls.length, 1);
  const next = run.replacedUrls[0]!;
  assert.equal(next.startsWith('/'), true);
  assert.equal(next.startsWith('//'), false);
  assert.equal(next.includes('http://'), false);
  assert.equal(next.includes('https://'), false);
  assert.equal(next.includes('shell=mobile'), true);
  assert.equal(next.includes('__mod_retry='), true);
  assert.equal(next.endsWith('#mobile'), true);
});

test('boot-init.js does not retry twice when __mod_retry or __sw_healed is already in search', async () => {
  const run = runBootInitSandbox({
    pathname: '/',
    search: '?__mod_retry=1700000000',
    booted: false,
  });
  run.triggerScriptError();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(run.replacedUrls.length, 0);

  const run2 = runBootInitSandbox({
    pathname: '/',
    search: '?__sw_healed=1700000000',
    booted: false,
  });
  run2.triggerWatchdogTimeout();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(run2.replacedUrls.length, 0);
});

test('boot-init.js strips unsafe hash payloads and skips reload once __GMAO_BOOTED__ is true', async () => {
  const bootedRun = runBootInitSandbox({
    pathname: '/',
    booted: true,
  });
  bootedRun.triggerWatchdogTimeout();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(bootedRun.replacedUrls.length, 0);

  const unsafeHashRun = runBootInitSandbox({
    pathname: '/',
    hash: '#javascript:alert(1)',
    booted: false,
  });
  unsafeHashRun.triggerWatchdogTimeout();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(unsafeHashRun.replacedUrls.length, 1);
  assert.equal(unsafeHashRun.replacedUrls[0]!.includes('javascript:'), false);
  assert.equal(unsafeHashRun.replacedUrls[0]!.includes('__sw_healed='), true);
});
