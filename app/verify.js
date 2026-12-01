/* 连到正在运行的 MemoDesk（--remote-debugging-port=9222）做真实验收。
 * 验证对象是跑起来的软件本身：原生桥、托盘、全局热键、磁盘 md、写入与撤销。
 * 前置条件：数据目录为空库（首次启动或托盘切到空白目录）。脚本自己建立夹具并在结束时清干净，
 * 空库断言验证「不再预置演示数据」这一产品行为。 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const PORT = Number(process.env.WB_CDP_PORT || 9222);
const DATA_DIR = path.join(os.homedir(), 'MemoDesk');
const SHOT = path.join(__dirname, 'verify-shot.png');
const RESULT = path.join(__dirname, 'verify-result.json');
const NL = String.fromCharCode(10);
const results = [];
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

function ok(name, cond, extra) {
  results.push({ name: name, pass: !!cond, extra: extra === undefined ? '' : String(extra) });
}
function httpJSON(url) {
  return new Promise(function (res, rej) {
    http.get(url, function (r) {
      let s = '';
      r.on('data', function (d) { s += d; });
      r.on('end', function () { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

async function main() {
  let list = null;
  for (let i = 0; i < 60; i++) {
    try { list = await httpJSON('http://127.0.0.1:' + PORT + '/json/list'); if (list && list.length) break; }
    catch (e) {}
    await sleep(300);
  }
  if (!list || !list.length) throw new Error('连不上调试端口 ' + PORT + '，软件可能没启动');
  const page = list.find(function (t) { return t.type === 'page' && /index\.html/.test(t.url); })
            || list.find(function (t) { return t.type === 'page'; });
  if (!page) throw new Error('没找到页面 target：' + JSON.stringify(list.map(function (t) { return t.type + ' ' + t.url; })));

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(function (res, rej) {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', function (e) { rej(new Error('WebSocket 失败')); }, { once: true });
  });

  let seq = 1;
  const pending = new Map();
  ws.addEventListener('message', function (ev) {
    const m = JSON.parse(String(ev.data));
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
  });
  function cdp(method, params) {
    return new Promise(function (res, rej) {
      const id = seq++;
      pending.set(id, { res: res, rej: rej });
      ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    });
  }
  async function evaluate(expr) {
    const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || ''));
    return r.result && r.result.value;
  }

  await cdp('Runtime.enable');
  await cdp('Page.enable');

  // 等页面与自动连接完成
  for (let i = 0; i < 60; i++) {
    const ready = await evaluate('!!(window.__wb && window.memoDesk && window.__WBNATIVE__)');
    if (ready) break;
    await sleep(250);
  }
  let connected = false;
  for (let i = 0; i < 60; i++) {
    connected = await evaluate('!!(window.__wb && window.__wb.state && window.__wb.state.connected)');
    if (connected) break;
    await sleep(250);
  }

  ok('原生桥已注入', await evaluate('!!(window.memoDesk && window.memoDesk.isNative)'));
  ok('FSA 接口被原生实现接管', await evaluate('!!window.__WBNATIVE__ && typeof window.showDirectoryPicker === "function"'));
  ok('启动即自动连接磁盘', connected);
  ok('磁盘层 FS.on', await evaluate('!!(window.__wb && window.__wb.FS && window.__wb.FS.on)'));

  // 启动瞬间窗口可能还没显示完，等它真正可见再取状态，避免时序误判
  let appState = null;
  for (let i = 0; i < 40; i++) {
    appState = await evaluate('window.memoDesk.invoke("appState")');
    if (appState && appState.visible) break;
    await sleep(250);
  }
  const hotkeys = await evaluate('window.memoDesk.invoke("hotkeys")');
  const info = await evaluate('window.memoDesk.invoke("appInfo")');
  ok('系统托盘已创建', appState && appState.tray);
  ok('主窗口可见', appState && appState.visible);
  ok('全局热键 Alt+N 已注册', hotkeys && hotkeys.main, hotkeys && hotkeys.accelerators);
  ok('全局热键 Alt+Shift+N 已注册', hotkeys && hotkeys.quick);
  ok('Electron 运行时', info && info.electron, info && ('electron ' + info.electron + ' / node ' + info.node));

  const realRoot = (appState && appState.dataDir) || DATA_DIR;
  const inbox = path.join(realRoot, 'inbox.md');
  const tasksDir = path.join(realRoot, 'tasks');
  const archiveDir = path.join(realRoot, 'archive');
  const mdOf = function (dir) {
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter(function (f) { return f.toLowerCase().endsWith('.md'); }) : [];
  };
  ok('磁盘存在 inbox.md', fs.existsSync(inbox), inbox);
  ok('磁盘存在 tasks/', fs.existsSync(tasksDir), tasksDir);
  ok('磁盘存在 archive/', fs.existsSync(archiveDir), archiveDir);
  let mdFiles = mdOf(tasksDir);

  // 空库验收：软件不再内置演示数据，首次启动就是干净起点
  const lib = await evaluate('(function(){'
    + 'var W=window.__wb;var li=document.querySelector("#taskList .empty-list");'
    + 'return {tasks:W.state.tasks.length,inbox:W.state.inbox.length,'
    + 'titles:W.state.tasks.map(function(t){return t.title}),'
    + 'hint:li?li.textContent:"",docEmpty:!document.getElementById("docEmpty").hidden};})()');
  const demo = /提交季度报表|周五项目评审|每日站会|整理需求文档|月度复盘提纲|整理书签/;
  ok('启动不预置演示数据', !lib.titles.some(function (t) { return demo.test(t); }), lib.titles.join(' / ') || '(空库)');
  ok('空库启动：0 条任务', lib.tasks === 0, lib.tasks + ' 条');
  ok('空库启动：tasks/ 无预置 md', mdFiles.length === 0, mdFiles.length + ' 个');
  ok('空库显示上手引导', /空白工作簿/.test(lib.hint || ''), (lib.hint || '').slice(0, 40));
  ok('空库右页显示说明', lib.docEmpty === true);
  if (lib.tasks !== 0 || mdFiles.length !== 0) {
    console.log('提示：当前数据目录非空，空库断言会失败；请用托盘切换到空白目录后重跑验收。');
  }

  // 夹具：由验收自己建立基线任务，让写命令、frontmatter、撤销都有对象
  const baseNote = '## 基线正文' + NL + '这一行不能被界面写操作改掉。' + NL;
  const base = await evaluate('(async function(){'
    + 'var W=window.__wb;'
    + 'var t={id:"verify-base",title:"验收基线",p:2,order:1024,scope:"day",due:"",tags:[],'
    + 'repeat:"",occurrences:0,lastCompleted:"",status:"todo",created:"2026-12-01",changed:"",'
    + 'note:' + JSON.stringify(baseNote) + ',path:""};'
    + 'await W.commit("验收基线",function(){W.state.tasks.push(t)});'
    + 'return {len:W.state.tasks.length,path:(W.find(t.id)||{}).path||""};'
    + '})()');
  ok('写通道建立基线任务', base && base.len === lib.tasks + 1, JSON.stringify(base));
  const baseAbs = base && base.path ? path.join(realRoot, base.path) : '';
  ok('基线任务落成真实 md', base && base.path.toLowerCase().endsWith('.md') && fs.existsSync(baseAbs), base && base.path);
  if (fs.existsSync(baseAbs)) {
    const one = fs.readFileSync(baseAbs, 'utf8');
    ok('md 含 frontmatter 块', one.startsWith('---') && one.indexOf(NL + '---', 4) > 0);
    ok('md 含 id / priority / status', /^id:/m.test(one) && /^priority:/m.test(one) && /^status:/m.test(one));
  }

  // 走真实写命令：新增 → 落盘 → 改优先级 → 正文不动 → 撤销恢复
  const note = '## 验收正文' + NL + '这一行不能被界面写操作改掉。' + NL;
  const writeReport = await evaluate('(async function(){'
    + 'var W=window.__wb;'
    + 'var before=W.state.tasks.length;'
    + 'var t=JSON.parse(JSON.stringify(W.find("verify-base")));'
    + 't.id="verify-"+Date.now();t.title="原生验收任务";t.path="";t.p=2;t.status="todo";t.repeat="";'
    + 'var note=' + JSON.stringify(note) + ';t.note=note;'
    + 'await W.commit("验收新增",function(){W.state.tasks.push(t)});'
    + 'var created=W.find(t.id);'
    + 'var fpath=(created&&created.path)||"";'
    + 'var r1=await window.memoDesk.invoke("readFile",fpath);'
    + 'await W.setP(t.id,3);'
    + 'await W.commit("flush-p",function(){});'   // 队尾栅栏：setP 内部也走 commit
    + 'var afterP=W.find(t.id).p;'
    + 'var r2=await window.memoDesk.invoke("readFile",fpath);'
    + 'await W.undo();await W.undo();'            // 依次撤销 flush-p 与 setP
    + 'await W.commit("flush-u",function(){});'
    + 'var backP=W.find(t.id).p;'
    + 'var r3=await window.memoDesk.invoke("readFile",fpath);'
    + 'return {before:before,after:W.state.tasks.length,path:fpath,afterP:afterP,backP:backP,'
    + 'hasFile:r1.ok&&r1.exists,hasTitle:r1.text.indexOf("原生验收任务")>=0,'
    + 'hasNote:r1.text.indexOf("这一行不能被界面写操作改掉")>=0,'
    + 'p3:(r2.text||"").indexOf("priority: P3")>=0,'
    + 'noteAfter:(r2.text||"").indexOf("这一行不能被界面写操作改掉")>=0,'
    + 'undoBack:(r3.text||"").indexOf("priority: P2")>=0};'
    + '})()');
  ok('写命令生成新任务', writeReport && writeReport.after === writeReport.before + 1, JSON.stringify(writeReport));
  ok('新任务真实写入磁盘', writeReport && writeReport.hasFile && writeReport.hasTitle, writeReport && writeReport.path);
  ok('md 正文随任务一起落盘', writeReport && writeReport.hasNote);
  ok('优先级确实改为 P3', writeReport && writeReport.afterP === 3, writeReport && writeReport.afterP);
  ok('改优先级只重写 frontmatter', writeReport && writeReport.p3 && writeReport.noteAfter);
  ok('撤销后内存状态回到 P2', writeReport && writeReport.backP === 2, writeReport && writeReport.backP);
  ok('撤销把磁盘一起回退', writeReport && writeReport.undoBack);
  if (writeReport && writeReport.path) {
    const p = path.join(realRoot, writeReport.path);
    ok('Node 侧可独立读到同一文件', fs.existsSync(p) && /priority: P2/.test(fs.readFileSync(p, 'utf8')), p);
  }

  // 收进托盘：窗口隐藏但进程仍在
  const hidden = await evaluate('window.memoDesk.invoke("windowAction","hide")');
  ok('关闭/隐藏后窗口不可见', hidden && hidden.visible === false);
  const still = await evaluate('window.memoDesk.invoke("appState")');
  ok('隐藏后托盘仍驻留（进程未退出）', still && still.tray === true && still.visible === false);
  const shown = await evaluate('window.memoDesk.invoke("windowAction","show")');
  ok('可从托盘重新唤起窗口', shown && shown.visible === true);

  // 验收自己造的两条任务由应用自身的写通道清掉，不留脏数据在用户库里
  const clean = await evaluate('(async function(){'
    + 'var W=window.__wb;'
    + 'var bad=W.state.tasks.filter(function(t){return t.title==="原生验收任务"||t.title==="验收基线"});'
    + 'await W.commit("清理验收任务",function(){'
    + 'W.state.tasks=W.state.tasks.filter(function(t){return t.title!=="原生验收任务"&&t.title!=="验收基线"});'
    + '});'
    + 'return {removed:bad.length,left:W.state.tasks.length,'
    + 'paths:bad.map(function(t){return t.path})};'
    + '})()');
  ok('验收任务各有独立 md 路径', clean && clean.paths.length === 2
      && clean.paths.every(function (p) { return p && p.toLowerCase().endsWith('.md'); }),
      clean && JSON.stringify(clean.paths));
  ok('验收残留已从磁盘清除', clean && clean.removed === 2
      && clean.paths.every(function (p) { return !fs.existsSync(path.join(realRoot, p)); }),
      clean && ('移除 ' + clean.removed + ' 条，剩余 ' + clean.left));
  ok('验收后恢复空库', lib.tasks === 0 && mdOf(tasksDir).length === 0, mdOf(tasksDir).length + ' 个 md');

  // 最终截图：夹具已清干净，留下的是软件真正的初始状态；关掉入场动画避免抓到过渡帧
  await evaluate('(function(){var s=document.createElement("style");'
    + 's.textContent="*,*::before,*::after{animation:none!important;transition:none!important}";'
    + 'document.head.appendChild(s);window.__wb.render();'
    + 'var st=document.getElementById("status");if(st)st.hidden=true;return true})()');
  const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(SHOT, Buffer.from(shot.data, 'base64'));
  const badge = await evaluate('!!document.getElementById("natBadge")');
  ok('界面显示原生本地角标', badge);
  ok('渲染截图已保存（干净空库界面）',
     fs.existsSync(SHOT) && fs.statSync(SHOT).size > 5000 && mdOf(tasksDir).length === 0, SHOT);

  ws.close();
  const pass = results.filter(function (r) { return r.pass; }).length;
  console.log('===== MemoDesk 真实运行验收 =====');
  results.forEach(function (r) { console.log((r.pass ? 'PASS' : 'FAIL') + ' | ' + r.name + (r.extra ? ' | ' + r.extra : '')); });
  console.log('===== ' + pass + '/' + results.length + ' =====');
  console.log('数据目录：' + realRoot);
  console.log('截图：' + SHOT);

  // 机器可读留档：每次验收逐项结果都落盘，供 manifest.json 登记哈希、事后复核
  const report = {
    schema: 'memodesk-verify/1',
    at: new Date().toISOString(),
    target: 'app/dist/MemoDesk-win32-x64/MemoDesk.exe（真实运行的打包版，经 CDP 连接）',
    cdpPort: PORT,
    dataDir: realRoot,
    screenshot: 'app/verify-shot.png',
    total: results.length,
    pass: pass,
    fail: results.length - pass,
    checks: results
  };
  fs.writeFileSync(RESULT, JSON.stringify(report, null, 2), 'utf8');
  console.log('验收留档：' + RESULT);
  if (pass !== results.length) process.exitCode = 1;
}

main().catch(function (e) {
  console.error('VERIFY ERROR: ' + e.message);
  try {
    fs.writeFileSync(RESULT, JSON.stringify({
      schema: 'memodesk-verify/1', at: new Date().toISOString(),
      pass: 0, fail: 0, total: 0, error: e.message, checks: []
    }, null, 2), 'utf8');
  } catch (e2) {}
  process.exitCode = 1;
});
