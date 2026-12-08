// 우리반 도우미 - Electron 메인 프로세스
const { app, BrowserWindow, globalShortcut, ipcMain, desktopCapturer, screen, dialog, Menu, Tray, nativeImage, shell } = require('electron');
const os = require('os');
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

// ---------- 글자 파일 저장 (엑셀 CSV 등) ----------
// 새 버전 확인: 저장소의 package.json 버전과 비교
const REPO_URL = 'https://github.com/whnn15-hue/woori-class-helper';
ipcMain.handle('app:checkUpdate', async () => {
  const current = app.getVersion();
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch('https://raw.githubusercontent.com/whnn15-hue/woori-class-helper/main/package.json', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    if (!r.ok) return { ok: false, current };
    const latest = (await r.json()).version;
    return { ok: true, current, latest };
  } catch (e) { return { ok: false, current }; }
});
ipcMain.handle('app:openDownload', () => shell.openExternal(REPO_URL + '/releases'));
ipcMain.handle('app:version', () => app.getVersion());

// 급식: 나이스 교육정보 개방 포털만 허용
ipcMain.handle('neis:get', async (_e, url) => {
  try {
    if (typeof url !== 'string' || !url.startsWith('https://open.neis.go.kr/hub/')) return { ok: false };
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    return { ok: r.ok, text: await r.text() };
  } catch (e) { return { ok: false }; }
});

ipcMain.handle('file:saveText', async (_e, name, text, label, ext) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '파일 저장',
    defaultPath: path.join(app.getPath('documents'), String(name).replace(/[\\/:*?"<>|]/g, '_')),
    filters: [{ name: label || '파일', extensions: [ext || 'txt'] }]
  });
  if (result.canceled || !result.filePath) return { ok: false };
  fs.writeFileSync(result.filePath, text, 'utf8');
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

// ---------- 설정 파일 ----------
// 학교 복원 프로그램은 재시작하면 C 드라이브를 되돌린다.
// 자료 폴더를 따로 고른 경우에는 프로그램 파일 옆에도 설정을 적어 두어 다시 찾을 수 있게 한다.
const DEFAULT_SHORTCUTS = { zoom: 'CommandOrControl+1', draw: 'CommandOrControl+2' };
const SETTINGS_NAME = '우리반도우미-설정.json';
const settingsPaths = () => {
  const list = [path.join(app.getPath('userData'), 'settings.json')];
  if (process.env.PORTABLE_EXECUTABLE_DIR) list.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, SETTINGS_NAME));
  return list;
};
let settings = { shortcuts: { ...DEFAULT_SHORTCUTS }, shortcutsOn: true, dataDir: null, savedAt: 0 };

function loadSettings() {
  let best = null;
  for (const p of settingsPaths()) {
    try {
      const s = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (!best || (s.savedAt || 0) > (best.savedAt || 0)) best = s;
    } catch (e) { /* 없음 */ }
  }
  if (best) settings = { ...settings, ...best, shortcuts: { ...DEFAULT_SHORTCUTS, ...(best.shortcuts || {}) } };
}
function saveSettings() {
  settings.savedAt = Date.now();
  const text = JSON.stringify(settings, null, 2);
  const [main, beside] = settingsPaths();
  try { fs.mkdirSync(path.dirname(main), { recursive: true }); fs.writeFileSync(main, text, 'utf8'); } catch (e) { /* 무시 */ }
  if (beside) {
    try {
      if (settings.dataDir) fs.writeFileSync(beside, text, 'utf8');
      else if (fs.existsSync(beside)) fs.unlinkSync(beside);
    } catch (e) { /* 쓰기 금지 폴더면 넘어감 */ }
  }
}

// ---------- 단축키 ----------
let shortcutStatus = { zoom: false, draw: false, on: true, keys: { ...DEFAULT_SHORTCUTS } };

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const keys = settings.shortcuts;
  shortcutStatus = { zoom: false, draw: false, on: settings.shortcutsOn, keys: { ...keys } };
  if (settings.shortcutsOn) {
    try { shortcutStatus.zoom = !!keys.zoom && globalShortcut.register(keys.zoom, () => openOverlay('zoom', false)); } catch (e) { shortcutStatus.zoom = false; }
    try { shortcutStatus.draw = !!keys.draw && globalShortcut.register(keys.draw, () => openOverlay('draw', false)); } catch (e) { shortcutStatus.draw = false; }
  }
  if (mainWindow) mainWindow.webContents.send('shortcuts:changed', shortcutStatus);
  updateTray();
  return shortcutStatus;
}

ipcMain.handle('app:shortcuts', () => shortcutStatus);
ipcMain.handle('shortcuts:set', (_e, keys) => {
  if (keys === 'default') settings.shortcuts = { ...DEFAULT_SHORTCUTS };
  else settings.shortcuts = { ...settings.shortcuts, ...keys };
  saveSettings();
  return registerShortcuts();
});
// 설정 창에서 새 키를 받는 동안만 잠깐 풀기 (설정은 그대로)
ipcMain.handle('shortcuts:pause', (_e, pause) => {
  if (pause) { globalShortcut.unregisterAll(); return true; }
  registerShortcuts();
  return true;
});
ipcMain.handle('shortcuts:enable', (_e, on) => {
  settings.shortcutsOn = !!on;
  saveSettings();
  return registerShortcuts();
});

