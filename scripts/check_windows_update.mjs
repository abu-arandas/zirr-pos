// Updates a real till on Windows, the way a shop's would: a Windows user who is not an administrator, an older
// installed version, and the new installer with the proof GitHub wrote for it.
//
//   * the old version replaces itself at opening, without an administrator, and keeps the till's data;
//   * it opens, and stays as it was, with no internet, in the middle of the day, when the download breaks off,
//     when the installer was changed on the way, and when there is no proof of who built it;
//   * "Open now" opens the till while a slow download goes on;
//   * the proof is refused when it names another repository, branch or workflow;
//   * the installer takes the place of the copy that 1.1.1 and older put in Program Files, and keeps its data.
//
// It makes a Windows user and installs programs, so it belongs on a machine that is thrown away. GitHub runs it
// (.github/workflows/build-windows.yml) after the installer is built:
//
//   node scripts/check_windows_update.mjs <new installer> <its proof> <the installer of 1.1.1>
//
// GITHUB_REF is the branch the proof has to name. On main that is the one every till asks for.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { basename, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { checkInstaller } = require('../electron/updateProof.cjs');
const [installer, proof, previousInstaller] = process.argv.slice(2).map((path) => resolve(path));
const ref = process.env.GITHUB_REF;
const version = /Setup-(.+)\.exe$/.exec(installer)[1];
const OLD_VERSION = '0.0.1';

const FEED_PORT = 8123;
const DEBUG_PORT = 9333;
const USER = 'till';
const PASSWORD = `Aa1!${randomBytes(6).toString('hex')}`;
// Somewhere both Windows users can read.
const SHARED = 'C:\\zirr-check';
const PICTURES = resolve('release-check');
const HOME = `C:\\Users\\${USER}`;
const APP = `${HOME}\\AppData\\Local\\Programs\\zirr-pos\\Zirr POS.exe`;
const DATA = `${HOME}\\AppData\\Roaming\\EA POS`;
const STATE = join(DATA, 'update-state.json');

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Asks until the answer is true, or stops with what it was waiting for. */
async function until(what, seconds, ask) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const answer = await ask();
    if (answer) return answer;
    await wait(500);
  }
  throw new Error(`Waited ${seconds} seconds for this: ${what}`);
}

const powershell = (script) =>
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; ${script}`],
    { encoding: 'utf8', timeout: 5 * 60 * 1000 },
  ).trim();

/** The version of a program, or none: while an installer replaces it, the file is gone for a moment. */
const installedVersion = (exe) =>
  powershell(
    `$file = Get-Item '${exe}' -ErrorAction SilentlyContinue; ` +
      "if ($file) { $file.VersionInfo.ProductVersion } else { 'none' }",
  );

const isRunning = (folder) =>
  powershell(
    `@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${folder}*' }).Count`,
  ) !== '0';

