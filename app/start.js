/* 干净的命令行启动入口。
 * 某些宿主（含从 Electron 应用派生的终端）会带 ELECTRON_RUN_AS_NODE=1，
 * 会让 electron.exe 退化成普通 Node，导致 main.js 里 app 为 undefined。
 * 这里显式剥掉它；双击打包后的 MemoDesk.exe 不需要经过本脚本。 */
const { spawn } = require('child_process');
const path = require('path');

const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;

const exe = path.join(__dirname, 'node_modules', 'electron', 'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron');
const args = [__dirname].concat(process.argv.slice(2));

const child = spawn(exe, args, { env: env, stdio: 'inherit' });
child.on('error', function (e) { console.error('启动失败：' + e.message); process.exit(1); });
child.on('exit', function (code) { process.exit(code == null ? 0 : code); });
