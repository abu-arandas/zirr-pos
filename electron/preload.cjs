const { contextBridge, ipcRenderer } = require('electron');

// Expose a minimal, explicit API to the renderer instead of enabling full
// nodeIntegration. This keeps contextIsolation on so a compromised renderer
// (e.g. via a malicious image/logo URL) cannot reach Node.js/Electron internals.
// The IpcRendererEvent is dropped rather than forwarded. Its `sender` IS the
// ipcRenderer, so handing the event across the context bridge would give the
// renderer `send`/`invoke` on ANY channel — the whole privileged IPC surface,
// reachable from the first argument of a notification callback. Electron's own
// security guidance calls this out; the renderer only ever wanted the message.
//
// The listener is wrapped, so removeListener has to be given the wrapper rather
// than the caller's function, or the unsubscribe silently does nothing and
// every remount leaks another listener.
function subscribe(channel, callback) {
  const listener = (_event, ...args) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('electronAPI', {
  // Returns the machine's LAN IPv4 address and the actual port the embedded
  // QR digital-menu server bound to (it falls back past 3001 when taken).
  getMenuInfo: () => ipcRenderer.invoke('get-menu-info'),
  // Pushes the latest public catalog/settings snapshot to the embedded menu
  // server. The renderer sends only customer-safe fields (no cost/stock).
  updateMenuData: (data) => ipcRenderer.send('update-menu-data', data),
  // Keeps the till's cloud login encrypted by Windows, so a restart does not sign it out.
  // { url, email, password }. Saving resolves false where the computer has no key to encrypt with.
  saveDeviceLogin: (login) => ipcRenderer.invoke('device-login-save', login),
  loadDeviceLogin: () => ipcRenderer.invoke('device-login-load'),
  forgetDeviceLogin: () => ipcRenderer.invoke('device-login-forget'),
  // Streams a raw ESC/POS byte array to a network thermal printer over TCP.
  // Resolves true on success. { ip, port, data:number[] }.
  printEscpos: (payload) => ipcRenderer.invoke('print-escpos', payload),
  // Silently prints a receipt HTML document to a named OS printer (no dialog).
  // { html, deviceName? }.
  printHtml: (payload) => ipcRenderer.invoke('print-html', payload),
  // Streams raw ESC/POS bytes to a named local/USB Windows printer via the
  // spooler (RAW) — silent receipt + cash-drawer pulse. { printerName, data:number[] }.
  printRaw: (payload) => ipcRenderer.invoke('print-raw', payload),
  // Lists the OS printers visible to the app window (Printer settings screen).
  listPrinters: () => ipcRenderer.invoke('list-printers'),
  // Scans the local /24 subnet for hosts with TCP 9100 open (network thermal
  // printers). Resolves an array of responding IP strings. { port?, timeoutMs? }.
  scanNetworkPrinters: (opts) => ipcRenderer.invoke('scan-network-printers', opts),
  // Listen for fatal errors from the embedded QR menu server
  onMenuServerError: (callback) => subscribe('menu-server-error', callback),
  // Auto-updater API for daily checks & installation.
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  // Applies a downloaded update now. Needed for unsigned builds, where the main
  // process refuses to install unattended (see electron/updatePolicy.cjs).
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateAvailable: (callback) => subscribe('update-available', callback),
  onUpdateDownloaded: (callback) => subscribe('update-downloaded', callback),
});
