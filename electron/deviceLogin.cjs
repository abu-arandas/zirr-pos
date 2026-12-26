// The cloud login of this till, kept on this computer.
//
// The renderer never writes it to IndexedDB, where anything with access to the
// browser profile could read it. It used to be kept nowhere at all, so every
// restart left the till signed out and its sales waiting. Here it is encrypted
// with a key that Windows holds for the signed-in Windows user (Electron's
// safeStorage, which is DPAPI there), so the file is useless on another
// computer or to another user of this one.
//
// Where there is no such key, nothing is written: a login in plain text on disk
// would be worse than asking for it again.
//
// Electron's parts are passed in, so this runs off-device like updatePolicy.cjs.
const fs = require('fs');

const MAX_FIELD_LENGTH = 1_024;

const isField = (value) =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_FIELD_LENGTH;

/** Only a complete login is worth keeping. `url` says which project it belongs to. */
function isDeviceLogin(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    isField(value.url) &&
    isField(value.email) &&
    isField(value.password),
  );
}

/** Resolves true only when the login is on disk, encrypted. */
function saveDeviceLogin({ file, safeStorage }, login) {
  if (!isDeviceLogin(login) || !safeStorage.isEncryptionAvailable()) return false;
  const { url, email, password } = login;
  const temporary = `${file}.tmp`;
  try {
    fs.writeFileSync(
      temporary,
      safeStorage.encryptString(JSON.stringify({ url, email, password })),
      { mode: 0o600 },
    );
    // Swapped in whole, so a power cut leaves the old login or the new one.
    fs.renameSync(temporary, file);
    return true;
  } catch (err) {
    console.error('Could not keep the device login:', err.message);
    return false;
  }
}

/** The kept login, or null when there is none or this user cannot read it. */
function loadDeviceLogin({ file, safeStorage }) {
  try {
    if (!fs.existsSync(file) || !safeStorage.isEncryptionAvailable()) return null;
    const login = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
    return isDeviceLogin(login) ? login : null;
  } catch (err) {
    console.error('Could not read the device login:', err.message);
    return null;
  }
}

function forgetDeviceLogin({ file }) {
  fs.rmSync(file, { force: true });
}

module.exports = { saveDeviceLogin, loadDeviceLogin, forgetDeviceLogin };
