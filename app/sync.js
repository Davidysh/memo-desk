/* 从 ../index.html 生成 app/index.html。
 * 主源仍是根目录那份单文件网页；桌面版只做四处精确注入，避免维护两份 UI。 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'index.html');
const OUT = path.join(__dirname, 'index.html');
let h = fs.readFileSync(SRC, 'utf8');
const patches = [];

function rep(from, to, label) {
  if (h.indexOf(from) < 0) throw new Error('补丁未命中，源 HTML 结构变了：' + label);
  h = h.replace(from, to);
  patches.push(label);
}

rep('</head>', '<script src="native-bridge.js"></script>\n</head>', '注入原生桥');

rep("    var h=pick?await window.showDirectoryPicker({mode:'readwrite'}):await idbGet('dir');",
    "    var h=pick?await window.showDirectoryPicker({mode:'readwrite'}):(window.__WBNATIVE__?await window.__WBNATIVE__.savedDir():await idbGet('dir'));",
    '自动重连取原生根目录');

rep("    await idbSet('dir',h);",
    "    if(!window.__WBNATIVE__)await idbSet('dir',h);",
    '跳过浏览器句柄持久化');

rep("if(hasFSA){\n  idbGet('dir').then(function(h){if(h)return connectDir(false)}).catch(function(){});\n}",
    "if(window.__WBNATIVE__){\n  window.__WBNATIVE__.autoConnect();\n}else if(hasFSA){\n  idbGet('dir').then(function(h){if(h)return connectDir(false)}).catch(function(){});\n}",
    '启动即自动连接磁盘');

rep('<title>工作簿 · 桌面备忘录</title>', '<title>MemoDesk · 桌面备忘录</title>', '窗口标题');

fs.writeFileSync(OUT, h, 'utf8');
console.log('已生成 ' + OUT);
console.log('补丁：' + patches.join(' / '));
console.log('大小：' + h.length + ' 字节 / ' + h.split('\n').length + ' 行');