/** Runs a program as the till's own Windows user, in that user's own folders. */
function asTill(program, args = '', { waitForIt = false } = {}) {
  const local = `${HOME}\\AppData\\Local`;
  const script = join(SHARED, 'run.cmd');
  const lines = [
    '@echo off',
    `set USERPROFILE=${HOME}`,
    `set APPDATA=${HOME}\\AppData\\Roaming`,
    `set LOCALAPPDATA=${local}`,
    `set TEMP=${local}\\Temp`,
    `set TMP=${local}\\Temp`,
    `set USERNAME=${USER}`,
    program ? `start "" ${waitForIt ? '/wait ' : ''}"${program}" ${args}` : '',
    // Start-Process fails when the program it has just started is already over.
    'ping -n 4 127.0.0.1 > nul',
  ];
  writeFileSync(script, lines.join('\r\n'));
  const start =
    `$password = ConvertTo-SecureString '${PASSWORD}' -AsPlainText -Force; ` +
    `$who = New-Object System.Management.Automation.PSCredential('${USER}', $password); ` +
    `$process = Start-Process cmd.exe -ArgumentList '/c ${script}' -Credential $who ` +
    `-LoadUserProfile -WorkingDirectory '${SHARED}' -WindowStyle Hidden -PassThru; ` +
    // Not -Wait, which also waits for everything the program has started: the till itself.
    '$process.WaitForExit()';
  // Without pipes: the till would inherit them, and they close only when it does.
  const { status } = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; ${start}`],
    { stdio: 'ignore', timeout: 5 * 60 * 1000 },
  );
  assert.equal(status, 0, `${program} did not start as ${USER}`);
}

// ---- The app, looked at through Chromium's debugging port ----------------------------------------------------

async function pages() {
  try {
    const answer = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    return await answer.json();
  } catch {
    return [];
  }
}

const page = async (name) => (await pages()).find(({ url }) => url.includes(name));

/** Sends one command to a page and gives back its result. */
function command({ webSocketDebuggerUrl }, method, params = {}) {
  return new Promise((done, failed) => {
    const socket = new WebSocket(webSocketDebuggerUrl);
    socket.onerror = () => failed(new Error(`The app did not answer ${method}`));
    // Nothing else says so when the app closes before it has answered.
    socket.onclose = () => failed(new Error(`The app closed during ${method}`));
    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method, params }));
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id !== 1) return;
      socket.close();
      if (message.error) failed(new Error(message.error.message));
      else done(message.result);
    };
  });
}

async function run(target, expression) {
  const { result, exceptionDetails } = await command(target, 'Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? 'failed');
  return result.value;
}

async function picture(target, name) {
  const { data } = await command(target, 'Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(PICTURES, `${name}.png`), Buffer.from(data, 'base64'));
}

const tillWindow = (seconds = 60) =>
  until('the till is open', seconds, () => page('dist/index.html'));

// A sale that has to be there afterwards, kept where the app keeps its own.
const MARK = `new Promise((done, failed) => {
  const open = indexedDB.open('update-check', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('sales');
  open.onerror = () => failed(open.error);
  open.onsuccess = () => {
    const write = open.result.transaction('sales', 'readwrite');
    write.objectStore('sales').put('12.500', 'sale-1');
    write.oncomplete = () => { open.result.close(); done(true); };
  };
})`;
const READ_MARK = `new Promise((done) => {
  const open = indexedDB.open('update-check', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('sales');
  open.onsuccess = () => {
    const read = open.result.transaction('sales').objectStore('sales').get('sale-1');
    read.onsuccess = () => { open.result.close(); done(read.result ?? null); };
  };
})`;

async function closeApp(folder) {
  const [any] = await pages();
  if (any) await command(any, 'Browser.close').catch(() => {});
  await wait(2000);
  powershell(
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${folder}*' } | ` +
      'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }',
  );
  await until('the app is closed', 30, () => !isRunning(folder));
}

// ---- A releases page -----------------------------------------------------------------------------------------

/** What the page serves, by name: a file, text, or a function that answers by itself. */
let shelf = {};
const feed = createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://feed').pathname.slice(1));
  const item = shelf[name];
  console.log(`  feed: ${request.method} ${name} ${item ? '' : '(not there)'}`);
  if (!item) response.writeHead(404).end();
  else if (typeof item === 'function') item(request, response);
  else if (item.text) response.end(item.text);
  else {
    response.writeHead(200, { 'content-length': statSync(item.file).size });
    createReadStream(item.file).pipe(response);
  }
});

/** The list electron-updater reads, for an installer that stands on the shelf. */
function latest(file) {
  const sha512 = createHash('sha512').update(readFileSync(file)).digest('base64');
  const name = basename(installer);
  return [
    `version: ${version}`,
    'files:',
    `  - url: ${name}`,
    `    sha512: ${sha512}`,
    `    size: ${statSync(file).size}`,
    `path: ${name}`,
    `sha512: ${sha512}`,
    "releaseDate: '2027-01-01T00:00:00.000Z'",
    '',
  ].join('\n');
}

const INSTALLER = basename(installer);
const PROOF = `${INSTALLER}.sigstore.json`;
const wholeShelf = () => ({
  'latest.yml': { text: latest(installer) },
  [INSTALLER]: { file: installer },
  [PROOF]: { file: proof },
});

// ---- Getting ready -------------------------------------------------------------------------------------------

/** This same app as an older version, told to look at the page above and to trust this branch's proof. */
function buildOldVersion() {
  const folder = resolve('release-old');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, 'trust'), { recursive: true });
  const url = `http://127.0.0.1:${FEED_PORT}`;
  const trust = {
    ...require('../electron/updateTrust.json'),
    ref,
    proofUrl: `${url}/{file}.sigstore.json`,
  };
  writeFileSync(join(folder, 'trust', 'updateTrust.json'), JSON.stringify(trust));
  const config = {
    ...require('../electron-builder.config.cjs'),
    extraMetadata: { version: OLD_VERSION },
    publish: [{ provider: 'generic', url }],
    directories: { output: 'release-old', buildResources: 'buildResources' },
    files: [
      'dist/**/*',
      'electron/**/*',
      '!electron/updateTrust.json',
      { from: 'release-old/trust', to: 'electron' },
    ],
  };
  const file = join(folder, 'config.json');
  writeFileSync(file, JSON.stringify(config));
  const builder = require.resolve('electron-builder/cli.js');
  execFileSync(process.execPath, [builder, '--win', '--config', file, '--publish', 'never'], {
    stdio: 'inherit',
  });
  return join(folder, `Zirr-POS-Setup-${OLD_VERSION}.exe`);
}

