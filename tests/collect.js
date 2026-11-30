/* 一次性迁移 / 路径重定位脚本（可重复运行）
 * 早期自检生成器写在系统临时目录里，不便溯源。此脚本把它们收进 tests/，
 * 并把输出路径全部改到 tests/out/，把源页面改到 ../index.html。
 * 首次运行从 os.tmpdir() 读取原件；之后若原件已清理，则对本地副本做路径重定位。 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const TEMP = os.tmpdir().replace(/\\/g, '/');
const OLD_TEMP = 'C:/Users/YSH/AppData/Local/Temp';
const OLD_BASE = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const OUT = path.join(__dirname, 'out').replace(/\\/g, '/');
const BASE = path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/');

const MAP = [
  ['wb-gen-test.js',    'gen-test.js',    'P0 功能自检 46 项'],
  ['wb-gen-p1.js',      'gen-p1.js',      'P1 重复任务自检 89 项'],
  ['wb-gen-pal.js',     'gen-pal.js',     '命令面板自检 91 项'],
  ['wb-gen-vis.js',     'gen-vis.js',     'P0 渲染状态页生成'],
  ['wb-gen-vis-p1.js',  'gen-vis-p1.js',  'P1 渲染状态页生成'],
  ['wb-gen-vis-pal.js', 'gen-vis-pal.js', '命令面板渲染状态页生成'],
  ['wb-gen-probe.js',   'gen-probe.js',   'file:// 能力探针']
];

fs.mkdirSync(OUT, { recursive: true });
const report = [];
for (const [srcName, dstName, desc] of MAP) {
  const tempPath = path.join(TEMP, srcName);
  const dstPath = path.join(__dirname, dstName);
  let text = null, from = '';
  if (fs.existsSync(tempPath)) { text = fs.readFileSync(tempPath, 'utf8'); from = tempPath; }
  else if (fs.existsSync(dstPath)) { text = fs.readFileSync(dstPath, 'utf8'); from = dstPath + ' (本地重定位)'; }
  else { throw new Error('找不到生成器：' + srcName + '（临时原件与本地副本都不存在）'); }

  const next = text.split(OLD_TEMP).join(OUT).split(OLD_BASE).join(BASE)
                   .split(TEMP).join(OUT);
  fs.writeFileSync(dstPath, next, 'utf8');
  report.push({ file: dstName, desc: desc, from: from, bytes: Buffer.byteLength(next) });
}
fs.writeFileSync(path.join(__dirname, 'collect-report.json'),
  JSON.stringify({ at: new Date().toISOString(), tempDir: TEMP, outDir: OUT, base: BASE, files: report }, null, 2), 'utf8');
report.forEach(function (r) { console.log(r.file.padEnd(18) + r.desc + '  <- ' + r.from); });
console.log('输出目录：' + OUT);
