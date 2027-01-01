// What a till does about a new version when it opens: look for one, fetch it, check who built it,
// copy the till's data aside, and start the installer. Nobody is asked anything.
//
// The rule above all others is that the till opens. Every step has a limit, every step may fail,
// and each of those ends with the till open on the version it has. Nothing is installed once the
// till is open, because by then somebody may be selling.
//
// Everything this touches is handed in, so the order, the limits and the failures can be tried
// without a till (scripts/check_updates.mjs).

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const LIMITS = {
  // Long enough for a slow line to answer, short enough for a shop with no internet.
  check: 8 * 1000,
  // A download that is not done by then goes on behind the open till, for the next opening.
  download: 2 * MINUTE,
  proof: 30 * 1000,
  backup: MINUTE,
};

// A till last used this recently, with a shift or a bill open, was closed in the middle of the day.
const STILL_TRADING = 4 * HOUR;
const JUST_SOLD = HOUR;
// A till that is always in the middle of something still gets its version in the end.
const HELD_LONG_ENOUGH = 7 * DAY;
// Two tries, then the version is left alone for a week, so a bad one cannot hold up every opening.
const MOST_TRIES = 2;
const TRY_AGAIN_AFTER = 7 * DAY;

const LATE = Symbol('late');

/** `work`, or LATE when it takes longer than `ms` or `skip` comes first. `work` itself goes on. */
function within(work, ms, skip) {
  let timer;
  const limit = new Promise((resolve) => {
    timer = setTimeout(resolve, ms, LATE);
  });
  // Nobody is waiting any more for work that fails after its limit.
  work.catch(() => {});
  const skipped = skip ? skip.then(() => LATE) : limit;
  return Promise.race([work, limit, skipped]).finally(() => clearTimeout(timer));
}

/** True when the till was closed in the middle of the day's work rather than at the end of it. */
function isTrading(state, now) {
  const since = (time) => (typeof time === 'number' ? Math.abs(now - time) : Infinity);
  return (
    (state.openWork === true && since(state.seenAt) < STILL_TRADING) ||
    since(state.lastSaleAt) < JUST_SOLD
  );
}

/** What the last try came to, read when the till starts again. */
function settleAttempt(state, currentVersion) {
  if (state.attempt?.version !== currentVersion) return state;
  const last = { outcome: 'installed', version: currentVersion };
  return { ...state, attempt: undefined, waiting: undefined, last };
}

/**
 * Runs at every opening, before the till's window. Resolves `{ installing }`: true when the
 * installer has started and the app must close for it, false when the till has to open now.
 */
async function updateAtOpening({
  check,
  download,
  prove,
  backUp,
  install,
  loadState,
  saveState,
  show = () => {},
  skip,
  now = Date.now,
  limits = LIMITS,
}) {
  let state = loadState();
  const save = (changes) => {
    state = { ...state, ...changes };
    saveState(state);
  };
  const open = (outcome, version) => {
    save({ last: { outcome, version, at: now() } });
    return { installing: false, outcome };
  };

  const heldFor = state.waiting ? now() - state.waiting.since : 0;
  if (isTrading(state, now()) && heldFor < HELD_LONG_ENOUGH) {
    return { installing: false, outcome: 'trading' };
  }

  let version;
  try {
    show({ step: 'checking' });
    const found = await within(check(), limits.check, skip);
    if (found === LATE) return open('not-checked');
    if (!found) {
      // Also when a version this till was waiting for has been taken back.
      save({ waiting: undefined });
      return open('newest');
    }
    version = found.version;
  } catch {
    return open('not-checked');
  }

  if (state.waiting?.version !== version) save({ waiting: { version, since: now() } });
  const tried = state.attempt?.version === version ? state.attempt : { version, count: 0, at: 0 };
  const rested = now() - tried.at >= TRY_AGAIN_AFTER;
  if (tried.count >= MOST_TRIES && !rested) return open('gave-up', version);

  let file;
  try {
    show({ step: 'downloading', percent: 0 });
    const fetched = download((percent) => show({ step: 'downloading', percent }));
    file = await within(fetched, limits.download, skip);
    if (file === LATE) return open('downloading', version);
  } catch {
    return open('not-downloaded', version);
  }

  try {
    show({ step: 'proving' });
    if ((await within(prove({ file, version }), limits.proof)) === LATE) {
      return open('not-proved', version);
    }
  } catch (err) {
    console.error('Update: refused to install', version, err?.message);
    return open('not-proved', version);
  }

  // A try begins here. What fails before is mostly the line, which may be back at the next opening.
  // Written first: an installer that fails may never give the app the chance to write it after.
  save({ attempt: { version, count: rested ? 1 : tried.count + 1, at: now() } });
  const copying = new AbortController();
  try {
    show({ step: 'copying' });
    const copied = await within(backUp(version, copying.signal), limits.backup);
    if (copied === LATE) {
      // The till is about to write to what is being copied.
      copying.abort();
      return open('no-copy', version);
    }
  } catch (err) {
    console.error('Update: could not copy the data aside:', err?.message);
    return open('no-copy', version);
  }

  show({ step: 'installing' });
  try {
    await install(file);
  } catch (err) {
    console.error('Update: the installer did not start:', err?.message);
    return open('not-started', version);
  }
  return { installing: true, outcome: 'installing' };
}

/**
 * Looks for a version behind the open till and fetches it, so that the next opening only has to
 * install it. Never installs.
 */
async function fetchBehindTill({ check, download, loadState, saveState, now = Date.now }) {
  try {
    const found = await check();
    const state = loadState();
    if (!found) {
      if (state.waiting) saveState({ ...state, waiting: undefined });
      return;
    }
    if (state.waiting?.version !== found.version) {
      saveState({ ...state, waiting: { version: found.version, since: now() } });
    }
    await download(() => {});
  } catch (err) {
    console.error('Update: nothing fetched behind the till:', err?.message);
  }
}

module.exports = { LIMITS, isTrading, settleAttempt, updateAtOpening, fetchBehindTill };
