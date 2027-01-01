// Guards the two promises of the update at opening (electron/updateFlow.cjs):
//
//   * the till always opens: with no internet, a line that hangs, a download that breaks off or is still going,
//     a full disk, an installer that does not start, and a version that failed before;
//   * nothing is installed that the release workflow did not build, and nothing before the till's data is
//     copied, in the middle of the day, or once the till is open.
//
// Run from the project root:   node --test scripts/check_updates.mjs
//
// scripts/check_windows_update.mjs does it for real, with installers on Windows.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const flow = require('../electron/updateFlow.cjs');
const files = require('../electron/updateFiles.cjs');
const proofs = require('../electron/updateProof.cjs');
const trust = require('../electron/updateTrust.json');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2027-01-10T06:00:00Z');
const never = () => new Promise(() => {});
const fails = (message) => async () => {
  throw new Error(message);
};

/** Opens a till on which everything works, apart from what `changes` breaks. */
async function openTill({ state = {}, ...changes } = {}) {
  const done = [];
  let kept = structuredClone(state);
  const step = (name, answer) => async () => {
    done.push(name);
    return answer;
  };
  const { installing, outcome } = await flow.updateAtOpening({
    check: step('check', { version: '9.9.9' }),
    download: step('download', 'installer.exe'),
    prove: step('prove'),
    backUp: step('backUp'),
    install: step('install'),
    loadState: () => kept,
    saveState: (next) => {
      kept = JSON.parse(JSON.stringify(next));
    },
    now: () => NOW,
    limits: { check: 30, download: 30, proof: 30, backup: 30 },
    ...changes,
  });
  return { installing, outcome, done, state: kept };
}

test('a new version is fetched, checked, and installed after the data is copied', async () => {
  const till = await openTill();
  assert.equal(till.installing, true);
  assert.deepEqual(till.done, ['check', 'download', 'prove', 'backUp', 'install']);
  assert.deepEqual(till.state.attempt, { version: '9.9.9', count: 1, at: NOW });
});

test('the till opens when there is nothing newer', async () => {
  const till = await openTill({
    check: async () => null,
    state: { waiting: { version: '9.9.8', since: NOW - DAY } },
  });
  assert.equal(till.installing, false);
  assert.equal(till.outcome, 'newest');
  assert.equal(till.state.waiting, undefined, 'a version that was taken back is forgotten');
});

for (const [what, changes, outcome] of [
  ['there is no internet', { check: fails('offline') }, 'not-checked'],
  ['the check hangs', { check: never }, 'not-checked'],
  ['the download breaks off', { download: fails('reset') }, 'not-downloaded'],
  ['the download takes too long', { download: never }, 'downloading'],
  ['nobody can say who built it', { prove: fails('no proof') }, 'not-proved'],
  ['the check of who built it hangs', { prove: never }, 'not-proved'],
  ['the data cannot be copied', { backUp: fails('disk full') }, 'no-copy'],
  ['copying the data hangs', { backUp: never }, 'no-copy'],
  ['the installer does not start', { install: fails('blocked') }, 'not-started'],
]) {
  test(`the till opens, and nothing is installed, when ${what}`, async () => {
    const till = await openTill(changes);
    assert.equal(till.installing, false);
    assert.equal(till.outcome, outcome);
    assert.ok(!till.done.includes('install'));
  });
}

test('a copy that takes too long is stopped before the till opens, and counts as a try', async () => {
  let signal;
  const till = await openTill({
    backUp: (_version, given) => {
      signal = given;
      return never();
    },
  });
  assert.equal(signal.aborted, true);
  assert.equal(till.state.attempt.count, 1);
  const line = await openTill({ download: fails('reset') });
  assert.equal(line.state.attempt, undefined, 'a bad line is not held against the version');
});

test('the till opens as soon as somebody presses Open now', async () => {
  const limits = { check: HOUR, download: HOUR, proof: HOUR, backup: HOUR };
  const skip = new Promise((resolve) => setTimeout(resolve, 20));
  for (const waiting of [{ check: never }, { download: never }]) {
    const till = await openTill({ ...waiting, limits, skip });
    assert.equal(till.installing, false);
  }
});

test('a till reopened in the middle of the day opens at once', async () => {
  for (const state of [
    { openWork: true, seenAt: NOW - HOUR },
    { openWork: false, seenAt: NOW - HOUR, lastSaleAt: NOW - HOUR / 2 },
  ]) {
    const till = await openTill({ state });
    assert.equal(till.outcome, 'trading');
    assert.deepEqual(till.done, []);
  }
});

test('a shift left open overnight does not hold the morning update', async () => {
  const state = { openWork: true, seenAt: NOW - 9 * HOUR, lastSaleAt: NOW - 9 * HOUR };
  assert.equal((await openTill({ state })).installing, true);
});

test('a till that is always busy is held for a week at most', async () => {
  const busy = { openWork: true, seenAt: NOW - HOUR };
  const held = (days) => ({ ...busy, waiting: { version: '9.9.9', since: NOW - days * DAY } });
  assert.equal((await openTill({ state: held(6) })).installing, false);
  assert.equal((await openTill({ state: held(8) })).installing, true);
});

test('a version that failed twice is left alone for a week, and a newer one is not', async () => {
  const attempt = (version, count, at) => ({ attempt: { version, count, at } });
  const again = await openTill({ state: attempt('9.9.9', 1, NOW - HOUR) });
  assert.equal(again.installing, true);
  assert.equal(again.state.attempt.count, 2);

  const given = await openTill({ state: attempt('9.9.9', 2, NOW - HOUR) });
  assert.equal(given.outcome, 'gave-up');
  assert.deepEqual(given.done, ['check']);

  const later = await openTill({ state: attempt('9.9.9', 2, NOW - 8 * DAY) });
  assert.equal(later.installing, true);
  assert.equal(later.state.attempt.count, 1);

  assert.equal((await openTill({ state: attempt('9.9.8', 2, NOW - HOUR) })).installing, true);
});

