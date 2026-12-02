# MemoDesk 环境与产物溯源清单

> 记录原则：**依赖不散落、来源可追溯、产物可校验、命令可复现**。
> 本文件与 `app/manifest.json` 配套：前者给人看，后者给机器核对（含 44 个产物的 SHA256）。
> 项目根：`C:\Users\YSH\WorkBuddy\2026-11-24-21-28-05\desktop-memo`

## 0. 结论

- **没有做任何系统级安装**：未 `npm -g`、未 `pip install`、未改 PATH / 注册表 / 系统环境变量、未装服务。
- Node / npm / Python / Edge 都是本机已有的运行时，只被调用，版本记录在第 1 节。
- 全部依赖、二进制、构建脚本、测试脚本、验收证据、打包产物都在 `desktop-memo/` 这一棵树里。
- 唯一写到项目外的是**应用运行时数据**（你的 md 笔记库与窗口配置），不是环境，已逐条登记在第 5 节，并给出了收进项目内的方法。

## 1. 本机已有的运行时（未安装、未修改）

| 运行时 | 版本 | 用它做什么 | 系统改动 |
|---|---|---|---|
| Node.js | v22.23.4 | npm 依赖、构建脚本、自检、CDP 验收 | 无 |
| npm | 10.9.9 | 安装 `app/package.json` 的 2 个 devDependencies | 无（未 `-g`） |
| Python | 3.13.14 | `app/make_icon.py` 生成 PNG/ICO，只用标准库 `struct/zlib/os` | 无（未 pip install） |
| Microsoft Edge / WebView2 | 系统已装 | 无头渲染核对版式、`--dump-dom` 跑自检 | 无 |
| Electron | 45.5.0（内含 Node 24.22.3） | 桌面软件运行时 | 二进制在 `app/.electron-zip/`，解压在 `app/node_modules/electron/dist` |

`app/main.js` 里 `os.homedir()`、`app.getPath('userData')` 只用于数据目录，不写安装位置。

## 2. 项目内安装 / 生成了什么

| 路径 | 内容 | 来源 | 规模 / 校验 |
|---|---|---|---|
| `app/package.json` `app/package-lock.json` | 依赖声明与锁定（`electron@45.5.0`、`@electron/packager@^18.4.0`） | `registry.npmjs.org`（`.npmrc` 指定） | lockfile 173 条记录，含 integrity |
| `app/node_modules/` | 142 个顶层包，含 `@electron/packager@18.4.4`、`@electron/get@3.1.0`、`extract-zip@2.0.1` | `npm install` | 401 MB；**完全在 app/ 内** |
| `app/.npmrc` | `electron_mirror=https://npmmirror.com/mirrors/electron/`、`registry=https://registry.npmjs.org/`、关 audit/fund | 手写 | 116 B |
| `app/.electron-zip/electron-v45.5.0-win32-x64.zip` | Electron 官方 win32-x64 运行时压缩包 | `https://cdn.npmmirror.com/binaries/electron/45.5.0/electron-v45.5.0-win32-x64.zip` | 158,528,093 B；SHA256 `20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd`，与 npm 包内官方 `node_modules/electron/checksums.json` **完全一致** |
| `app/node_modules/electron/dist/` | 上面那个 zip 离线解压出的 `electron.exe` | `node app/setup-electron.js`（先校验 SHA256 再解压） | 打包与开发都用它，不联网 |
| `app/assets/icon.png` `icon.ico` | 托盘与 exe 图标，纸感 + 朱批竖线 | `python app/make_icon.py`，纯标准库生成 | 无第三方素材、无网络 |
| `app/index.html` | 桌面软件界面（由根 `index.html` 注入原生桥生成） | `node app/sync.js` | 103,050 B |
| `app/dist/MemoDesk-win32-x64/` | **可双击运行的便携版** | `npm run dist`（`electronZipDir` 离线打包） | 358 MB，主程序 `MemoDesk.exe` 250,417,152 B |
| `tests/` `tests/out/` | 全部自检生成器、一键运行脚本、结果 JSON、18 张渲染证据截图 | 从系统临时目录收回，见 `tests/collect-report.json` | 226 项自检可一键复现 |
| `USAGE.md` | 面向使用者的简版说明（启动/托盘、录入标记、md 正文与 agent 协作、重复任务、快捷键、目录结构） | 手写，内容逐条对照 `index.html` / `main.js` 核实 | 由 `gen-manifest.js` 登记哈希 |
| `.gitignore` | 排除 `node_modules` / `dist` / `.electron-zip` / 验收快照 / 运行期数据 | 手写 | 由 `gen-manifest.js` 登记哈希 |
| `.gitattributes` | `* -text`：禁止换行转换，保证 clone 后文件逐字节一致、SHA256 可跨机器复核 | 手写 | 由 `gen-manifest.js` 登记哈希 |
| `app/verify-result.json` | 打包版 exe 逐项验收结果（每项名称 / 通过与否 / 附证据、时间、数据目录） | `node app/verify.js` 自动写出 | 机器可读留档，由 `gen-manifest.js` 登记哈希 |
| `app/.verify-backup/` | 验收期间产生的历史数据、首次运行快照，以及 v0.7 收拢的演示数据副本 | 从 `%LOCALAPPDATA%\Temp` 收回 + 项目内归档 | 约 7.8 MB，只作证据，不参与运行 |

