const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('cutRealDesktop', {
  isDesktop: true,
  open: (url, bounds) => ipcRenderer.invoke('browser:open', url, bounds),
  navigate: (url) => ipcRenderer.invoke('browser:navigate', url),
  setBounds: (bounds) => ipcRenderer.send('browser:set-bounds', bounds),
  close: () => ipcRenderer.invoke('browser:close'),
  back: () => ipcRenderer.invoke('browser:back'),
  forward: () => ipcRenderer.invoke('browser:forward'),
  reload: () => ipcRenderer.invoke('browser:reload'),
  getPageContent: () => ipcRenderer.invoke('browser:get-page-content'),
  setBlocking: (enabled) => ipcRenderer.invoke('browser:set-blocking', enabled),
  setSecurityMode: (enabled) => ipcRenderer.invoke('browser:set-security-mode', enabled),
  setPrivateMode: (enabled) => ipcRenderer.invoke('browser:set-private-mode', enabled),
  clearData: () => ipcRenderer.invoke('browser:clear-data'),
  onNavigation: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('browser:navigation', listener)
    return () => ipcRenderer.removeListener('browser:navigation', listener)
  },
  onLoadError: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('browser:load-error', listener)
    return () => ipcRenderer.removeListener('browser:load-error', listener)
  },
  onBlockedNavigation: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('browser:blocked-navigation', listener)
    return () => ipcRenderer.removeListener('browser:blocked-navigation', listener)
  },
  onDownload: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('browser:download', listener)
    return () => ipcRenderer.removeListener('browser:download', listener)
  },
})