test('an installed version is no longer waiting', () => {
  const state = {
    language: 'ar',
    attempt: { version: '9.9.9', count: 1, at: NOW },
    waiting: { version: '9.9.9', since: NOW },
  };
  const settled = flow.settleAttempt(state, '9.9.9');
  assert.equal(settled.attempt, undefined);
  assert.equal(settled.waiting, undefined);
  assert.equal(settled.language, 'ar');
  assert.equal(flow.settleAttempt(state, '9.9.8'), state);
});

test('behind an open till a version is fetched and never installed', async () => {
  const fetched = [];
  let state = { language: 'ar' };
  await flow.fetchBehindTill({
    check: async () => ({ version: '9.9.9' }),
    download: async () => fetched.push('download'),
    loadState: () => state,
    saveState: (next) => {
      state = next;
    },
    now: () => NOW,
  });
  assert.deepEqual(fetched, ['download']);
  assert.deepEqual(state, { language: 'ar', waiting: { version: '9.9.9', since: NOW } });
});

test("the shop's data is copied whole, without the caches, and two copies are kept", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'zirr-pos-data-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const database = join(folder, 'IndexedDB', 'file__0.indexeddb.leveldb');
  mkdirSync(database, { recursive: true });
  mkdirSync(join(folder, 'Cache'));
  writeFileSync(join(database, '000003.log'), 'sales');
  writeFileSync(join(database, 'LOCK'), '');
  writeFileSync(join(folder, 'Local State'), 'key');
  writeFileSync(join(folder, 'Cache', 'big'), 'x');

  for (const version of ['1.2.1', '1.2.2', '1.2.3']) {
    await files.backUp(folder, version);
    // Two folders made in the same millisecond have no order.
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const copy = (version, ...rest) => join(folder, 'before-update', version, ...rest);
  const log = ['IndexedDB', 'file__0.indexeddb.leveldb', '000003.log'];
  assert.equal(readFileSync(copy('1.2.3', ...log), 'utf8'), 'sales');
  assert.equal(readFileSync(copy('1.2.3', 'Local State'), 'utf8'), 'key');
  assert.ok(!existsSync(copy('1.2.3', 'Cache')));
  assert.ok(existsSync(copy('1.2.2')));
  assert.ok(!existsSync(copy('1.2.1')));

  await assert.rejects(files.backUp(folder, '1.2.4', AbortSignal.abort()));
  assert.ok(!existsSync(copy('1.2.4')), 'half a copy must not look like a whole one');
  assert.ok(existsSync(copy('1.2.2')), 'nor take the place of one');
});

test("the till's notes survive a damaged file", (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'zirr-pos-notes-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  assert.deepEqual(files.loadState(folder), {});
  files.saveState(folder, { language: 'en' });
  assert.deepEqual(files.loadState(folder), { language: 'en' });
  writeFileSync(join(folder, 'update-state.json'), '{"lang');
  assert.deepEqual(files.loadState(folder), {});
});

/** A proof as GitHub writes it, without its signature. */
function proofOf(name, sha256, changes = {}) {
  const statement = {
    predicateType: 'https://slsa.dev/provenance/v1',
    subject: [{ name, digest: { sha256 } }],
    ...changes,
  };
  return {
    dsseEnvelope: {
      payloadType: 'application/vnd.in-toto+json',
      payload: Buffer.from(JSON.stringify(statement)).toString('base64'),
    },
  };
}

test('a proof counts only for its own file and its own version', () => {
  const hash = 'a'.repeat(64);
  const name = 'Zirr-POS-Setup-1.2.1.exe';
  assert.ok(proofs.namesInstaller(proofOf(name, hash), '1.2.1', hash));
  assert.ok(!proofs.namesInstaller(proofOf(name, hash), '1.2.1', 'b'.repeat(64)));
  // An old installer, really ours, offered as if it were newer.
  assert.ok(!proofs.namesInstaller(proofOf(name, hash), '1.2.2', hash));
  assert.ok(!proofs.namesInstaller(proofOf(name, hash, { predicateType: 'x' }), '1.2.1', hash));
  for (const nothing of [null, {}, { dsseEnvelope: {} }, { dsseEnvelope: { payload: '%' } }]) {
    assert.ok(!proofs.namesInstaller(nothing, '1.2.1', hash));
  }
});

test('only the release workflow on main counts as the builder', () => {
  const builder = new RegExp(proofs.certificateRules(trust).subjectAlternativeName);
  const from = (path) => `https://github.com/abu-arandas/${path}`;
  assert.match(from('zirr-pos/.github/workflows/build-windows.yml@refs/heads/main'), builder);
  for (const other of [
    'zirr-pos/.github/workflows/build-windows.yml@refs/heads/main2',
    'zirr-pos/.github/workflows/build-windows.yml@refs/pull/1/merge',
    'zirr-pos/.github/workflows/other.yml@refs/heads/main',
    'a/b/.github/workflows/build-windows.yml@refs/heads/main',
  ]) {
    assert.doesNotMatch(from(other), builder);
  }
});

test('the proof is looked for beside the installer, and only for a real version', () => {
  assert.equal(
    proofs.proofUrl(trust, '1.2.1'),
    'https://github.com/abu-arandas/zirr-pos/releases/download/v1.2.1/Zirr-POS-Setup-1.2.1.exe.sigstore.json',
  );
  assert.equal(proofs.proofUrl(trust, '../../x'), null);
});
