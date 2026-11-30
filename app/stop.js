/* 优雅退出正在运行的 MemoDesk（需带 --remote-debugging-port 启动）。
 * 通过主进程的 windowAction:quit 走正常生命周期，不用 taskkill 强杀。 */
const http = require('http');
const PORT = Number(process.env.WB_CDP_PORT || 9222);

function getJSON(url) {
  return new Promise(function (res, rej) {
    http.get(url, function (r) {
      let s = '';
      r.on('data', function (d) { s += d; });
      r.on('end', function () { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

async function main() {
  const list = await getJSON('http://127.0.0.1:' + PORT + '/json/list');
  const page = list.find(function (t) { return t.type === 'page' && /index\.html/.test(t.url); })
            || list.find(function (t) { return t.type === 'page'; });
  if (!page) throw new Error('没找到页面 target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(function (res, rej) {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', function () { rej(new Error('WebSocket 失败')); }, { once: true });
  });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
    params: { expression: 'window.memoDesk.invoke("windowAction","quit")', awaitPromise: true, returnByValue: true } }));
  await new Promise(function (r) { setTimeout(r, 1200); });
  console.log('quit 已发送');
  ws.close();
  process.exit(0);
}
main().catch(function (e) { console.error('STOP ERROR: ' + e.message); process.exitCode = 1; });
