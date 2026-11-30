/* 只暴露一组扁平、无文件系统对象穿越的 IPC 白名单。
 * 渲染层拿不到 ipcRenderer 本体，也拿不到 Node。 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('memoDesk', {
  isNative: true,
  invoke: function (name) {
    const args = Array.prototype.slice.call(arguments, 1);
    return ipcRenderer.invoke('wb:invoke', name, ...args);
  },
  onEvent: function (cb) {
    const handler = function (_e, name, payload) { cb(name, payload); };
    ipcRenderer.on('wb:event', handler);
    return function () { ipcRenderer.removeListener('wb:event', handler); };
  }
});
