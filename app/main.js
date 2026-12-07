/* MemoDesk 主进程
 * 职责：原生窗口 / 真实磁盘 md 读写 / 系统托盘 / 全局热键 / 置顶 / 开机自启 / 到期通知
 * 渲染层仍是一份 HTML，通过 preload 暴露的扁平 IPC 访问磁盘，不接触 Node。 */
const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu,
        Notification, dialog, shell, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');

const IS_SILENT = process.argv.indexOf('--silent') >= 0;
const ICON_PNG = path.join(__dirname, 'assets', 'icon.png');
const ICON_ICO = path.join(__dirname, 'assets', 'icon.ico');

let win = null;
let widget = null;
let tray = null;
let isQuitting = false;
let cfg = null;
let CFG_PATH = '';
let ROOT = '';
let saveTimer = null;
let widgetSaveTimer = null;
let peekActive = false;   // 「看一眼」模式：热键调出后为 true，失焦或再按热键沉下去

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function readCfg() {
  try { return JSON.parse(fs.readFileSync(CFG_PATH, 'utf8')) || {}; } catch (e) { return {}; }
}
function writeCfg() {
  try { fs.mkdirSync(path.dirname(CFG_PATH), { recursive: true });
        fs.writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2), 'utf8'); } catch (e) { console.error('config write', e); }
}
function defaultCfg() {
  return {
    dataDir: path.join(os.homedir(), 'MemoDesk'),
    bounds: null,
    widgetBounds: null,
    widgetOn: true,
    widgetOnTop: false,
    alwaysOnTop: false,
    openAtLogin: false,
    hotkey: 'Alt+N',
    quickHotkey: 'Alt+Shift+N',
    topHotkey: 'Alt+T',
    trayHintShown: false,
    lastNotify: ''
  };
}

/* ---------- 路径：所有 rel 都必须落在 ROOT 内 ---------- */
function safeRel(rel) {
  if (typeof rel !== 'string') throw new Error('非法路径');
  const norm = rel.replace(/\\/g, '/');
  if (norm.indexOf('\0') >= 0) throw new Error('非法路径');
  if (path.isAbsolute(norm) || /^[A-Za-z]:\//.test(norm)) throw new Error('不接受绝对路径');
  const parts = norm.split('/').filter(function (p) { return p !== ''; });
  if (parts.some(function (p) { return p === '.' || p === '..'; })) throw new Error('不接受上层路径');
  return parts.join('/');
}
function abs(rel) {
  const r = safeRel(rel);
  return r ? path.join(ROOT, r) : ROOT;
}
function ensureRoot() {
  fs.mkdirSync(ROOT, { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'archive'), { recursive: true });
}
function setRoot(dir) {
  ROOT = path.resolve(dir);
  cfg.dataDir = ROOT;
  ensureRoot();
  writeCfg();
  rebuildTray();
}

/* 原子写：先写临时文件再 rename，避免半截 md 被 agent 读到 */
function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.wb-tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 7);
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, file); }
  catch (e) {
    try { fs.copyFileSync(tmp, file); fs.rmSync(tmp, { force: true }); }
    catch (e2) { fs.writeFileSync(file, text, 'utf8'); }
  }
  return fs.statSync(file).mtimeMs;
}