function addWindowsUser() {
  powershell(
    `New-LocalUser -Name '${USER}' -Password (ConvertTo-SecureString '${PASSWORD}' -AsPlainText -Force) ` +
      `-PasswordNeverExpires | Out-Null; Add-LocalGroupMember -SID 'S-1-5-32-545' -Member '${USER}'`,
  );
  // The first program a user runs makes their folders.
  asTill(null);
  assert.ok(existsSync(`${HOME}\\AppData\\Local`), 'the new user has no folders');
}

const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {});
const writeState = (changes) =>
  writeFileSync(STATE, JSON.stringify({ ...readState(), ...changes }));

const openOldTill = () => asTill(APP, `--remote-debugging-port=${DEBUG_PORT}`);

const failures = [];

/** Runs one check, notes what went wrong, and leaves the next one a closed till. */
async function check(what, steps) {
  console.log(`\n${what}`);
  try {
    await steps();
    console.log('  passed');
  } catch (err) {
    failures.push(what);
    console.error(`  FAILED: ${err.message}`);
    console.error('  windows:', (await pages()).map(({ url }) => url).join(', ') || 'none');
    console.error('  notes:', JSON.stringify(readState()));
    pictureOfScreen(what);
  }
  await closeApp(HOME).catch((err) => console.error(`  ${err.message}`));
}

function pictureOfScreen(name) {
  const file = join(PICTURES, `${name}.png`);
  try {
    powershell(
      'Add-Type -AssemblyName System.Windows.Forms, System.Drawing; ' +
        '$area = [System.Windows.Forms.SystemInformation]::VirtualScreen; ' +
        '$image = New-Object System.Drawing.Bitmap $area.Width, $area.Height; ' +
        '[System.Drawing.Graphics]::FromImage($image).CopyFromScreen(0, 0, 0, 0, $image.Size); ' +
        `$image.Save('${file}')`,
    );
  } catch {
    console.error('  no picture of the screen');
  }
}

/** Opens the old version, and expects its window, the outcome, and the same version as before. */
const staysAsItWas = (what, outcome, whileUpdating = async () => {}) =>
  check(what, async () => {
    openOldTill();
    await whileUpdating();
    await tillWindow(60);
    assert.equal(readState().last?.outcome, outcome);
    await closeApp(HOME);
    assert.ok(installedVersion(APP).startsWith(OLD_VERSION), 'the till must keep its version');
  });

const forgetDownload = () =>
  rmSync(`${HOME}\\AppData\\Local\\zirr-pos-updater\\pending`, { recursive: true, force: true });

// ---- The checks ----------------------------------------------------------------------------------------------

mkdirSync(SHARED, { recursive: true });
mkdirSync(PICTURES, { recursive: true });

await check(
  'The proof names this repository, this workflow and this branch, and no other',
  async () => {
    const trust = { ...require('../electron/updateTrust.json'), ref };
    const ask = (changes) =>
      checkInstaller({
        file: installer,
        version,
        proof: JSON.parse(readFileSync(proof, 'utf8')),
        trust: { ...trust, ...changes },
        cachePath: join(SHARED, 'sigstore'),
      });
    await ask({});
    // Anybody can have a repository with a workflow of this name, and a real proof for what it builds.
    await assert.rejects(ask({ repositoryId: '1' }), /57264\.1\.15/);
    await assert.rejects(ask({ ref: 'refs/heads/other' }), /identity/);
    await assert.rejects(ask({ workflow: '.github/workflows/other.yml' }), /identity/);
  },
);

