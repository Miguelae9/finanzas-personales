const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('finanzasNative', {
  platform: 'windows',
  status: () => ipcRenderer.invoke('fs:status'),
  pick: () => ipcRenderer.invoke('fs:pick'),
  forget: () => ipcRenderer.invoke('fs:forget'),
  list: (p) => ipcRenderer.invoke('fs:list', p),
  read: (p) => ipcRenderer.invoke('fs:read', p),
  write: (p, t) => ipcRenderer.invoke('fs:write', p, t),
  remove: (p) => ipcRenderer.invoke('fs:remove', p),
  saveAs: (name, data) => ipcRenderer.invoke('file:saveAs', name, data),
  openFile: () => ipcRenderer.invoke('file:open'),
  info: () => ipcRenderer.invoke('app:info'),
});