/* ---------- 窗口 ---------- */
function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function toggleWindow() {
  if (!win) return;
  if (win.isVisible() && win.isFocused()) win.hide();
  else showWindow();
}
function quickAdd() {
  showWindow();
  if (win && win.webContents) win.webContents.send('wb:event', 'quick-add');
}
function saveBounds() {
  if (!win || win.isMinimized() || !win.isVisible()) return;
  const b = win.getBounds();
  cfg.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeCfg, 400);
}
function createWindow() {
  const b = cfg.bounds && cfg.bounds.width >= 720 ? cfg.bounds : null;
  win = new BrowserWindow({
    title: 'MemoDesk · 桌面备忘录',
    icon: fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG,
    width: b ? b.width : 1280,
    height: b ? b.height : 860,
    x: b ? b.x : undefined,
    y: b ? b.y : undefined,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: '#ECEAE4',
    show: !IS_SILENT,
    skipTaskbar: false,
    alwaysOnTop: !!cfg.alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));

  win.on('close', function (e) {
    if (!isQuitting) {
      e.preventDefault();
      /* 点 × 只最小化到任务栏，不隐藏、不退出；真正退出走托盘菜单“退出 MemoDesk” */
      win.minimize();
      if (!cfg.trayHintShown) {
        cfg.trayHintShown = true; writeCfg();
        try { tray.displayBalloon({ title: 'MemoDesk 仍在运行', content: '已最小化到任务栏。按 ' + cfg.hotkey + ' 随时唤出，托盘右键可退出。' }); } catch (err) {}
      }
    }
  });
  win.on('closed', function () { win = null; });
  win.on('resize', saveBounds);
  win.on('move', saveBounds);

  // 开发期可用 F12；正式版也保留，方便查渲染层问题
  win.webContents.on('before-input-event', function (e, input) {
    if (input.key === 'F12' && input.type === 'keyDown') win.webContents.toggleDevTools();
  });
}

/* ---------- 悬浮待办条：常驻桌面的小窗 ----------
 * 无框、置顶、可拖动、不占任务栏。数据由主窗口渲染层投影推送，
 * 写操作（完成 / 记一笔）转发给主窗口执行，写通道仍然只有一条。 */
function pushWidget() {
  if (!widget || !win || !win.webContents) return;
  try {
    win.webContents.executeJavaScript('window.__wbProject ? window.__wbProject() : null', true)
      .then(function (data) { if (data) HANDLERS['widget:push'](data); })
      .catch(function () { /* 主窗口还没就绪 */ });
  } catch (e) { /* 同上 */ }
}
function saveWidgetBounds() {
  if (!widget || !widget.isVisible()) return;
  const b = widget.getBounds();
  cfg.widgetBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  clearTimeout(widgetSaveTimer);
  widgetSaveTimer = setTimeout(writeCfg, 400);
}
/* 应用悬浮条置顶开关：置顶用普通级别，不再盖住全屏视频与演示 */
function applyWidgetTop() {
  if (!widget) return;
  try {
    if (cfg.widgetOnTop) widget.setAlwaysOnTop(true);
    else widget.setAlwaysOnTop(false);
  } catch (e) { console.error('widget top', e); }
}
function setWidgetTop(on) {
  cfg.widgetOnTop = !!on;
  writeCfg();
  applyWidgetTop();
  rebuildTray();
  if (widget && widget.webContents) widget.webContents.send('wb:event', 'widget-top', { on: cfg.widgetOnTop });
}
function createWidget() {
  const b = cfg.widgetBounds && cfg.widgetBounds.width >= 200 ? cfg.widgetBounds : null;
  widget = new BrowserWindow({
    title: 'MemoDesk · 今天',
    icon: fs.existsSync(ICON_ICO) ? ICON_ICO : ICON_PNG,
    width: b ? b.width : 300,
    height: b ? b.height : 216,
    x: b ? b.x : undefined,
    y: b ? b.y : undefined,
    minWidth: 220,
    minHeight: 140,
    maxWidth: 460,
    maxHeight: 640,
    frame: false,
    transparent: true,
    resizable: true,
    minimizable: false,
    alwaysOnTop: !!cfg.widgetOnTop,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });
  applyWidgetTop();
  widget.loadFile(path.join(__dirname, 'widget.html'));
  widget.on('move', saveWidgetBounds);
  widget.on('resize', saveWidgetBounds);
  widget.on('close', function (e) {
    if (!isQuitting) { e.preventDefault(); widget.hide(); }
  });
  /* 显示桌面（Win+D）等系统动作会把悬浮条最小化或隐藏：
   * 只要用户没有主动关掉它（widgetOn 为 true），就立刻恢复到原位 */
  widget.on('minimize', function () { keepWidgetShown(); });
  widget.on('hide', function () { keepWidgetShown(); });
  /* 「看一眼」模式：点了别的窗口（失去焦点）就自动沉下去 */
  widget.on('blur', function () { if (peekActive && !cfg.widgetOnTop) sinkWidget(); });
  widget.on('closed', function () { widget = null; });
}

