const { contextBridge, ipcRenderer } = require('electron');

// All that the small update window may do: hear which step the update is at, and ask for the till.
contextBridge.exposeInMainWorld('updating', {
  onStep: (callback) => ipcRenderer.on('updating', (_event, step) => callback(step)),
  openTill: () => ipcRenderer.send('updating-open-till'),
});
