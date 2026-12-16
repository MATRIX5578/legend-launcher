'use strict';

const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const {
  app, BrowserWindow, globalShortcut, ipcMain, Menu, Tray, nativeImage, screen, shell, nativeTheme,
} = require('electron');
const { Settings, expandPath } = require('./settings');
const { History } = require('./history');
const { Indexer } = require('./indexer');
const { search, normalize } = require('./search');

const APP_NAME = 'Legend Launcher';
const WIDTH = 720;
const FALLBACK_HOTKEY = 'Ctrl+Alt+Space';

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId('com.legend.launcher');
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let win = null;
let tray = null;
let settings;
let history;
let indexer;
let activeHotkey = '';
let reindexTimer = null;
let lastResults = new Map();
const iconCache = new Map();

const asset = (name) => path.join(__dirname, '..', '..', 'assets', name);

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH,
    height: 120,
    show: false,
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
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'pop-up-menu');
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.on('blur', () => hide());
  // Never navigate away from the launcher page or open new windows.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function show() {
  if (!win) return;
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  const [, h] = win.getSize();
  win.setBounds({ x: Math.round(x + (width - WIDTH) / 2), y: Math.round(y + height * 0.2), width: WIDTH, height: h });
  win.show();
  win.focus();
  win.webContents.send('shown', { recent: recentItems() });
}

function hide() {
  if (win && win.isVisible()) {
    win.hide();
    win.webContents.send('hidden');
  }
}

function toggle() {
  if (win.isVisible() && win.isFocused()) hide();
  else show();
}

function registerHotkey(wanted) {
  if (activeHotkey) globalShortcut.unregister(activeHotkey);
  activeHotkey = '';
  for (const key of [wanted, FALLBACK_HOTKEY]) {
    try {
      if (key && globalShortcut.register(key, toggle)) {
        activeHotkey = key;
        break;
      }
    } catch { /* invalid accelerator in settings: try the fallback */ }
  }
  if (activeHotkey !== wanted) {
    notify(activeHotkey
      ? `الاختصار ${wanted} مشغول أو غير صالح، استخدم ${activeHotkey} بداله.`
      : `ما قدرت أسجّل الاختصار ${wanted}. غيّره من الإعدادات.`);
  }
  updateTray();
}

function notify(text) {
  if (tray && process.platform === 'win32') {
    tray.displayBalloon({ title: APP_NAME, content: text, icon: nativeImage.createFromPath(asset('icon.png')), noSound: true });
  }
}

// ---- Search & results ---------------------------------------------------

function view(item, highlight = []) {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    subtitle: item.subtitle,
    highlight,
  };
}

function recentItems() {
  const items = history.recent(settings.value.maxResults)
    // Prefer the live index entry; fall back to the remembered snapshot.
    .map((snap) => indexer.byId.get(snap.id) || snap)
    .filter((it) => it.launch === 'appsFolder' || fs.existsSync(it.target));
  lastResults = new Map(items.map((it) => [it.id, it]));
  return items.map((it) => view(it));
}

ipcMain.handle('search', (_e, query) => {
  const q = String(query || '').slice(0, 200);
  if (!q.trim()) return { results: recentItems(), recent: true };
  const results = search(indexer.items, q, { limit: settings.value.maxResults, history });
  lastResults = new Map(results.map((r) => [r.item.id, r.item]));
  return { results: results.map((r) => view(r.item, r.highlight)), recent: false };
});

ipcMain.handle('icon', async (_e, id) => {
  const item = lastResults.get(id) || indexer.byId.get(id);
  if (!item) return null;
  // Projects wear Legend Code's own icon; without it they keep the code glyph.
  const src = item.type === 'project' ? indexer.legendCodeExe : item.icon;
  if (!src) return null;
  if (iconCache.has(src)) return iconCache.get(src);
  let url = null;
  try {
    const img = await app.getFileIcon(src, { size: 'large' });
    if (!img.isEmpty()) url = img.toDataURL();
  } catch { /* use the generic icon */ }
  if (iconCache.size > 2000) iconCache.clear();
  iconCache.set(src, url);
  return url;
});

