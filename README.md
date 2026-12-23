# 潮汐启动台 · Tide Launcher

一个用 **React + TypeScript + Tauri 2 + Rust** 写的非官方《鸣潮》Windows 桌面启动器。它把 `ww-manager` 的命令行能力做成了一套可交互的界面：潮汐驾驶台会随壁纸改变颜色，启动、切服、更新续传、暂停与校验都有真实的状态和日志。

> 非官方社区项目，与库洛游戏没有任何隶属、合作或背书关系。“鸣潮”等名称和游戏美术归其权利人所有。

> **特别致谢后端作者**：真正负责游戏管理的后端工具 [`ww-manager`](https://github.com/timetetng/wutheringwaves-cli-manager) 由本项目作者的朋友 **timetetng** 独立开发并维护。启动、切换、下载校验、更新计划、清理等核心能力来自他的工作；本仓库做的是桌面界面、状态编排、桥接与体验整合，不把上游后端说成本项目的原创。

> **许可证**：本项目原创代码、文档、默认背景与自绘图标采用 [MIT License](LICENSE)，允许使用、修改、分发和商用，只需保留版权与许可声明。朋友 timetetng 的 `ww-manager` 以及第三方依赖也是各自的开源许可，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

> **标题栏官方字标说明**：标题栏中的《鸣潮 / WUTHERING WAVES》字标图片 `src/assets/brand/wuthering-waves-logo.png` 由朋友 timetetng 在 PR #1 中添加，用来指代所启动的游戏。它不是本项目自绘的原创图标，**不属于 MIT 许可范围**；字标的著作权与商标权归库洛游戏及相应权利人。本项目是非官方社区作品，与库洛没有隶属、合作、赞助或背书关系；若权利人提出要求，可移除该图片而不影响其他功能。详见 [ASSET_POLICY.md](ASSET_POLICY.md)。

> **新用户请先看后端安装**：Release 里的 exe **不包含 `ww-manager` 后端、Python 环境或游戏**，不是下载后双击即可使用全部真实功能的完整安装器。启动台首次运行时会弹出「初始化启动台」向导，可一键把 ww-manager 下载安装到启动器自己的 `backend` 目录，并通过文件夹选择框配置游戏目录；也可以按 [后端安装与连接指南](docs/BACKEND-SETUP.md) 手动安装 [timetetng/wutheringwaves-cli-manager](https://github.com/timetetng/wutheringwaves-cli-manager) 并配置 `%LOCALAPPDATA%\WwLauncher\config.ini`。

![开源版默认外观：夜潮壁纸、潮汐驾驶台与原创图标](docs/screenshots/default-night.png)

<sub>上图是**开源版**在浏览器演示模式下的实际画面，使用仓库自带的原创背景「夜潮」。浏览器模式只展示交互与模拟数据；安装为 Tauri 桌面程序并配置好 `ww-manager` 后才会调用真实功能。</sub>

## 它能做什么

- **三服航点**：读取官服 / B 服 / 国际服的当前状态与官方最新版本，选择目标后启动、切换，或只切换不启动。
- **真实的启动保护**：游戏运行时拒绝冲突操作；遇到需要管理员权限的游戏可走标准 Windows UAC；工具卡住、游戏早退等情况有明确的状态和日志。
- **内置下载与档位切换**：没装游戏（或目录为空）时主界面直接提供「下载游戏」；点左栏画质档位可展开 SD/HD/UHD 列表并切换或下载（`ww download` / `ww resource`）。
- **后端与壁纸包管理**：点右上角 ww-manager 状态可看版本、检查/安装更新并跳转到上游 GitHub（有新版时带红点）；左下壁纸胶囊可拉取官方壁纸包到 `%LOCALAPPDATA%\WwLauncher\wallpapers`，带进度、下完即替换轮播并支持删除。
- **更新由你决定**：接收 `ww-manager` 的增量更新提醒；支持后台预下载、实时速度与进度、进入游戏时暂停并保留断点、重启后续传，以及确认后应用已下载的更新。
- **航迹仪表盘**：左下显示当前版本、画质档位、工具版本、提醒、续传与实时运行日志；成功日志会自动收起，错误会保留到你处理。
- **原创潮汐视觉**：全幅壁纸、玻璃质感控件、错峰动效，并让界面主色、面板和文字颜色跟随当前壁纸变化；减少动态效果、键盘焦点与对话框语义都做了适配。
- **三个真实维护工具**：校验修复、磁盘清理和工具设置。破坏性操作有二次确认，删除默认档位或卸载只剩的服务器时有更严格的警告与输入确认。
- **离线也好看**：开源版自带三张原创抽象背景「夜潮 / 翠潮 / 余晖」，随机顺序、每 15 秒轮换，整轮不重复，也可以手动暂停、上一张、下一张；还可以选择自己的本地图片目录或单张图片作为背景（原位引用、不改原图），并调整轮播间隔，或在每次打开随机、固定当前之间切换。

<details>
<summary>其余画面：原创「余晖」与「翠潮」主题（点击展开）</summary>

![原创余晖主题的演示界面](docs/screenshots/default-amber.png)
![原创翠潮主题的演示界面](docs/screenshots/default-jade.png)

</details>

## 开源版与个人使用版的区别

**功能代码全部开源，没有精简版。** 公开仓库不包含官方壁纸、Q 版角色头像或带这些素材的旧成品；唯一例外是标题栏中用于指代游戏的官方《鸣潮》字标（不属于 MIT，原因见 [ASSET_POLICY.md](ASSET_POLICY.md)）。

| | 公开源码 / 全新克隆 | 可选的本机官方壁纸包 |
|---|---|---|
| 启动、切服、更新、暂停续传、工具、主题算法 | 全部包含 | 相同 |
| 背景 | 仓库自带的三张原创场景 | 原 23 张官方壁纸，随机轮播与逐张主题 |
| 图标 | 代码生成的自绘图标 | 相同 |
| 图像文件在 Git 中 | 原创新增素材随 MIT 开源 | 下载到本机、被 `.gitignore` 忽略，不随仓库或 MIT 分发 |

想在自己电脑上恢复原来的 23 张壁纸，只需在克隆后运行一次下面的「可选壁纸包」命令；不需要改源码。官方美术的权利和许可不因放到本机而改变，请不要把下载结果提交或发布。

## 快速开始

### 环境

只预览网页界面需要 [Node.js](https://nodejs.org/)（建议 22 LTS 或更新）和 pnpm 11。若要编译桌面版，还需要 Rust stable（MSVC 工具链）、Visual Studio 的「使用 C++ 的桌面开发」工作负载，以及 Windows 上的 WebView2 Runtime。

```powershell
corepack enable
pnpm install --frozen-lockfile
```

### 先看浏览器演示

```powershell
pnpm dev
```

打开 <http://127.0.0.1:5173>。页面右上会明确显示「界面预览 · 模拟数据」，此时**不会**启动游戏、读写游戏目录或调用真实进程。独立预览在 `http://127.0.0.1:5173/design-preview/`，也是纯演示。

### 可选：下载官方壁纸到本机

```powershell
python scripts/fetch_wallpapers.py
```

也可以用 `pnpm wallpapers:fetch`。脚本只需要 Python 3.10+ 标准库和网络，按记录逐个下载到 `src/assets/wallpapers/`、校验字节数与 SHA-256，再生成仅本地使用的 `src/data/wallpapers.local.ts`。重启 `pnpm dev` 或重新构建后即使用 23 张壁纸；删除这两处本地生成内容就回到三张原创背景。已有下载文件时可用 `--from-dir <目录>` 从本机副本导入，`--check` 只校验。该路径服务于个人本机使用，**不是公开发布授权**。

### 编译 Windows 桌面程序

```powershell
pnpm tauri build --no-bundle
```

产物位于 `src-tauri/target/release/ww-launcher-tauri.exe`。这是未签名的直接可执行文件，Windows SmartScreen 可能提示未知发布者；没有自动更新器，也不公开提供带官方壁纸的成品。需要安装包格式可去掉 `--no-bundle` 让 Tauri 使用 `nsis`，或按你自己的发布策略调整 `src-tauri/tauri.conf.json`。

如果要公开发布自己编译的二进制，建议为 release 构建设置 `RUSTFLAGS` 的 `--remap-path-prefix`，把本机用户名对应的 Cargo 缓存路径与项目路径替换为不含个人信息的占位路径；否则 Rust 的报错位置字符串可能带有本机目录。发布前也应重新核对二进制内没有本机路径或意外打包的本地素材。

真实功能还需要在本机有 [ww-manager](https://github.com/timetetng/wutheringwaves-cli-manager) 以及正版游戏；首次运行向导可以一键下载安装后端并选择游戏目录，详细步骤（自动安装原理、手动安装命令、默认安装路径、`config.ini` 示例、只读排查）见 **[后端安装与连接指南](docs/BACKEND-SETUP.md)**。原个人版验证环境使用 `ww-manager 2.5.4`（`dev d5971430` 快照）；上游仍在演进，桥接依赖其内部接口，更新上游后请重新测试。**本项目不附带游戏本体、账号或上游安装器；启动器只下载官方 uv 发布包与 PyPI 上的 ww-manager。**

## 真实功能的安全边界

- 本项目不收集遥测、不需要账号密码，也没有绑定第三方分析 SDK。联网检查版本、更新提醒等通过本机 `ww-manager` 请求官方公开元数据；可选壁纸脚本只访问清单里的官方社区 CDN 地址。
- 启动游戏可能触发 Windows UAC；强制结束只允许白名单里的两个游戏进程映像并需要确认；清理、卸载、应用更新都可能改变或删除真实游戏辅助缓存，请先读懂确认框并保留备份。
- 前端只通过一组窄化的 Tauri IPC 命令访问后端；CSP 和 capabilities 已收紧，没有把任意 shell 或任意文件系统能力暴露给页面。它不是沙箱化的防恶意软件工具，请只从可信来源获取代码和构建产物。
- 本项目及贡献者不提供任何适用性保证。因使用本工具造成的存档、配置、下载或游戏安装损失，由使用者自行评估和承担。详细许可见 [LICENSE](LICENSE)。

## 项目导览

```text
src/                    React 界面、状态机、壁纸主题与演示适配器
  assets/default/       三张原创 SVG 默认背景
  api/tauri.ts          Tauri IPC 的薄封装
  components/           TideSurface、TideTransfer、ToolDialog 等界面
src-tauri/
  src/                  Rust 后端：状态、下载断点、更新计划、工具与进程保护
  resources/            与上游 ww-manager 交互的 Python 桥
  tauri.conf.json       窗口、CSP 与打包信息
scripts/
  fetch_wallpapers.py   可选的本地官方壁纸下载与校验
  generate_brand_icons.py  原创图标生成器
  verify_defaults.mjs   默认素材哈希与配色对比度自检
design-preview/         独立静态改版预览（复用主题函数与壁纸列表）
docs/screenshots/       开源版原创外观截图
```

本地检查：

```powershell
pnpm build
pnpm check
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked
```

`pnpm build` 会运行 TypeScript 检查并打包前端；`pnpm check` 不联网，核对三张原创背景的哈希、默认主题的文字对比度。最后一条运行 Rust 侧单元测试。完整桌面程序构建与 `ww-manager` 相关的原生集成测试需要 Windows 和相应环境；仓库的 GitHub Actions 工作流会在 Ubuntu 验证前端构建与默认素材，并在 Windows 验证无安装包的 Tauri 桌面构建。

## 参与、安全与致谢

欢迎提交问题和拉取请求，先看 [CONTRIBUTING.md](CONTRIBUTING.md)。发现可能被利用的安全问题，请按 [SECURITY.md](SECURITY.md) 私下报告，不要在公开 issue 里贴真实配置或令牌。

### 谁做了什么

- **后端 / 游戏管理引擎**：朋友 **timetetng** 提供的 [`ww-manager`](https://github.com/timetetng/wutheringwaves-cli-manager)（MIT）。真实下载、校验、切服、清理、配置与更新提醒的基础能力由上游实现；他为本项目提供了关键后端支持。
- **桌面整合与本项目原创部分**：潮汐驾驶台界面、状态机、Tauri 外壳、Python 桥接适配、原创默认美术与测试验证。桥接代码里的上游接口归属仍属于 timetetng，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- **第三方依赖与游戏素材**：见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [ASSET_POLICY.md](ASSET_POLICY.md)。版本变化见 [CHANGELOG.md](CHANGELOG.md)。

## License

本项目原创代码、文档、默认矢量场景及自绘图标采用 [MIT License](LICENSE)：允许任何人使用、复制、修改、合并、发布、再许可及销售副本，只需在副本或重要部分中保留版权声明和许可声明。软件按“现状”提供，不附带担保。许可证全文以 [LICENSE](LICENSE) 为准。

MIT 只覆盖本项目作者有权许可的原创内容，不会把官方游戏字标、壁纸、角色、商标或第三方代码一并授权。朋友 **timetetng** 的 `ww-manager` 独立采用 MIT，第三方依赖保留各自许可证。详细边界见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [ASSET_POLICY.md](ASSET_POLICY.md)。使用前请遵守所在地法律、GitHub 条款、游戏及上游工具的相关条款。