/* 让悬浮条始终留在桌面上：用户点 × 或托盘取消勾选后，widgetOn 为 false，不再恢复 */
function keepWidgetShown() {
  if (isQuitting || !cfg.widgetOn) return;
  setTimeout(function () {
    if (!widget || widget.isDestroyed() || isQuitting || !cfg.widgetOn) return;
    try {
      if (widget.isMinimized()) widget.restore();
      if (!widget.isVisible()) widget.showInactive();
      if (!peekActive) applyWidgetTop();
    } catch (e) { console.error('keep widget', e); }
  }, 120);
}

function showWidget() {
  if (!widget) return;
  widget.show();
  if (!cfg.widgetOn) { cfg.widgetOn = true; writeCfg(); rebuildTray(); }
}

/* ---------- 托盘 ---------- */
function rebuildTray() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: '显示 / 隐藏  ' + cfg.hotkey, click: toggleWindow },
    { label: '快速记一笔  ' + cfg.quickHotkey, click: quickAdd },
    { label: '调出 / 收起悬浮条  ' + cfg.topHotkey, click: toggleWidgetPeek },
    { label: '显示悬浮待办条', type: 'checkbox', checked: !!cfg.widgetOn, click: function (item) {
        cfg.widgetOn = item.checked; writeCfg();
        if (!item.checked) { if (widget) widget.hide(); }  // 标志已先置 false，不会被自动恢复
        else showWidget();
      } },
    { label: '悬浮待办条常驻置顶', type: 'checkbox', checked: !!cfg.widgetOnTop, click: function (item) {
        setWidgetTop(item.checked);
      } },
    { label: '打开数据目录', click: function () { shell.openPath(ROOT); } },
    { label: '切换数据目录…', click: function () { pickDir(true); } },
    { type: 'separator' },
    { label: '窗口置顶', type: 'checkbox', checked: !!cfg.alwaysOnTop, click: function (item) {
        cfg.alwaysOnTop = item.checked; writeCfg();
        if (win) win.setAlwaysOnTop(item.checked);
      } },
    { label: '开机自启（静默驻留托盘）', type: 'checkbox', checked: !!cfg.openAtLogin, click: function (item) {
        cfg.openAtLogin = item.checked; writeCfg(); applyLogin();
      } },
    { type: 'separator' },
    { label: '数据目录：' + ROOT, enabled: false },
    { type: 'separator' },
    { label: '退出 MemoDesk', click: function () { isQuitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip('MemoDesk · 桌面备忘录\n' + ROOT);
}
function createTray() {
  let img = nativeImage.createEmpty();
  if (fs.existsSync(ICON_PNG)) img = nativeImage.createFromPath(ICON_PNG);
  tray = new Tray(img);
  tray.on('double-click', showWindow);
  rebuildTray();
}
function applyLogin() {
  try {
    app.setLoginItemSettings({
      openAtLogin: !!cfg.openAtLogin,
      args: ['--silent'],
      path: app.isPackaged ? process.execPath : undefined
    });
  } catch (e) { console.error('login item', e); }
}

/* ---------- 到期提醒：读磁盘 frontmatter，一天只提示一次 ---------- */
function checkDue() {
  if (cfg.lastNotify === today()) return;
  const dir = path.join(ROOT, 'tasks');
  if (!fs.existsSync(dir)) return;
  let n = 0;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!/\.md$/i.test(f)) continue;
      const txt = fs.readFileSync(path.join(dir, f), 'utf8');
      const head = (txt.match(/^---[\s\S]*?\r?\n---/) || [''])[0];
      const due = (head.match(/^due:\s*(\d{4}-\d{2}-\d{2})/m) || [])[1];
      const status = (head.match(/^status:\s*(\S+)/m) || [])[1] || 'todo';
      if (due && due <= today() && status === 'todo') n++;
    }
  } catch (e) { return; }
  if (n > 0) {
    cfg.lastNotify = today(); writeCfg();
    try { new Notification({ title: 'MemoDesk · 今天有 ' + n + ' 条待办到期', body: '按 ' + cfg.hotkey + ' 唤出，或双击托盘图标。' }).show(); }
    catch (e) {}
  }
}

