/* 产物清单生成器：把「装了什么、从哪来、落在哪、校验值是多少」写成 app/manifest.json。
 * 用法：node app/gen-manifest.js   （在项目根目录 desktop-memo/ 下运行）
 * 只依赖 Node 标准库；大文件用流式哈希，不整块读进内存。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = __dirname;
const DIST = path.join(APP, 'dist', 'MemoDesk-win32-x64');
const ZIP = path.join(APP, '.electron-zip', 'electron-v45.5.0-win32-x64.zip');

function rel(p) { return path.relative(ROOT, p).replace(/\\/g, '/'); }
function sha256(file) {
  return new Promise(function (res, rej) {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', function (d) { h.update(d); });
    s.on('end', function () { res(h.digest('hex')); });
    s.on('error', rej);
  });
}
function cmd(file, args) {
  try { return cp.execFileSync(file, args, { encoding: 'utf8' }).trim().split('\n')[0]; }
  catch (e) {
    // Windows 上 npm 是 npm.cmd，Node 直接 execFile 找不到时退回 shell
    try { return cp.execFileSync(file, args, { encoding: 'utf8', shell: true }).trim().split('\n')[0]; }
    catch (e2) { return '(未取到)'; }
  }
}
function jread(p, d) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } }

const FILES = [
  '.gitignore', '.gitattributes',
  'index.html', 'PLAN.md', 'PROVENANCE.md', 'USAGE.md', 'tests/README.md',
  'app/package.json', 'app/package-lock.json', 'app/.npmrc',
  'app/main.js', 'app/preload.js', 'app/native-bridge.js', 'app/sync.js',
  'app/widget.html',
  'app/setup-electron.js', 'app/start.js', 'app/stop.js', 'app/make_icon.py',
  'app/index.html', 'app/verify.js', 'app/assets/icon.png', 'app/assets/icon.ico',
  'app/verify-shot.png', 'app/verify-result.json', 'app/gen-manifest.js',
  'tests/collect.js', 'tests/run-all.js', 'tests/collect-report.json',
  'tests/gen-test.js', 'tests/gen-p1.js', 'tests/gen-pal.js',
  'tests/gen-vis.js', 'tests/gen-vis-p1.js', 'tests/gen-vis-pal.js', 'tests/gen-probe.js',
  'tests/out/last-run.json',
  'app/dist/MemoDesk-win32-x64/MemoDesk.exe',
  'app/dist/MemoDesk-win32-x64/resources/app/index.html',
  'app/dist/MemoDesk-win32-x64/resources/app/widget.html',
  'app/dist/MemoDesk-win32-x64/resources/app/main.js',
  'app/dist/MemoDesk-win32-x64/resources/app/preload.js',
  'app/dist/MemoDesk-win32-x64/resources/app/native-bridge.js',
  'app/.electron-zip/electron-v45.5.0-win32-x64.zip'
];

async function main() {
  const pkg = jread(path.join(APP, 'package.json'), {});
  const lock = jread(path.join(APP, 'package-lock.json'), {});
  const sums = jread(path.join(APP, 'node_modules', 'electron', 'checksums.json'), {});
  const zipName = path.basename(ZIP);
  const artifacts = [];
  for (const r of [...new Set(FILES)]) {
    const p = path.join(ROOT, r);
    if (!fs.existsSync(p)) { artifacts.push({ path: r, missing: true }); continue; }
    const st = fs.statSync(p);
    artifacts.push({ path: r, bytes: st.size, sha256: await sha256(p) });
  }

  const vr = jread(path.join(APP, 'verify-result.json'), null);
  const lockPkgs = lock.packages || {};
  const rootEntry = lockPkgs[''] || {};
  const topDeps = Object.assign({}, rootEntry.dependencies || {}, rootEntry.devDependencies || {});
  const depCount = fs.existsSync(path.join(APP, 'node_modules'))
    ? fs.readdirSync(path.join(APP, 'node_modules'), { withFileTypes: true }).filter(function (d) { return d.isDirectory(); }).length : 0;

  function pkgVersion(name) {
    const p = path.join(APP, 'node_modules', name, 'package.json');
    return fs.existsSync(p) ? jread(p, {}).version : '(未安装)';
  }

  const manifest = {
    schema: 'memodesk-provenance/1',
    generatedAt: new Date().toISOString(),
    generator: 'app/gen-manifest.js',
    projectRoot: ROOT.replace(/\\/g, '/'),
    environment: {
      os: os.platform() + ' ' + os.arch() + ' ' + os.release(),
      node: process.version,
      npm: cmd(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version']),
      python: cmd('python', ['--version']),
      electronFromPackageJson: (pkg.devDependencies || {}).electron,
      electronBinaryVersion: (function () {
        const v = path.join(APP, 'node_modules', 'electron', 'dist', 'version');
        return fs.existsSync(v) ? fs.readFileSync(v, 'utf8').trim() : '(缺失)';
      })(),
      packager: pkgVersion('@electron/packager'),
      get: pkgVersion('@electron/get'),
      extractZip: pkgVersion('extract-zip'),
      nodeModulesTopLevelDirs: depCount,
      lockfilePackageEntries: Object.keys(lockPkgs).length,
      lockfileRootEntries: topDeps,
      systemLevelInstalls: '无：未使用全局 npm -g、未 pip install、未改系统 PATH/注册表'
    },
    downloads: [{
      name: zipName,
      url: 'https://cdn.npmmirror.com/binaries/electron/45.5.0/' + zipName,
      mirrorConfiguredIn: 'app/.npmrc -> electron_mirror=https://npmmirror.com/mirrors/electron/',
      reason: 'Node fetch 无法走系统代理，GitHub releases 不可达；改用镜像 curl 下载后离线校验',
      localPath: rel(ZIP),
      bytes: fs.existsSync(ZIP) ? fs.statSync(ZIP).size : 0,
      sha256: fs.existsSync(ZIP) ? await sha256(ZIP) : '',
      checksumSource: 'app/node_modules/electron/checksums.json（npm 包内官方校验表）',
      expectedSha256: sums[zipName] || '(缺失)',
      verifiedBy: 'app/setup-electron.js',
      unpackedTo: 'app/node_modules/electron/dist'
    }],
    artifacts: artifacts,
    runtimePathsOutsideProject: [
      { path: 'C:\\Users\\YSH\\MemoDesk', what: 'inbox.md / tasks / archive（真实 md 数据目录）', configurableVia: 'app 托盘「切换数据目录…」或 %APPDATA%\\MemoDesk\\config.json 的 dataDir' },
      { path: '%APPDATA%\\MemoDesk\\config.json', what: '窗口位置、置顶、自启、热键、数据目录', configurableVia: 'Electron app.getPath("userData")' },
      { path: '%LOCALAPPDATA%\\Temp\\wb-edge-*', what: '无头 Edge 渲染截图用的临时 profile（可删）', configurableVia: 'tests/run-all.js 中 --user-data-dir 已改到 tests/out/edge-*' }
    ],
    reproduction: [
      'cd desktop-memo/app && npm ci                      # 依赖全部落在 app/node_modules',
      'cd desktop-memo/app && node setup-electron.js      # 离线校验并解压 Electron 运行时',
      'cd desktop-memo/app && node sync.js                # 由 ../index.html 生成 app/index.html',
      'cd desktop-memo/app && npm start                   # 开发模式启动（start.js 清理 ELECTRON_RUN_AS_NODE）',
      'cd desktop-memo/app && npm run dist                # 离线打包到 app/dist/MemoDesk-win32-x64',
      'cd desktop-memo && node tests/run-all.js           # 一键复现 226 项功能自检',
      'cd desktop-memo/app && node verify.js              # 需先用 --remote-debugging-port=9222 启动 exe',
      'cd desktop-memo && node app/gen-manifest.js        # 重算本清单'
    ],
    verification: {
      unitAndFunctional: 'tests/out/last-run.json',
      unitSummary: (function () {
        const r = jread(path.join(ROOT, 'tests', 'out', 'last-run.json'), null);
        return r ? (r.totalPass + '/' + (r.totalPass + r.totalFail) + ' @ ' + r.at) : '(未运行自检)';
      })(),
      packagedExe: 'app/verify-result.json',
      packagedExeSummary: vr ? (vr.pass + '/' + vr.total + ' @ ' + vr.at) : '(未运行桌面验收)',
      screenshot: 'app/verify-shot.png'
    }
  };

  const out = path.join(APP, 'manifest.json');
  fs.writeFileSync(out, JSON.stringify(manifest, null, 2), 'utf8');
  console.log('manifest.json 已生成：' + out);
  console.log('环境：Node ' + manifest.environment.node + ' / npm ' + manifest.environment.npm
    + ' / Python ' + manifest.environment.python + ' / Electron ' + manifest.environment.electronBinaryVersion);
  console.log('Electron zip SHA256：' + manifest.downloads[0].sha256
    + (manifest.downloads[0].sha256 === manifest.downloads[0].expectedSha256 ? '  [与官方校验表一致]' : '  [不一致，请检查]'));
  console.log('已登记产物 ' + artifacts.filter(function (a) { return !a.missing; }).length + ' 个，缺失 '
    + artifacts.filter(function (a) { return a.missing; }).length + ' 个');
  artifacts.filter(function (a) { return a.missing; }).forEach(function (a) { console.log('  缺失：' + a.path); });
}
main().catch(function (e) { console.error('MANIFEST ERROR: ' + e.message); process.exitCode = 1; });
