# tests/ — 可复现的自检与渲染证据

所有脚本都在这个项目里，不依赖系统临时目录里的散落文件。只用到本机 Node 22+ 与 Microsoft Edge（无头模式），**不需要额外 npm 包**。

## 一键运行

```
cd desktop-memo
node tests/run-all.js
```

它会依次：运行 7 个生成器 → 用无头 Edge 打开 3 份自检页 → 抓 `<pre id="testOut">` 的结果 → 汇总写进 `out/last-run.json`。失败项会直接打印并以退出码 1 结束。

当前留档结果（`out/last-run.json`）：**226 通过 / 0 失败**

| 自检页 | 生成器 | 覆盖 | 结果 |
|---|---|---|---|
| `out/wb-selftest.html` | `gen-test.js` | P0：命令通道、撤销、Inbox、frontmatter 只写、mtime 冲突、重连合并、拖拽排序 | 46/46 |
| `out/wb-p1test.html` | `gen-p1.js` | P1 重复任务：RRULE 往返、日期推进、完成推进、跳过/追赶/结束、UNTIL、视图投影 | 89/89 |
| `out/wb-paltest.html` | `gen-pal.js` | 命令面板：注册表、模糊匹配、键盘流、焦点恢复、兜底录入、写命令复用 commit | 91/91 |

## 文件说明

| 文件 | 作用 |
|---|---|
| `collect.js` | 迁移/路径重定位脚本。早期生成器写在系统临时目录里，此脚本把它们收进 `tests/`，把输出路径改到 `tests/out/`、源页面改到 `../index.html`；可重复运行，来源记录在 `collect-report.json` |
| `run-all.js` | 一键复现；无头 Edge 的临时 profile 也放在 `out/edge-*`，不写系统临时目录 |
| `gen-test.js` `gen-p1.js` `gen-pal.js` | 生成注入了自检脚本的 HTML（读 `../index.html`，不改动源文件） |
| `gen-vis.js` `gen-vis-p1.js` `gen-vis-pal.js` | 生成各种界面状态的 HTML（收集箱、冲突弹窗、命令面板、重复规则面板、逾期态等），供截图核对 |
| `gen-probe.js` | 探测 `file://` 下目录授权、IndexedDB、localStorage 是否可用 |
| `out/screenshots/` | 18 张渲染证据截图（浅色/深色/840px/560px/各交互状态） |
| `out/last-run.json` | 每次一键自检的环境、命令、通过数与失败明细 |

## 桌面软件本体的验收

`tests/` 验的是界面逻辑。真正跑起来的 exe 由 `app/verify.js` 验收（需先带 `--remote-debugging-port=9222` 启动 `app/dist/MemoDesk-win32-x64/MemoDesk.exe`），当前结果 **30/30**；逐项明细自动写入 `app/verify-result.json`，截图在 `app/verify-shot.png`。两者都由 `app/manifest.json` 登记哈希。详见 `PROVENANCE.md` 第 4 节。