/* ---------- IPC：扁平、白名单、单通道 ---------- */
async function pickDir(notifyRenderer) {
  const r = await dialog.showOpenDialog(win || undefined, {
    title: '选择备忘录数据目录（inbox.md / tasks / archive）',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: ROOT
  });
  if (r.canceled || !r.filePaths || !r.filePaths[0]) {
    const e = new Error('已取消'); e.name = 'AbortError'; throw e;
  }
  setRoot(r.filePaths[0]);
  if (notifyRenderer && win) win.webContents.send('wb:event', 'root-changed', { root: ROOT });
  return { ok: true, root: ROOT, name: path.basename(ROOT) };
}

const HANDLERS = {
  getRoot: function () { return { ok: true, root: ROOT, name: path.basename(ROOT) }; },
  // 渲染侧由 connectDir 自己重扫，无需广播；托盘菜单切换时才广播
  pickDir: function (broadcast) { return pickDir(!!broadcast); },
  appInfo: function () {
    return { ok: true, version: app.getVersion(), electron: process.versions.electron,
             node: process.versions.node, dataDir: ROOT, exe: process.execPath, packaged: app.isPackaged };
  },
  /* 供自动验收读取真实的 OS 级状态，不参与业务逻辑 */
  hotkeys: function () {
    return { ok: true, accelerators: [cfg.hotkey, cfg.quickHotkey, cfg.topHotkey],
             main: globalShortcut.isRegistered(cfg.hotkey),
             quick: globalShortcut.isRegistered(cfg.quickHotkey),
             top: globalShortcut.isRegistered(cfg.topHotkey) };
  },
  appState: function () {
    return { ok: true, tray: !!tray, visible: !!(win && win.isVisible()),
             alwaysOnTop: !!(win && win.isAlwaysOnTop()), loginAtStartup: !!cfg.openAtLogin,
             dataDir: ROOT, packaged: app.isPackaged, silent: IS_SILENT };
  },
  readFile: function (rel) {
    const p = abs(rel);
    try {
      if (!fs.existsSync(p)) return { ok: true, exists: false, text: '', lastModified: 0 };
      return { ok: true, exists: true, text: fs.readFileSync(p, 'utf8'), lastModified: fs.statSync(p).mtimeMs };
    } catch (e) { return { ok: false, error: e.message }; }
  },
  writeFile: function (rel, text) {
    try { return { ok: true, lastModified: atomicWrite(abs(rel), String(text)) }; }
    catch (e) { return { ok: false, error: e.message }; }
  },
  getFileHandle: function (rel, create) {
    try {
      const p = abs(rel);
      if (create && !fs.existsSync(p)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '', 'utf8'); }
      return { ok: true, exists: fs.existsSync(p) };
    } catch (e) { return { ok: false, error: e.message }; }
  },
  listDir: function (rel) {
    try {
      const p = abs(rel);
      if (!fs.existsSync(p)) return { ok: true, entries: [] };
      const entries = fs.readdirSync(p, { withFileTypes: true }).map(function (d) {
        return { name: d.name, isFile: d.isFile(), isDir: d.isDirectory() };
      });
      return { ok: true, entries: entries };
    } catch (e) { return { ok: false, error: e.message }; }
  },
  mkdir: function (rel) {
    try { fs.mkdirSync(abs(rel), { recursive: true }); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  },
  removeFile: function (rel) {
    try { fs.rmSync(abs(rel), { force: true }); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  },
  openDataDir: function () { shell.openPath(ROOT); return { ok: true }; },
  revealFile: function (rel) { try { shell.showItemInFolder(abs(rel)); } catch (e) {} return { ok: true }; },
  setConfig: function (patch) {
    if (!patch || typeof patch !== 'object') return { ok: false, error: 'bad config' };
    Object.keys(patch).forEach(function (k) { if (k !== 'dataDir') cfg[k] = patch[k]; });
    writeCfg();
    if (win && typeof patch.alwaysOnTop === 'boolean') win.setAlwaysOnTop(patch.alwaysOnTop);
    if (typeof patch.openAtLogin === 'boolean') applyLogin();
    rebuildTray();
    return { ok: true, config: cfg };
  },
  getConfig: function () { return { ok: true, config: cfg }; },
  windowAction: function (action) {
    if (action === 'show') showWindow();
    else if (action === 'hide') { if (win) win.hide(); }
    else if (action === 'toggle') toggleWindow();
    else if (action === 'quit') { isQuitting = true; app.quit(); }
    else if (action === 'alwaysOnTop') {
      cfg.alwaysOnTop = !cfg.alwaysOnTop; writeCfg();
      if (win) win.setAlwaysOnTop(cfg.alwaysOnTop);
      rebuildTray();
    }
    return { ok: true, alwaysOnTop: cfg.alwaysOnTop, visible: !!(win && win.isVisible()) };
  },
  notify: function (title, body) {
    try { new Notification({ title: String(title), body: String(body || '') }).show(); } catch (e) {}
    return { ok: true };
  },
  /* ---------- 悬浮条通道 ----------
   * widget:push —— 主窗口渲染层把「今天投影」发给 widget（只读数据）
   * widget:act —— widget 把用户操作转发回主窗口渲染层执行（仍走唯一写通道） */
  'widget:push': function (payload) {
    if (widget && widget.webContents) widget.webContents.send('wb:event', 'widget-data', payload);
    return { ok: true };
  },
  'widget:act': function (act, arg) {
    if (!win || !win.webContents) return { ok: false, error: '主窗口未就绪' };
    var code = '';
    if (act === 'done') code = 'window.__wbAct && window.__wbAct("done",' + JSON.stringify(String(arg)) + ')';
    else if (act === 'open') code = 'window.__wbAct && window.__wbAct("open",' + JSON.stringify(String(arg)) + ')';
    else if (act === 'add') code = 'window.__wbAct && window.__wbAct("add",' + JSON.stringify(String(arg)) + ')';
    else return { ok: false, error: '未知操作：' + act };
    try {
      win.webContents.executeJavaScript(code, true);
      /* 只有“打开详情”才把主窗口调出来；标记完成、速记都在后台完成，不打断当前操作 */
      if (act === 'open') showWindow();
      return { ok: true };
    }
    catch (e) { return { ok: false, error: e.message }; }
  },
  'widget:state': function (action) {
    if (!widget) return { ok: false, error: '悬浮条未创建' };
    /* 先改标志再隐藏：用户主动关闭时，keepWidgetShown 看到 widgetOn=false 就不会把它拉回来 */
    if (action === 'hide' || (action === 'toggle' && widget.isVisible())) {
      cfg.widgetOn = false; writeCfg(); rebuildTray();
      widget.hide();
    } else if (action === 'show' || action === 'toggle') { showWidget(); }
    return { ok: true, visible: !!(widget && widget.isVisible()) };
  },
  /* 悬浮条置顶开关：action 为 'get' / 'toggle' / 'on' / 'off' */
  'widget:top': function (action) {
    if (action === 'toggle') setWidgetTop(!cfg.widgetOnTop);
    else if (action === 'on') setWidgetTop(true);
    else if (action === 'off') setWidgetTop(false);
    return { ok: true, onTop: !!cfg.widgetOnTop };
  },
  'widget:move': function (dx, dy) {
    if (!widget) return { ok: false };
    try {
      var b = widget.getBounds();
      widget.setPosition(b.x + Number(dx), b.y + Number(dy));
    } catch (e) {}
    return { ok: true };
  }
};

function registerIPC() {
  ipcMain.handle('wb:invoke', async function (_e, name) {
    const args = Array.prototype.slice.call(arguments, 2);
    const fn = HANDLERS[name];
    if (!fn) return { ok: false, error: '未知调用：' + name };
    try { return await fn.apply(null, args); }
    catch (e) { return { ok: false, error: e && e.message ? e.message : String(e), aborted: e && e.name === 'AbortError' }; }
  });
}

/* 全局热键：调出悬浮条看一眼，再按一次或点别的窗口就沉下去。
 * - 沉下去 = 取消置顶 + 压到所有窗口最底层，但仍留在桌面上（Win+D 后可见）。
 * - 若用户开了「常驻置顶」（widgetOnTop），热键只负责聚焦，不会把它沉下去。 */
function sinkWidget() {
  if (!widget || widget.isDestroyed()) return;
  peekActive = false;
  try {
    widget.setAlwaysOnTop(false);
    /* 前台窗口不能直接被送到最底层：先放弃焦点，再沉底 */
    widget.blur();
    widget.moveBottom();
  } catch (e) { console.error('sink widget', e); }
}
function peekWidget() {
  if (!widget || widget.isDestroyed()) return;
  if (!cfg.widgetOn) { cfg.widgetOn = true; writeCfg(); rebuildTray(); }
  if (!widget.isVisible()) widget.show();
  peekActive = true;
  widget.setAlwaysOnTop(true);
  widget.moveTop();
  widget.focus();
}
function toggleWidgetPeek() {
  if (!widget || widget.isDestroyed()) return;
  const showing = widget.isVisible() && peekActive;
  if (showing) { if (!cfg.widgetOnTop) sinkWidget(); else { peekActive = false; } }
  else peekWidget();
}
function registerHotkeys() {
  globalShortcut.unregisterAll();
  let ok = true;
  try { ok = globalShortcut.register(cfg.hotkey, toggleWindow) && ok; } catch (e) { ok = false; }
  try { ok = globalShortcut.register(cfg.quickHotkey, quickAdd) && ok; } catch (e) { ok = false; }
  try { ok = globalShortcut.register(cfg.topHotkey, toggleWidgetPeek) && ok; } catch (e) { ok = false; }
  if (!ok) console.warn('全局热键注册失败，可用托盘菜单代替');
}

/* ---------- 生命周期 ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.workbuddy.memodesk');
  app.on('second-instance', function () { showWindow(); quickAdd(); });

  app.whenReady().then(function () {
    CFG_PATH = path.join(app.getPath('userData'), 'config.json');
    cfg = Object.assign(defaultCfg(), readCfg());
    ROOT = path.resolve(cfg.dataDir);
    try { ensureRoot(); } catch (e) { console.error('ensureRoot', e); }
    // 以系统实际状态为准，避免手动删掉启动项后菜单仍显示勾选
    try { cfg.openAtLogin = !!app.getLoginItemSettings().openAtLogin; } catch (e) {}

    registerIPC();
    createWindow();
    createWidget();
    createTray();
    registerHotkeys();
    applyLogin();

    // 悬浮条：主窗口就绪后先推一次，之后由渲染层在每次 commit / 磁盘重扫后主动推
    setTimeout(function () { if (cfg.widgetOn) showWidget(); pushWidget(); }, 900);
    setInterval(pushWidget, 30 * 1000);   // 兜底：投影丢了也能在半分钟内自愈

    setTimeout(checkDue, 4000);
    setInterval(checkDue, 30 * 60 * 1000);
  });

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) { createWindow(); createWidget(); }
    else showWindow();
  });
  app.on('will-quit', function () { globalShortcut.unregisterAll(); });
  // 关闭所有窗口不退出：常驻托盘
  app.on('window-all-closed', function (e) { /* 什么都不做，托盘继续运行 */ });
}
