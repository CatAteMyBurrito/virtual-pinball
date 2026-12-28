const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cabinet', {
  info: () => ipcRenderer.invoke('info'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  savePlayers: (players) => ipcRenderer.invoke('players:save', players),
  addScores: (table, results) => ipcRenderer.invoke('scores:add', table, results),
  saveReport: (text) => ipcRenderer.invoke('report:save', text),
  loadTuning: () => ipcRenderer.invoke('tuning:load'),
  saveTuning: (text) => ipcRenderer.invoke('tuning:save', text),
  onTuning: (fn) => ipcRenderer.on('tuning', (_e, text) => fn(text)),
  quit: () => ipcRenderer.send('quit'),
  send: (msg) => ipcRenderer.send('bus', msg),
  onMessage: (fn) => ipcRenderer.on('bus', (_e, msg) => fn(msg)),
  onInfo: (fn) => ipcRenderer.on('info', (_e, info) => fn(info)),
});