await check('The new version replaces 1.1.1 in Program Files, and keeps its data', async () => {
  const before = 'C:\\Program Files\\Zirr POS';
  const after = join(process.env.LOCALAPPDATA, 'Programs', 'zirr-pos');
  const open = (folder) =>
    powershell(
      `Start-Process '${folder}\\Zirr POS.exe' -ArgumentList '--remote-debugging-port=${DEBUG_PORT}'`,
    );
  execFileSync(previousInstaller, ['/S', '/allusers']);
  await until('1.1.1 is installed', 120, () => existsSync(join(before, 'Zirr POS.exe')));
  open(before);
  await run(await tillWindow(), MARK);
  await closeApp(before);
  execFileSync(installer, ['/S']);
  assert.ok(installedVersion(join(after, 'Zirr POS.exe')).startsWith(version));
  assert.ok(!existsSync(join(before, 'Zirr POS.exe')), 'the old copy is still there');
  open(after);
  assert.equal(await run(await tillWindow(), READ_MARK), '12.500', 'the sale is gone');
  await closeApp(after);
});

addWindowsUser();
await check('A Windows user who is not an administrator can install it', async () => {
  const old = join(SHARED, 'old.exe');
  copyFileSync(buildOldVersion(), old);
  asTill(old, '/S', { waitForIt: true });
  await until('the old version is installed', 120, () => existsSync(APP));
  assert.ok(installedVersion(APP).startsWith(OLD_VERSION));
});

await staysAsItWas('No internet', 'not-checked');

await check('The till is used, and has data from here on', async () => {
  openOldTill();
  await run(await tillWindow(), MARK);
});

await new Promise((done) => feed.listen(FEED_PORT, '127.0.0.1', done));

shelf = wholeShelf();
writeState({ openWork: true, seenAt: Date.now(), last: { outcome: 'before' } });
await staysAsItWas('The middle of the day', 'before');
writeState({ openWork: false, lastSaleAt: null });
forgetDownload();

shelf = {
  ...wholeShelf(),
  [INSTALLER]: (_request, response) => {
    response.writeHead(200, { 'content-length': statSync(installer).size });
    response.write(Buffer.alloc(1024 * 1024));
    setTimeout(() => response.destroy(), 500);
  },
};
await staysAsItWas('A download that breaks off', 'not-downloaded');

const changed = join(SHARED, INSTALLER);
copyFileSync(installer, changed);
appendFileSync(changed, 'something else');
shelf = {
  ...wholeShelf(),
  'latest.yml': { text: latest(changed) },
  [INSTALLER]: { file: changed },
};
await staysAsItWas('An installer that somebody changed', 'not-proved');

shelf = wholeShelf();
delete shelf[PROOF];
await staysAsItWas('An installer without proof', 'not-proved');
forgetDownload();

shelf = {
  ...wholeShelf(),
  [INSTALLER]: (_request, response) => {
    const size = statSync(installer).size;
    response.writeHead(200, { 'content-length': size });
    // A little at a time, up to half, and then nothing more.
    const piece = Buffer.alloc(Math.round(size / 50));
    let pieces = 0;
    const timer = setInterval(() => {
      if (pieces++ < 25) response.write(piece);
      else clearInterval(timer);
    }, 200);
    response.on('close', () => clearInterval(timer));
  },
};
await staysAsItWas('A slow download, and somebody who cannot wait', 'downloading', async () => {
  const small = await until('the update window', 30, () => page('updating.html'));
  await until('the download has begun', 30, () =>
    run(small, "document.getElementById('bar').value > 10"),
  );
  await picture(small, 'The update window');
  const tooTall = await run(
    small,
    `Object.keys(text).filter((step) => {
      if (step === 'open') return false;
      show({ step, percent: 50 });
      return document.body.scrollHeight > innerHeight || document.body.scrollWidth > innerWidth;
    }).join()`,
  );
  assert.equal(tooTall, '', 'the words have to fit in the window');
  await run(small, "document.getElementById('open').click()");
});
forgetDownload();

shelf = wholeShelf();
await check('The till updates itself at opening, and keeps its data', async () => {
  openOldTill();
  await until(`version ${version} is installed`, 180, () =>
    installedVersion(APP).startsWith(version),
  );
  await until('the new version has opened by itself', 90, () => isRunning(HOME));
  await wait(5000);
  await closeApp(HOME);
  const [copy] = readdirSync(join(DATA, 'before-update'));
  assert.equal(copy, version, 'the data was not copied first');
  openOldTill();
  assert.equal(await run(await tillWindow(), READ_MARK), '12.500', 'the sale is gone');
});

feed.closeAllConnections();
feed.close();
if (failures.length > 0) {
  console.error(`\n${failures.length} failed: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('\nEvery check passed.');
