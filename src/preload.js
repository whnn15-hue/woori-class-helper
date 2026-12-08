// 화면(HTML)과 메인 프로세스 사이를 안전하게 이어 주는 다리
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('helper', {
  isApp: true,
  // 타이머
  openMiniTimer: state => ipcRenderer.invoke('timer:mini', state),
  closeMiniTimer: state => ipcRenderer.send('timer:mini-close', state),
  onTimerState: cb => ipcRenderer.on('timer:state', (_e, s) => cb(s)),
  onTimerSync: cb => ipcRenderer.on('timer:sync', (_e, s) => cb(s)),
  onMiniClosed: cb => ipcRenderer.on('timer:mini-closed', () => cb()),
  // 판서·확대
  openOverlay: mode => ipcRenderer.send('overlay:open', mode),
  closeOverlay: () => ipcRenderer.send('overlay:close'),
  onOverlayInit: cb => ipcRenderer.on('overlay:init', (_e, d) => cb(d)),
  onOverlayMode: cb => ipcRenderer.on('overlay:mode', (_e, m) => cb(m)),
  saveDrawing: dataUrl => ipcRenderer.invoke('overlay:save', dataUrl),
  captureScreen: () => ipcRenderer.invoke('overlay:capture'),
  onOverlayHidden: cb => ipcRenderer.on('overlay:hidden', () => cb()),
  // 백업
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  openDownload: () => ipcRenderer.invoke('app:openDownload'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  neis: (url) => ipcRenderer.invoke('neis:get', url),
  saveTextFile: (name, text, label, ext) => ipcRenderer.invoke('file:saveText', name, text, label, ext),
  saveBackup: json => ipcRenderer.invoke('backup:save', json),
  loadBackup: () => ipcRenderer.invoke('backup:load'),
  shortcutStatus: () => ipcRenderer.invoke('app:shortcuts'),
  setShortcuts: keys => ipcRenderer.invoke('shortcuts:set', keys),
  enableShortcuts: on => ipcRenderer.invoke('shortcuts:enable', on),
  pauseShortcuts: pause => ipcRenderer.invoke('shortcuts:pause', pause),
  onShortcutsChanged: cb => ipcRenderer.on('shortcuts:changed', (_e, s) => cb(s)),
  // 자료 파일과 자동 백업
  loadDataSync: () => ipcRenderer.sendSync('data:loadSync'),
  saveData: text => ipcRenderer.invoke('data:save', text),
  saveDataSync: text => ipcRenderer.sendSync('data:saveSync', text),
  dataInfo: () => ipcRenderer.invoke('data:info'),
  chooseDataDir: () => ipcRenderer.invoke('data:chooseDir'),
  setDataDir: (dir, useExisting, text) => ipcRenderer.invoke('data:setDir', dir, useExisting, text),
  readBackup: name => ipcRenderer.invoke('data:readBackup', name),
  openDataDir: kind => ipcRenderer.invoke('data:openDir', kind)
});
