// 우리반 도우미 - Electron 메인 프로세스
const { app, BrowserWindow, globalShortcut, ipcMain, desktopCapturer, screen, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let miniTimerWindow = null;
let overlayWindow = null;
let overlayBusy = false;

// 같은 프로그램이 두 번 켜지지 않게 막기
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: '우리반 도우미',
    backgroundColor: '#f6f3ec',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (miniTimerWindow) miniTimerWindow.close();
    // 숨겨 둔 판서 창까지 닫아야 프로그램이 끝난다
    quitting = true;
    if (overlayWindow) overlayWindow.close();
  });
}

// ---------- 작은 타이머 창 ----------
ipcMain.handle('timer:mini', (_e, state) => {
  if (miniTimerWindow) {
    miniTimerWindow.webContents.send('timer:state', state);
    miniTimerWindow.show();
    return true;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const w = 260, h = 130;
  miniTimerWindow = new BrowserWindow({
    width: w,
    height: h,
    x: area.x + area.width - w - 24,
    y: area.y + 24,
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    title: '타이머',
    backgroundColor: '#1f2a24',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  miniTimerWindow.setAlwaysOnTop(true, 'screen-saver');
  miniTimerWindow.loadFile(path.join(__dirname, 'timer-mini.html'));
  miniTimerWindow.webContents.once('did-finish-load', () => {
    miniTimerWindow.webContents.send('timer:state', state);
  });
  miniTimerWindow.on('closed', () => {
    miniTimerWindow = null;
    if (mainWindow) mainWindow.webContents.send('timer:mini-closed');
  });
  if (mainWindow) mainWindow.minimize();
  return true;
});

ipcMain.on('timer:mini-close', (_e, state) => {
  if (mainWindow && state) mainWindow.webContents.send('timer:sync', state);
  if (miniTimerWindow) miniTimerWindow.close();
  if (mainWindow) { mainWindow.restore(); mainWindow.focus(); }
});

// ---------- 판서·확대 오버레이 ----------
// 창은 미리 만들어 숨겨 두고, 단축키를 누르면 보여 주기만 한다.
let quitting = false;

async function captureDisplay(display) {
  const scale = display.scaleFactor || 1;
  const size = {
    width: Math.round(display.size.width * scale),
    height: Math.round(display.size.height * scale)
  };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  if (!sources.length) return null;
  const match = sources.find(s => String(s.display_id) === String(display.id)) || sources[0];
  if (match.thumbnail.isEmpty()) return null;
  return match.thumbnail.toDataURL();
}

function createOverlayWindow() {
  overlayWindow = new BrowserWindow({
    width: 800,
    height: 600,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWindow.on('close', e => {
    if (!quitting) { e.preventDefault(); hideOverlay(); }
  });
  overlayWindow.on('closed', () => { overlayWindow = null; });
}

function hideOverlay() {
  if (!overlayWindow) return;
  overlayWindow.hide();
  overlayWindow.webContents.send('overlay:hidden');
}

// 오버레이를 잠깐 안 보이게 하고 아래 화면을 찍기
async function captureUnderOverlay() {
  if (!overlayWindow) return null;
  const display = screen.getDisplayMatching(overlayWindow.getBounds());
  const wasVisible = overlayWindow.isVisible();
  if (wasVisible) {
    overlayWindow.setOpacity(0);
    await new Promise(r => setTimeout(r, 90));
  }
  let image = null;
  try { image = await captureDisplay(display); } catch (err) { image = null; }
  if (wasVisible) overlayWindow.setOpacity(1);
  return image;
}

async function openOverlay(mode, fromApp) {
  if (overlayBusy) return;
  if (!overlayWindow) createOverlayWindow();
  // 이미 떠 있으면 모드만 바꾸기
  if (overlayWindow.isVisible()) {
    overlayWindow.webContents.send('overlay:mode', mode);
    overlayWindow.focus();
    return;
  }
  overlayBusy = true;
  try {
    // 프로그램 안 버튼으로 연 경우에만 우리반 도우미 창을 내린다
    if (fromApp && mainWindow && !mainWindow.isMinimized()) {
      mainWindow.minimize();
      await new Promise(r => setTimeout(r, 300));
    }
    const point = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(point);
    let image = null;
    if (mode === 'zoom') {
      try { image = await captureDisplay(display); } catch (err) { image = null; }
    }
    overlayWindow.setBounds(display.bounds);
    overlayWindow.webContents.send('overlay:init', {
      mode,
      image,
      cursor: { x: point.x - display.bounds.x, y: point.y - display.bounds.y }
    });
    overlayWindow.setOpacity(1);
    overlayWindow.show();
    overlayWindow.focus();
  } finally {
    overlayBusy = false;
  }
}

ipcMain.on('overlay:open', (_e, mode) => openOverlay(mode, true));
ipcMain.on('overlay:close', () => hideOverlay());
ipcMain.handle('overlay:capture', () => captureUnderOverlay());

ipcMain.handle('overlay:save', async (_e, dataUrl) => {
  const stamp = new Date();
  const pad = n => String(n).padStart(2, '0');
  const name = `판서_${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}_${pad(stamp.getHours())}${pad(stamp.getMinutes())}.png`;
  const parent = overlayWindow || mainWindow;
  if (overlayWindow) overlayWindow.setAlwaysOnTop(false);
  const result = await dialog.showSaveDialog(parent, {
    title: '판서 그림 저장',
    defaultPath: path.join(app.getPath('pictures'), name),
    filters: [{ name: 'PNG 그림', extensions: ['png'] }]
  });
  if (overlayWindow) overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  if (result.canceled || !result.filePath) return { ok: false };
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
  return { ok: true, path: result.filePath };
});

// ---------- 명단 백업 파일 ----------
ipcMain.handle('backup:save', async (_e, json) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '우리반 자료 백업',
    defaultPath: path.join(app.getPath('documents'), `우리반도우미_백업_${stamp}.json`),
    filters: [{ name: '백업 파일', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false };
  fs.writeFileSync(result.filePath, json, 'utf8');
  return { ok: true, path: result.filePath };
});

ipcMain.handle('backup:load', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '백업 파일 불러오기',
    filters: [{ name: '백업 파일', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths.length) return { ok: false };
  return { ok: true, text: fs.readFileSync(result.filePaths[0], 'utf8') };
});

ipcMain.handle('app:shortcuts', () => shortcutStatus);

// ---------- 시작 ----------
let shortcutStatus = { zoom: false, draw: false };

function registerShortcuts() {
  shortcutStatus.zoom = globalShortcut.register('CommandOrControl+1', () => openOverlay('zoom', false));
  shortcutStatus.draw = globalShortcut.register('CommandOrControl+2', () => openOverlay('draw', false));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createMainWindow();
  createOverlayWindow();
  registerShortcuts();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
