// The files the updater keeps in the till's data folder: what it remembers between openings, and
// the copy of the till's data it makes before it installs anything.

const fs = require('node:fs');
const path = require('node:path');

const STATE_FILE = 'update-state.json';
const COPIES = 'before-update';
const COPIES_KEPT = 2;
const UNFINISHED = 'unfinished';

// Everything that is the shop's: sales, products, staff, settings, and the cloud login with the
// key Windows encrypted it with. The rest of the folder is Chromium's caches, which it refills.
const SHOP_DATA = ['IndexedDB', 'Local Storage', 'Local State', 'device-login.bin'];

// The installer, the new version unpacked, and the old one kept until it is replaced.
const ROOM_NEEDED = 1.5 * 1024 ** 3;

/** What was written last, or nothing at all when the file is missing or damaged. */
function loadState(folder) {
  try {
    const state = JSON.parse(fs.readFileSync(path.join(folder, STATE_FILE), 'utf8'));
    return state && typeof state === 'object' && !Array.isArray(state) ? state : {};
  } catch {
    return {};
  }
}

/** Writes beside the file and swaps, so a power cut leaves the old one and never half of a new one. */
function saveState(folder, state) {
  const file = path.join(folder, STATE_FILE);
  try {
    fs.writeFileSync(`${file}.new`, JSON.stringify(state));
    fs.renameSync(`${file}.new`, file);
  } catch (err) {
    console.error('Update: could not write its notes:', err.message);
  }
}

/**
 * Copies the shop's data into `before-update/<version>`, and keeps the newest two copies. A copy
 * gets its name once it is whole: one that `signal` stops, or a power cut, never looks like one.
 */
async function backUp(folder, version, signal) {
  const { bavail, bsize } = await fs.promises.statfs(folder);
  if (bavail * bsize < ROOM_NEEDED) throw new Error('not enough room on the disk');

  const copies = path.join(folder, COPIES);
  const target = path.join(copies, version);
  const unfinished = path.join(copies, UNFINISHED);
  await fs.promises.rm(unfinished, { recursive: true, force: true });
  await fs.promises.mkdir(unfinished, { recursive: true });
  for (const name of SHOP_DATA) {
    const source = path.join(folder, name);
    if (!fs.existsSync(source)) continue;
    await fs.promises.cp(source, path.join(unfinished, name), {
      recursive: true,
      // A database's LOCK is empty, and Windows refuses to read one that is in use.
      filter: (entry) => !signal?.aborted && path.basename(entry) !== 'LOCK',
    });
  }
  signal?.throwIfAborted();
  await fs.promises.rm(target, { recursive: true, force: true });
  await fs.promises.rename(unfinished, target);

  const kept = (await fs.promises.readdir(copies, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => ({ name, at: fs.statSync(path.join(copies, name)).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  for (const { name } of kept.slice(COPIES_KEPT)) {
    await fs.promises.rm(path.join(copies, name), { recursive: true, force: true });
  }
}

module.exports = { loadState, saveState, backUp };