### 为什么要走镜像

`npm` 的 registry 可达，但 Electron 安装脚本用 Node `fetch` 拉 GitHub releases 时被本机代理挡住（`fetch failed` / SSL 握手失败），`git clone`、`curl` 直连 GitHub 也一样。处理方式：

1. `.npmrc` 配 `electron_mirror` 指向 npmmirror；
2. 用 `curl` 把 zip 下到项目内 `app/.electron-zip/`；
3. `setup-electron.js` 拿 npm 包自带的**官方 checksums.json** 校验 SHA256，通过后才解压；
4. `npm run dist` 传 `--electron-zip-dir=.electron-zip`，全程离线打包。

也就是：**镜像只负责搬运，完整性由官方校验表背书**，不是"换个源就信了"。

## 3. 复现命令（按顺序，全部在 `desktop-memo/` 下）

```
cd app && npm ci                       # 依赖全部落在 app/node_modules
cd app && node setup-electron.js       # 离线校验 + 解压 Electron 运行时
cd app && python make_icon.py          # 生成图标（可跳过，assets 已带）
cd app && node sync.js                 # ../index.html → app/index.html（注入原生桥、自动连接）
cd app && npm start                    # 开发模式启动
cd app && npm run dist                 # 离线打包 → app/dist/MemoDesk-win32-x64/MemoDesk.exe
cd .. && node tests/run-all.js         # 一键复现 226 项功能自检
cd .. && node app/gen-manifest.js      # 重算 manifest.json（比对任意产物是否被改动）
```

两个环境细节已固化进脚本，不需要手工处理：

- 宿主会话带着 `ELECTRON_RUN_AS_NODE`，会让 Electron 把自己当普通 Node 跑（`app` 为 undefined）。`app/start.js` 启动前清掉它，双击成品 exe 不受影响。
- `app/verify.js` / `app/stop.js` 需要软件带 `--remote-debugging-port=9222` 启动，仅用于自动验收，不是运行依赖。

## 4. 验收结果（可复现）

| 项目 | 命令 / 留档 | 结果 |
|---|---|---|
| 功能自检（P0 46 + P1 重复任务 89 + 命令面板 91） | `node tests/run-all.js` → `tests/out/last-run.json` | **226 / 226 通过，0 失败** |
| 打包版 exe 真实运行 | `node app/verify.js`（连 CDP 9222）→ `app/verify-result.json` | **51 / 51 通过**，逐项明细可复核 |
| 真实窗口渲染 | `app/verify-shot.png` | 干净空库界面、朱色「本地」角标、「空白工作簿」引导 |
| 渲染证据 | `tests/out/screenshots/*.png`（18 张） | 浅色 / 深色 / 840px / 560px / 冲突弹窗 / 收集箱 / 命令面板 / 重复规则面板 |
| 静态检查 | JS 语法 + DOM id/引用 | 67 个 id / 63 个引用，零缺失 |

`verify.js` 验的是**跑起来的软件本身**，不是代码看起来对：原生桥接管 FSA、启动即连磁盘、**空库启动不预置任何演示数据**、托盘与两个全局热键已注册、验收自建基线夹具并让 `tasks/` 真的生成 `.md`、写命令只改 frontmatter 而正文逐字不动、`Ctrl+Z` 连磁盘一起回退、隐藏后进程仍驻留、悬浮待办条创建与投影一致、点勾完成写盘、悬浮条输入进收集箱、验收任务自己走写通道清掉并恢复空库。透明无框窗口的 CDP 截屏在 Electron 45 有协议限制，悬浮条以 DOM 渲染断言代替截图。

## 5. 运行期写到项目外的路径（逐条登记）

| 路径 | 是什么 | 怎么收进项目内 |
|---|---|---|
| `desktop-memo/data/` | **当前默认数据目录**，给 agent 读的真实 md 库（空库） | 已在项目内，由 `.gitignore` 排除、不进仓库；托盘「切换数据目录…」可改 |
| `C:\Users\YSH\MemoDesk` | 早期默认目录，现仅留存 6 条演示数据，**未删除、可切回** | 同批演示数据副本另存 `app/.verify-backup/demo-cache-20261201/`；首次运行快照在 `app/.verify-backup/first-run-data` |
| `%APPDATA%\MemoDesk\config.json` | 窗口位置、置顶、开机自启、热键、数据目录 | Electron 标准 userData 位置，由 `app/main.js` 管理；开机自启默认 **关闭** |
| `%LOCALAPPDATA%\Temp\wb-edge-*` | 早期无头 Edge 截图用的临时 profile（可删） | 已改造：`tests/run-all.js` 把 profile 指到 `tests/out/edge-*`，不再写系统临时目录 |

