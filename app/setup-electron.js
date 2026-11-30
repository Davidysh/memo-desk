/* 离线安装 Electron 运行时：校验官方 checksums.json → 解压 dist → 放入下载缓存。
 * 用于 GitHub releases 不可达、但镜像 zip 已放在 .electron-zip/ 的环境。
 * 之后 npm start 与 npm run dist 都不再联网。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const extract = require('extract-zip');

const VERSION = '45.5.0';
const NAME = 'electron-v' + VERSION + '-win32-x64.zip';
const ZIP = path.join(__dirname, '.electron-zip', NAME);
const ELECTRON_DIR = path.join(__dirname, 'node_modules', 'electron');
const DIST = path.join(ELECTRON_DIR, 'dist');
const PATH_TXT = path.join(ELECTRON_DIR, 'path.txt');

async function main() {
  if (!fs.existsSync(ZIP)) throw new Error('缺少 ' + ZIP);
  const sums = require(path.join(ELECTRON_DIR, 'checksums.json'));
  const expected = sums[NAME];
  if (!expected) throw new Error('checksums.json 里没有 ' + NAME);
  const buf = fs.readFileSync(ZIP);
  const actual = crypto.createHash('sha256').update(buf).digest('hex');
  if (actual !== expected) throw new Error('SHA256 不匹配：' + actual + ' != ' + expected);
  console.log('SHA256 校验通过  ' + actual);

  fs.mkdirSync(DIST, { recursive: true });
  await extract(ZIP, { dir: DIST });
  fs.writeFileSync(PATH_TXT, 'electron.exe', 'utf8');
  console.log('已解压到 ' + DIST);
  console.log('electron.exe: ' + fs.existsSync(path.join(DIST, 'electron.exe')));
  console.log('dist/version: ' + (fs.existsSync(path.join(DIST, 'version')) ? fs.readFileSync(path.join(DIST, 'version'), 'utf8').trim() : '(缺失)'));

  // 让 @electron/get 也命中缓存（打包器若走下载路径时不会重复联网）
  try {
    const { Cache } = require('./node_modules/@electron/get/dist/cjs/Cache.js');
    const envPaths = require('env-paths');
    const url = 'https://npmmirror.com/mirrors/electron/' + VERSION + '/' + NAME;
    const cacheRoot = envPaths('electron', { suffix: '' }).cache;
    const cacheFile = path.join(cacheRoot, Cache.getCacheDirectory(url), NAME);
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    if (fs.existsSync(cacheFile)) fs.rmSync(cacheFile, { force: true });
    try { fs.linkSync(ZIP, cacheFile); } catch (e) { fs.copyFileSync(ZIP, cacheFile); }
    console.log('缓存硬链接：' + cacheFile);
  } catch (e) { console.log('缓存写入跳过：' + e.message); }
}

main().catch(function (e) { console.error('SETUP ERROR: ' + e.message); process.exitCode = 1; });