ipcMain.handle('open', async (_e, id, mode, query) => {
  const item = lastResults.get(id) || indexer.byId.get(id);
  if (!item) return { ok: false, error: 'العنصر ما عاد موجود.' };
  try {
    if (mode === 'reveal' && item.launch !== 'appsFolder') {
      shell.showItemInFolder(item.launch === 'path' && item.type === 'app' ? item.subtitle : item.target);
    } else {
      await launch(item);
    }
    history.record(item, normalize(String(query || '')).trim().replace(/\s+/g, ' '));
    hide();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.on('resize', (_e, height) => {
  if (!win) return;
  const h = Math.max(80, Math.min(900, Math.round(height)));
  const b = win.getBounds();
  if (b.height !== h) win.setBounds({ x: b.x, y: b.y, width: WIDTH, height: h });
});

ipcMain.on('hide', () => hide());
ipcMain.handle('status', () => ({ ...indexer.status(), hotkey: activeHotkey }));

function detached(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function launch(item) {
  if (item.launch === 'appsFolder') {
    return detached('explorer.exe', [`shell:AppsFolder\\${item.target}`]);
  }
  if (item.launch === 'legendProject') {
    const exe = indexer.legendCodeExe || expandPath(settings.value.legendCode.executable);
    if (exe && fs.existsSync(exe)) return detached(exe, [item.target]);
    notify('ما لقيت Legend Code، فتحت المجلد بدله. حدد مسار البرنامج في الإعدادات (legendCode.executable).');
  }
  const err = await shell.openPath(item.target);
  if (err) throw new Error(err);
}

// ---- Tray ---------------------------------------------------------------

function updateTray() {
  if (!tray) return;
  const st = indexer.status();
  const counts = `${st.apps} برنامج · ${st.projects} مشروع · ${st.files + st.folders} ملف ومجلد`;
  tray.setToolTip(`${APP_NAME}\n${activeHotkey || 'بدون اختصار'}\n${st.indexing ? 'جاري الفهرسة…' : counts}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `افتح البحث  (${activeHotkey || '—'})`, click: show },
    { type: 'separator' },
    { label: st.indexing ? 'جاري الفهرسة…' : counts, enabled: false },
    { label: 'إعادة الفهرسة الحين', enabled: !st.indexing, click: () => indexer.refresh(settings.value) },
    { label: 'الإعدادات…', click: () => shell.openPath(settings.file) },
    {
      label: 'يشتغل مع بداية ويندوز',
      type: 'checkbox',
      checked: !!settings.value.launchOnStartup,
      click: (mi) => { settings.set('launchOnStartup', mi.checked); applyLoginItem(); },
    },
    { type: 'separator' },
    { label: 'خروج', click: () => app.quit() },
  ]));
}

function applyLoginItem() {
  if (!app.isPackaged) return; // don't register the dev electron.exe
  // The portable build runs from a temp copy; register the real .exe instead.
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  app.setLoginItemSettings({ openAtLogin: !!settings.value.launchOnStartup, path: exe, args: ['--hidden'] });
}

function scheduleReindex() {
  clearInterval(reindexTimer);
  const mins = Math.max(5, Number(settings.value.reindexMinutes) || 30);
  reindexTimer = setInterval(() => indexer.refresh(settings.value), mins * 60000);
}

// ---- Lifecycle ----------------------------------------------------------

app.on('second-instance', () => show());

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const data = app.getPath('userData');
  const firstRun = !fs.existsSync(path.join(data, 'settings.json'));
  settings = new Settings(path.join(data, 'settings.json'));
  settings.load();
  history = new History(path.join(data, 'history.json'));
  history.load();
  indexer = new Indexer({
    cacheFile: path.join(data, 'index-cache.json'),
    readShortcut: process.platform === 'win32'
      ? (p) => { try { return shell.readShortcutLink(p); } catch { return null; } }
      : null,
  });
  indexer.on('changed', updateTray);
  indexer.loadCache();

  createWindow();
  const trayImg = process.platform === 'win32'
    ? nativeImage.createFromPath(asset('icon.ico'))
    : nativeImage.createFromPath(asset('tray.png')).resize({ width: 16, height: 16 });
  tray = new Tray(trayImg);
  tray.on('click', show);
  registerHotkey(settings.value.hotkey);
  applyLoginItem();
  if (settings.error) notify(`في خطأ بملف الإعدادات: ${settings.error}`);

  indexer.refresh(settings.value);
  scheduleReindex();

  settings.watch((value) => {
    if (settings.error) return notify(`في خطأ بملف الإعدادات: ${settings.error}`);
    if (value.hotkey !== activeHotkey) registerHotkey(value.hotkey);
    applyLoginItem();
    scheduleReindex();
    indexer.refresh(value);
  });

  nativeTheme.on('updated', () => win && win.webContents.send('theme'));

  if (!process.argv.includes('--hidden')) {
    if (firstRun) notify(`ليجيند لانشر شغّال. اضغط ${activeHotkey} وابدأ تكتب.`);
    win.webContents.once('did-finish-load', () => { if (firstRun) show(); });
  }
});

app.on('window-all-closed', (e) => e.preventDefault()); // lives in the tray
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (history) history.saveNow();
});
