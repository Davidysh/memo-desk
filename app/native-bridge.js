/* native-bridge.js —— 在渲染侧把 File System Access API 重新实现一遍。
 *
 * 页面里那套磁盘层（扫描 / frontmatter 只写 / mtime 冲突检测 / 撤销回退）
 * 全部针对 showDirectoryPicker 的 handle 接口写成，且已跑过 226 项自检。
 * 这里只把底层换成主进程的真实 fs，页面代码因此一行都不用改。
 * 浏览器版不加载本文件，继续走原生 FSA 或本机模式。 */
(function () {
  var N = window.memoDesk;
  if (!N || !N.isNative) return;

  var ROOT = '', ROOT_NAME = '';

  function call(name) {
    var args = Array.prototype.slice.call(arguments, 1);
    return N.invoke.apply(null, [name].concat(args)).then(function (r) {
      if (r && r.ok) return r;
      var e = new Error((r && r.error) || '调用失败');
      if (r && r.aborted) e.name = 'AbortError';
      throw e;
    });
  }
  function join(a, b) { return a ? a + '/' + b : b; }
  function fail(r) { throw new Error((r && r.error) || '磁盘操作失败'); }

  /* ---------- 目录句柄 ---------- */
  function DirHandle(rel, name) {
    this.rel = rel || '';
    this.name = name || ROOT_NAME || 'MemoDesk';
    this.kind = 'directory';
  }
  DirHandle.prototype.queryPermission = function () { return Promise.resolve('granted'); };
  DirHandle.prototype.requestPermission = function () { return Promise.resolve('granted'); };
  DirHandle.prototype.getDirectoryHandle = function (n, opt) {
    var r = join(this.rel, n);
    return call('mkdir', r).then(function (res) {
      if (!res.ok) fail(res);
      return new DirHandle(r, n);
    });
  };
  DirHandle.prototype.getFileHandle = function (n, opt) {
    var r = join(this.rel, n);
    return call('getFileHandle', r, !!(opt && opt.create)).then(function (res) {
      if (!res.ok) fail(res);
      return new FileHandle(r, n);
    });
  };
  DirHandle.prototype.removeEntry = function (n) {
    return call('removeFile', join(this.rel, n)).then(function (r) { if (!r.ok) fail(r); });
  };
  DirHandle.prototype.entries = async function* () {
    var r = await call('listDir', this.rel);
    if (!r.ok) fail(r);
    for (var i = 0; i < r.entries.length; i++) {
      var e = r.entries[i], child = join(this.rel, e.name);
      yield [e.name, e.isDir ? new DirHandle(child, e.name) : new FileHandle(child, e.name)];
    }
  };

  /* ---------- 文件句柄 ---------- */
  function FileHandle(rel, name) {
    this.rel = rel;
    this.name = name || '';
    this.kind = 'file';
  }
  FileHandle.prototype.getFile = function () {
    var name = this.name;
    return call('readFile', this.rel).then(function (r) {
      if (!r.ok) fail(r);
      var text = r.text || '', mtime = r.lastModified || 0;
      return {
        name: name,
        lastModified: mtime,
        text: function () { return Promise.resolve(text); }
      };
    });
  };
  FileHandle.prototype.createWritable = function () {
    var rel = this.rel, buffer = '', closed = false;
    return Promise.resolve({
      write: function (txt) { buffer = String(txt); return Promise.resolve(); },
      close: function () {
        closed = true;
        return call('writeFile', rel, buffer).then(function (r) { if (!r.ok) fail(r); });
      },
      abort: function () { closed = true; return Promise.resolve(); }
    });
  };

  /* ---------- 入口：接管 showDirectoryPicker ---------- */
  window.showDirectoryPicker = function () {
    return call('pickDir').then(function (r) {
      ROOT = r.root; ROOT_NAME = r.name;
      return new DirHandle('', r.name);
    });
  };

  window.__WBNATIVE__ = {
    /* 自动重连：原生应用无需再次授权，直接指向当前数据目录 */
    savedDir: function () {
      return call('getRoot').then(function (r) {
        ROOT = r.root; ROOT_NAME = r.name;
        return new DirHandle('', r.name);
      });
    },
    /* 启动段在 window.__wb 定义之前执行，用微任务等到它就绪 */
    autoConnect: function () {
      return Promise.resolve().then(function () {
        return window.__wb ? window.__wb.connectDir(false) : null;
      });
    },
    openDataDir: function () { return call('openDataDir'); },
    pickDir: function () { return call('pickDir'); },
    invoke: call
  };

  /* ---------- 原生形态的可见提示与附加命令 ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    var W = window.__wb;

    /* 悬浮条数据投影：桌面版开启后，render() 每次都会自动推送 */
    window.WB_WIDGET_ON = true;

    call('getRoot').then(function (r) {
      ROOT = r.root; ROOT_NAME = r.name;
      var left = document.querySelector('.fm-left');
      if (!left || document.getElementById('natBadge')) return;
      var badge = document.createElement('span');
      badge.id = 'natBadge';
      badge.textContent = '● 本地';
      badge.title = '数据目录：' + ROOT + '\n点击在资源管理器中打开；md 文件可被 agent 直接读写。';
      badge.style.cssText = 'font-family:var(--mono);font-size:11px;color:var(--verm);' +
        'margin-left:12px;cursor:pointer;letter-spacing:.05em;white-space:nowrap';
      badge.addEventListener('click', function () { call('openDataDir'); });
      left.appendChild(badge);
    }).catch(function () {});

    // 桌面软件始终连着磁盘，「断开」会让它退化成浏览器存储，收掉这个入口
    var drop = document.getElementById('dropBtn');
    if (drop) drop.style.display = 'none';

    if (W && W.STATIC_CMDS) {
      for (var i = W.STATIC_CMDS.length - 1; i >= 0; i--) {
        var c = W.STATIC_CMDS[i];
        if (c.id === 'disconnect') W.STATIC_CMDS.splice(i, 1);
        else if (c.id === 'connect') {
          c.label = '重扫 / 切换数据目录';
          c.desc = '重新读一遍磁盘，或换一个文件夹作为 md 库';
          c.alias = '目录 磁盘 连接 授权 扫描 切换 folder sync';
        }
      }
      W.STATIC_CMDS.push({
        id: 'native-pick-dir', group: '文件', label: '切换数据目录', keys: '',
        desc: '换一个文件夹作为 md 库（inbox.md / tasks / archive）',
        alias: '目录 路径 切换 磁盘 数据 folder dir',
        run: function () { window.__wb.connectDir(true); }
      });
      W.STATIC_CMDS.push({
        id: 'native-open-dir', group: '文件', label: '在资源管理器打开 md 库', keys: '',
        desc: '直接跳到 ' + (ROOT || '数据目录'),
        alias: '打开 目录 资源管理器 文件夹 explorer',
        run: function () { call('openDataDir'); }
      });
      W.STATIC_CMDS.push({
        id: 'native-widget', group: '视图', label: '显示 / 收起悬浮待办条', keys: '',
        desc: '桌面上常驻的小条：一眼看到今天待办，点一下就完成',
        alias: '悬浮 便签 挂件 桌面 小窗 widget dock',
        run: function () { call('widget:state', 'toggle'); }
      });
    }

    N.onEvent(function (name, payload) {
      if (name === 'quick-add') {
        var el = document.getElementById('addInput');
        if (el) { el.focus(); if (el.select) el.select(); }
      } else if (name === 'root-changed' && window.__wb) {
        var p = payload && payload.root ? payload.root : '';
        window.__wb.state.dirName = p.split(/[\\/]/).filter(Boolean).pop() || '数据目录';
        var b = document.getElementById('natBadge');
        if (b) b.title = '数据目录：' + p + '\n点击在资源管理器中打开。';
        window.__wb.bootFromDisk(false);
        window.__wbPush && window.__wbPush();
      }
    });
  });
})();