早期散在 `%LOCALAPPDATA%\Temp` 的 7 个自检生成器原件已删除，副本在 `tests/`；临时备份已移入 `app/.verify-backup/round1`。v0.7 起默认数据目录已收进项目内；缓存复活的 6 条演示 md 收进 `app/.verify-backup/demo-cache-20261201/`，旧用户目录文件一个未删。**没有任何依赖或环境留在项目外。**

## 6. manifest.json 怎么用

`app/manifest.json` 由 `node app/gen-manifest.js` 生成，包含：

- `environment`：运行时版本、142 个顶层包数、173 条 lockfile 记录、系统级安装声明
- `downloads`：Electron zip 的 URL / 字节数 / 实测 SHA256 / 官方期望 SHA256 / 校验脚本 / 解压位置
- `artifacts`：44 个文件（源码、脚本、文档、图标、界面、exe、zip、测试与验收留档）的相对路径 + 字节数 + SHA256
- `verification`：自动读取 `tests/out/last-run.json` 与 `app/verify-result.json`，写入通过数与运行时间，不会残留手写过期数字
- `runtimePathsOutsideProject`、`reproduction`：路径登记、复现命令

改了任何文件后重跑一次即可看出差异；要核对 exe 是否被替换，比对 `app/dist/MemoDesk-win32-x64/MemoDesk.exe` 的 SHA256 即可。

## 7. 目录总览

```
desktop-memo/
├── .gitignore                  # 排除大二进制与运行期数据
├── .gitattributes              # 禁止换行转换，保证哈希跨机器可复核
├── index.html                  # 界面源文件（唯一真相，agent 也能读）
├── PLAN.md                     # 需求、功能逻辑、分期与验收
├── USAGE.md                    # 使用说明（简版）
├── PROVENANCE.md               # 本文件：环境与产物溯源
├── tests/                      # 全部自检脚本、结果、渲染证据
│   ├── collect.js / run-all.js
│   ├── gen-*.js                # 7 个自检/渲染页生成器
│   └── out/                    # last-run.json、screenshots/、edge-*/
└── app/                        # 桌面软件工程（所有依赖都在这里）
    ├── package.json / package-lock.json / .npmrc
    ├── main.js / preload.js / native-bridge.js / sync.js
    ├── widget.html              # 悬浮待办条（无框置顶小窗：今天待办 + 一键完成 + 快速记一笔）
    ├── start.js / stop.js / setup-electron.js / make_icon.py / verify.js
    ├── index.html              # 由 sync.js 生成的桌面界面
    ├── assets/                 # icon.png / icon.ico
    ├── node_modules/           # npm 依赖（含 Electron 运行时）
    ├── .electron-zip/          # Electron 官方二进制 + 校验依据
    ├── .verify-backup/         # 验收数据留痕
    ├── manifest.json           # 机器可核对的产物清单
    ├── gen-manifest.js         # 重算清单
    ├── verify.js               # 打包版 exe 真实运行验收
    ├── verify-result.json      # 验收逐项结果留档（51 项）
    ├── verify-shot.png         # 真实窗口截图
    └── dist/MemoDesk-win32-x64/MemoDesk.exe   ← 双击运行
```

## 8. Git 仓库里放什么

`.gitignore` 把体积大或含个人数据的部分挡在仓库外，仓库本体约 **3.4 MB / 70 余个文件**：

| 不入库 | 原因 | 怎么复现 / 校验 |
|---|---|---|
| `app/node_modules/`（401 MB） | 依赖可由锁文件重装 | `cd app && npm ci` |
| `app/dist/`（358 MB，含 250 MB exe） | 超 GitHub 单文件 100 MB 上限 | `npm run dist` 离线打包；exe 的 SHA256 在 `manifest.json` |
| `app/.electron-zip/`（152 MB） | 官方二进制，体积大 | `PROVENANCE.md` 第 2 节记录下载 URL 与官方期望校验值 |
| `app/.verify-backup/`、`data/`、`tests/out/edge-*` | 含个人 md 快照 / 浏览器临时 profile | 只是留痕，不参与运行 |
| `tests/out/wb-*.html` | 自检页可由生成器重建 | `node tests/run-all.js` |

**二进制不进仓库不会破坏溯源**：`app/manifest.json` 已登记 exe、zip、图标、界面等全部产物的 SHA256 与字节数，制品放在 Release / 制品库 / 本地都能逐项核对。`.gitattributes` 用 `* -text` 禁止 Git 做 CRLF 转换，保证 clone 出来的文件与本机逐字节一致，重跑 `node app/gen-manifest.js` 得到的哈希与仓库记录完全吻合。

目标仓库：`https://github.com/Davidysh/memo-desk.git`（GitHub，分支 `main`）。仓库只保存源码与文档；推送凭据由本机凭据管理器提供，**不写入任何项目文件**。
