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
  saveBackup: json => ipcRenderer.invoke('backup:save', json),
  loadBackup: () => ipcRenderer.invoke('backup:load'),
  shortcutStatus: () => ipcRenderer.invoke('app:shortcuts')
});
