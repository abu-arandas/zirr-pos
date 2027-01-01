// Joins the opening update (updateFlow.cjs) to the real till: electron-updater finds and fetches
// the version, updateProof.cjs checks who built it, and a small window says what is going on.

const { app, BrowserWindow, ipcMain, net } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const trust = require('./updateTrust.json');
const { proofUrl, checkInstaller } = require('./updateProof.cjs');
const { loadState, saveState, backUp } = require('./updateFiles.cjs');
const { settleAttempt, updateAtOpening, fetchBehindTill } = require('./updateFlow.cjs');

const DAY = 24 * 60 * 60 * 1000;
const FIVE_MINUTES = 5 * 60 * 1000;
// A till that opens at once should not flash a second window on the way.
const SHOW_WINDOW_AFTER = 600;
const LARGEST_PROOF = 1024 * 1024;

/**
 * The till's updater. `isTillWindow(event)` says whether a message came from the till's own window,
 * the only one whose word counts.
 */
function createUpdater({ isTillWindow }) {
  const folder = app.getPath('userData');
  // Only an installed Windows till can be replaced by an installer.
  const enabled = app.isPackaged && process.platform === 'win32';
  const load = () => loadState(folder);
  const save = (state) => saveState(folder, state);
  let window = null;

  const autoUpdater = enabled ? require('electron-updater').autoUpdater : null;
  if (autoUpdater) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.disableWebInstaller = true;
    // Every call below handles its own failure. Without a listener Node would end the app instead.
    autoUpdater.on('error', (err) => console.error('Update:', err?.message));
  }

  async function check() {
    if (!net.isOnline()) throw new Error('no internet');
    const result = await autoUpdater.checkForUpdates();
    return result?.isUpdateAvailable ? { version: result.updateInfo.version } : null;
  }

  async function download(onPercent) {
    const report = ({ percent }) => onPercent(Math.round(percent));
    autoUpdater.on('download-progress', report);
    try {
      const [file] = await autoUpdater.downloadUpdate();
      return file;
    } finally {
      autoUpdater.off('download-progress', report);
    }
  }

  async function prove({ file, version }) {
    const url = proofUrl(trust, version);
    if (!url) throw new Error(`not a version: ${version}`);
    const response = await net.fetch(url, { signal: AbortSignal.timeout(20 * 1000) });
    if (!response.ok) throw new Error(`no proof of who built it (${response.status})`);
    const text = await response.text();
    if (text.length > LARGEST_PROOF) throw new Error('the proof is too large');
    const cachePath = path.join(app.getPath('sessionData'), 'sigstore');
    await checkInstaller({ file, version, proof: JSON.parse(text), trust, cachePath });
  }

  /** Starts the installer, which shows its own progress, replaces the app and opens the till again. */
  function install(file) {
    return new Promise((resolve, reject) => {
      const installer = spawn(file, ['--updated', '--force-run'], {
        detached: true,
        stdio: 'ignore',
      });
      installer.once('error', reject);
      installer.once('spawn', () => {
        installer.unref();
        resolve();
      });
    });
  }

  function openProgressWindow(language) {
    window = new BrowserWindow({
      width: 460,
      height: 260,
      frame: false,
      resizable: false,
      show: false,
      center: true,
      title: 'Zirr POS',
      webPreferences: {
        preload: path.join(__dirname, 'updatingPreload.cjs'),
        // Its own empty session, so the till's database stays closed while it is copied.
        partition: 'updating',
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    window.on('closed', () => {
      window = null;
    });
    window.loadFile(path.join(__dirname, 'updating.html'), { query: { lang: language } });
    return window;
  }

  /**
   * Resolves true when the installer is running and the app has to close, false when the till has
   * to open. Never rejects: a till that cannot update still sells.
   */
  async function runAtOpening() {
    if (!enabled) return false;
    let timer;
    let stopWaiting = () => {};
    const openTheTill = (event) => {
      if (window && event.sender === window.webContents) stopWaiting();
    };
    try {
      const state = settleAttempt(load(), app.getVersion());
      save(state);
      const progress = openProgressWindow(state.language === 'en' ? 'en' : 'ar');
      timer = setTimeout(() => window?.show(), SHOW_WINDOW_AFTER);
      const skip = new Promise((resolve) => {
        stopWaiting = resolve;
      });
      // Closing the little window means the same as its button: open the till.
      progress.once('closed', () => stopWaiting());
      ipcMain.on('updating-open-till', openTheTill);

      let latest = { step: 'checking' };
      const show = (step) => {
        latest = step;
        if (step.step === 'installing') window?.show();
        window?.webContents.send('updating', step);
      };
      progress.webContents.once('did-finish-load', () => show(latest));

      const { installing, outcome } = await updateAtOpening({
        check,
        download,
        prove,
        backUp: (version, signal) => backUp(folder, version, signal),
        install,
        loadState: load,
        saveState: save,
        show,
        skip,
      });
      console.log('Update:', outcome);
      return installing;
    } catch (err) {
      console.error('Update: gave way to the till:', err?.message);
      return false;
    } finally {
      clearTimeout(timer);
      ipcMain.off('updating-open-till', openTheTill);
    }
  }

  /** Once the till's window is there: the small one goes, and new versions are fetched behind it. */
  function tillIsOpen() {
    window?.destroy();
    if (!enabled) return;
    const fetchNext = () => fetchBehindTill({ check, download, loadState: load, saveState: save });
    void fetchNext();
    setInterval(fetchNext, DAY);
    setInterval(() => save({ ...load(), seenAt: Date.now() }), FIVE_MINUTES);
  }

  // What the till is in the middle of, so that the next opening knows a break from a new day.
  ipcMain.on('till-activity', (event, activity) => {
    if (!enabled || !isTillWindow(event) || !activity) return;
    const { openWork, lastSaleAt, language } = activity;
    save({
      ...load(),
      openWork: openWork === true,
      lastSaleAt: Number.isFinite(lastSaleAt) ? lastSaleAt : null,
      language: language === 'en' ? 'en' : 'ar',
      seenAt: Date.now(),
    });
  });
  app.on('before-quit', () => {
    if (enabled && load().openWork) save({ ...load(), seenAt: Date.now() });
  });

  ipcMain.handle('update-status', (event) => {
    if (!enabled || !isTillWindow(event)) return null;
    const { last, waiting } = load();
    return { outcome: last?.outcome ?? null, waiting: waiting?.version ?? null };
  });

  return { runAtOpening, tillIsOpen, focus: () => window?.focus() };
}

module.exports = { createUpdater };
