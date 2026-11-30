/* 一键复现全部自检：生成页面 → 无头 Edge 执行 → 汇总 PASS/FAIL → 写 out/last-run.json
 * 用法：node tests/run-all.js
 * 依赖：本机 Node 22+、Microsoft Edge（无头模式），不需要额外 npm 包。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const HERE = __dirname;
const OUT = path.join(HERE, 'out');
const EDGE_CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
];
const EDGE = EDGE_CANDIDATES.find(function (p) { return fs.existsSync(p); });
const URLPREFIX = 'file:///';

const GENERATORS = ['gen-test.js', 'gen-p1.js', 'gen-pal.js', 'gen-vis.js', 'gen-vis-p1.js', 'gen-vis-pal.js', 'gen-probe.js'];
const SUITES = [
  { name: 'P0 功能自检', html: 'wb-selftest.html', budget: 14000 },
  { name: 'P1 重复任务', html: 'wb-p1test.html', budget: 16000 },
  { name: '命令面板', html: 'wb-paltest.html', budget: 16000 }
];

function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function run(cmd, args, opts) {
  return cp.execFileSync(cmd, args, Object.assign({ encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, opts || {}));
}

fs.mkdirSync(OUT, { recursive: true });
if (!EDGE) throw new Error('找不到 Edge/Chrome，无法执行无头自检');

const log = [];
for (const g of GENERATORS) {
  const p = path.join(HERE, g);
  if (!fs.existsSync(p)) throw new Error('缺少生成器：' + g + '，请先运行 node tests/collect.js');
  run(process.execPath, [p], { cwd: HERE });
  log.push('生成 ' + g);
}

const results = [];
for (const s of SUITES) {
  const html = path.join(OUT, s.html);
  if (!fs.existsSync(html)) throw new Error('缺少自检页：' + html);
  const dom = run(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + path.join(OUT, 'edge-' + s.html.replace(/\W/g, '')),
    '--virtual-time-budget=' + s.budget,
    '--dump-dom', URLPREFIX + html.replace(/\\/g, '/')
  ], { cwd: OUT });
  const m = dom.match(/<pre id="testOut"[^>]*>([\s\S]*?)<\/pre>/);
  const text = m ? decode(m[1]) : 'NO RESULT';
  const lines = text.split('\n');
  const pass = lines.filter(function (l) { return /^PASS/.test(l.trim()); }).length;
  const fails = lines.filter(function (l) { return /^FAIL|^ERROR/.test(l.trim()); });
  const summary = (text.match(/=====\s*(\d+)\/(\d+)\s*=====/) || [])[0] || ('统计 ' + pass + '/' + (pass + fails.length));
  results.push({ suite: s.name, html: s.html, pass: pass, fail: fails.length, summary: summary, fails: fails });
  log.push(s.name + '：' + summary);
}

const out = {
  at: new Date().toISOString(),
  node: process.version,
  platform: os.platform() + ' ' + os.arch(),
  edge: EDGE,
  source: path.resolve(HERE, '..', 'index.html'),
  generators: GENERATORS,
  suites: results,
  totalPass: results.reduce(function (a, r) { return a + r.pass; }, 0),
  totalFail: results.reduce(function (a, r) { return a + r.fail; }, 0)
};
fs.writeFileSync(path.join(OUT, 'last-run.json'), JSON.stringify(out, null, 2), 'utf8');
console.log('===== 一键自检 =====');
log.forEach(function (l) { console.log(l); });
console.log('合计 ' + out.totalPass + ' 通过 / ' + out.totalFail + ' 失败');
console.log('结果留档：' + path.join(OUT, 'last-run.json'));
if (out.totalFail > 0) process.exitCode = 1;