// ---------- 알림 영역(작업 표시줄 오른쪽) 아이콘 ----------
let tray = null;
const prettyKey = k => (k || '').replace('CommandOrControl', 'Ctrl').replace(/\+/g, '+');
function showMain() {
  if (!mainWindow) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function updateTray() {
  if (!tray) return;
  const k = settings.shortcuts;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '우리반 도우미 열기', click: showMain },
    { type: 'separator' },
    { label: `화면 확대 (${prettyKey(k.zoom)})`, click: () => openOverlay('zoom', false) },
    { label: `화면 판서 (${prettyKey(k.draw)})`, click: () => openOverlay('draw', false) },
    { type: 'separator' },
    {
      label: '판서·확대 단축키 잠시 끄기', type: 'checkbox', checked: !settings.shortcutsOn,
      click: item => { settings.shortcutsOn = !item.checked; saveSettings(); registerShortcuts(); }
    },
    { type: 'separator' },
    { label: '끝내기', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.setToolTip(settings.shortcutsOn ? '우리반 도우미' : '우리반 도우미 (단축키 꺼짐)');
}
function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')));
    tray.on('click', showMain);
    updateTray();
  } catch (e) { tray = null; }
}

// ---------- 자료 파일과 자동 백업 ----------
const DATA_NAME = '우리반도우미-자료.json';
const BACKUP_DIR = '자동 백업';
const BACKUP_KEEP = 30;
const defaultDataDir = () => path.join(app.getPath('userData'), '자료');
function dataDir() {
  if (settings.dataDir) {
    try { fs.mkdirSync(settings.dataDir, { recursive: true }); return settings.dataDir; } catch (e) { /* 드라이브가 없으면 기본 폴더 */ }
  }
  const d = defaultDataDir();
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const dataFile = () => path.join(dataDir(), DATA_NAME);
const backupDir = () => path.join(dataDir(), BACKUP_DIR);
const today = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}
function readMeta(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const d = JSON.parse(text);
    const st = d.state || d;
    return { text, savedAt: d.savedAt || null, computer: d.computer || '', students: Array.isArray(st.students) ? st.students.length : 0 };
  } catch (e) { return null; }
}
function autoBackup(overwrite) {
  try {
    const src = dataFile();
    if (!fs.existsSync(src)) return;
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `우리반도우미-${today()}.json`);
    if (!overwrite && fs.existsSync(dest)) return;
    fs.copyFileSync(src, dest);
    const files = fs.readdirSync(dir).filter(f => /^우리반도우미-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    files.slice(0, Math.max(0, files.length - BACKUP_KEEP)).forEach(f => { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* 무시 */ } });
  } catch (e) { /* 백업 실패는 조용히 */ }
}
function listBackups() {
  try {
    return fs.readdirSync(backupDir()).filter(f => /^우리반도우미-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse()
      .map(f => {
        const m = readMeta(path.join(backupDir(), f));
        return { name: f, date: f.slice(7, 17), savedAt: m && m.savedAt, students: m ? m.students : 0 };
      });
  } catch (e) { return []; }
}

ipcMain.on('data:loadSync', e => {
  let file = null;
  try { const m = readMeta(dataFile()); if (m) file = m; } catch (err) { file = null; }
  e.returnValue = { file, computer: os.hostname() };
});
function saveData(text) {
  try { writeAtomic(dataFile(), text); return { ok: true }; } catch (err) { return { ok: false, error: err.message }; }
}
ipcMain.handle('data:save', (_e, text) => saveData(text));
ipcMain.on('data:saveSync', (e, text) => { e.returnValue = saveData(text); });
ipcMain.handle('data:info', () => ({
  dir: dataDir(), isDefault: !settings.dataDir, file: fs.existsSync(dataFile()),
  backups: listBackups(), computer: os.hostname(),
  portable: !!process.env.PORTABLE_EXECUTABLE_DIR
}));
ipcMain.handle('data:chooseDir', async () => {
  const r = await dialog.showOpenDialog(mainWindow, { title: '자료를 저장할 폴더 고르기', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths.length) return { ok: false };
  const dir = r.filePaths[0];
  try { const t = path.join(dir, '.woori-test'); fs.writeFileSync(t, 'x'); fs.unlinkSync(t); } catch (e) {
    return { ok: false, error: '이 폴더에는 저장할 수 없어요. 다른 폴더를 골라 주세요.' };
  }
  const m = readMeta(path.join(dir, DATA_NAME));
  return { ok: true, dir, existing: m ? { savedAt: m.savedAt, computer: m.computer, students: m.students } : null };
});
// useExisting: 그 폴더의 자료를 불러올지, 지금 자료를 그 폴더에 저장할지
ipcMain.handle('data:setDir', (_e, dir, useExisting, text) => {
  settings.dataDir = dir || null;
  saveSettings();
  if (useExisting) { const m = readMeta(dataFile()); return { ok: true, text: m ? m.text : null }; }
  const r = saveData(text);
  autoBackup(false);
  return r;
});
ipcMain.handle('data:readBackup', (_e, name) => {
  if (!/^우리반도우미-\d{4}-\d{2}-\d{2}\.json$/.test(name)) return { ok: false };
  try { return { ok: true, text: fs.readFileSync(path.join(backupDir(), name), 'utf8') }; } catch (e) { return { ok: false }; }
});
ipcMain.handle('data:openDir', (_e, kind) => {
  const dir = kind === 'backup' ? backupDir() : dataDir();
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});

// ---------- 시작 ----------
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  loadSettings();
  autoBackup(false); // 하루 처음 켤 때
  createMainWindow();
  createOverlayWindow();
  createTray();
  registerShortcuts();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  autoBackup(true); // 끌 때
  if (tray) { tray.destroy(); tray = null; }
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
