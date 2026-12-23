# Third-party notices / 第三方声明

本项目原创部分采用 [MIT License](LICENSE)，允许使用、修改和商用；该许可不是对下列第三方软件、上游资源、名称或素材的重新授权。这里列的是构建或运行时直接使用的组件；间接依赖的精确版本记录在两个锁文件中。

**许可边界**：本项目作者有权许可的原创代码、文档、默认背景和自绘图标采用 MIT；上游 `ww-manager`（也是 MIT）、第三方组件及标题栏中的官方字标保留各自的权利与许可。分发包含多份作品的完整程序时，需要同时保留本项目和第三方的版权、许可声明。

## ww-manager

- 作者与维护者：**timetetng**（本项目作者的朋友，独立开发并维护上游后端）
- 项目：[timetetng/wutheringwaves-cli-manager](https://github.com/timetetng/wutheringwaves-cli-manager)
- 许可证：MIT，Copyright (c) 2025 timetetng
- 许可证全文：[licenses/ww-manager-LICENSE.txt](licenses/ww-manager-LICENSE.txt)

**后端的核心能力来自朋友 timetetng 的独立项目 `ww-manager`。** 潮汐启动台是第三方桌面界面，通过使用者自行安装的 `ww-manager` Python 包及其命令行完成状态读取、切服、更新等操作；下载、校验、清理、更新提醒等业务逻辑不是本项目重写或发明的。上游版权与 MIT 许可条款保留在 [licenses/ww-manager-LICENSE.txt](licenses/ww-manager-LICENSE.txt)。

上游发行包不包含在本仓库中，需由使用者另行安装（或用 0.8.0 新增的首次运行向导在本机按需下载，下载前会得到用户确认）并遵守其许可证。`src-tauri/resources/` 下的 Python 桥接脚本是本项目编写的桌面集成代码，作为本项目原创部分适用 MIT；它们调用的 `ww-manager` 是朋友 timetetng 的独立 MIT 项目，其代码、接口归属与 MIT 许可原文均保留。不要把桥接脚本当作 `ww-manager` 发行版的一部分，也不要把本项目写成上游的官方桌面客户端。上游接口变化可能导致桥接失效，本项目与上游作者是朋友间的技术合作与致谢关系，不代表任何公司或游戏官方的隶属、合作或背书。

## uv 与托管 Python（按需下载，不随包分发）

- 组件：[astral-sh/uv](https://github.com/astral-sh/uv)（Apache-2.0 OR MIT）
- 用途：0.8.0 的「一键安装 ww-manager」在你确认后从 uv 官方 GitHub 发布页下载 Windows 发布包到 `%LOCALAPPDATA%\WwLauncher\backend\uv`，再由它安装 `ww-manager` 并下载托管 Python 3.13；「更新到 …」在由启动器安装的副本上同样使用这套 uv。
- 边界：uv、托管 Python 及 ww-manager 的发行文件都不在源码仓库或公开 exe 里，而在使用本机按需获取，分别适用其自身许可证与版权声明。本项目不为其提供担保；完整条款请以各自发行包为准。

## 《鸣潮》官方字标（不属于 MIT）

- 文件：`src/assets/brand/wuthering-waves-logo.png`（304×199 PNG，6.9 KB），由朋友 **timetetng** 在 PR #1 中添加，显示在启动器标题栏左上角，用于让使用者识别所启动的游戏。
- 权利归属：这是《鸣潮 / WUTHERING WAVES》的官方字标，不是本项目自绘图标或原创美术；著作权与商标权归库洛游戏及其相应权利人所有，**不属于本项目的 MIT 许可范围**。
- 分发范围：公开的 Windows 源码与 `win64.exe` / `win64.zip` 包含这张官方字标；官方壁纸、角色立绘与旧 Q 版头像仍不随包，官方壁纸只在用户确认后下载到个人本机。详见 [ASSET_POLICY.md](ASSET_POLICY.md)。
- 本项目是非官方社区作品，与库洛游戏没有隶属、合作、赞助或背书关系；保留该字标仅为指代游戏，不代表官方认可或已获得再分发授权。若权利人提出要求，可移除该图片与标题栏引用而不影响其他功能。

## JavaScript / TypeScript

下表来自本版本使用的依赖清单与 `node_modules` 元数据。版本以 [pnpm-lock.yaml](pnpm-lock.yaml) 为准。

| 组件 | 版本 | 许可证 |
|---|---|---|
| @tauri-apps/api | 2.13.0 | Apache-2.0 OR MIT |
| lucide-react | 0.525.0 | ISC |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| @tauri-apps/cli | 2.13.1 | Apache-2.0 OR MIT |
| @types/react | 19.3.4 | MIT |
| @types/react-dom | 19.3.0 | MIT |
| @vitejs/plugin-react | 5.2.0 | MIT |
| axe-core | 4.14.1 | MPL-2.0 |
| playwright-core | 1.66.0 | Apache-2.0 |
| typescript | 5.9.3 | Apache-2.0 |
| vite | 7.3.8 | MIT |

`lucide-react` 的图标通过其组件在界面中使用；应用图标、品牌星芒及背景图并非其素材。`axe-core`、`playwright-core` 等只用于开发、验证；安装依赖时其完整许可证文件随各自的包提供。若重新分发打包后的安装程序，应一并附上所有随包组件的许可证文本。

## Rust crates

| 直接依赖 | 版本（本版本 Cargo.lock） | 许可证 |
|---|---|---|
| tauri | 2.13.1 | Apache-2.0 OR MIT |
| tauri-build | 2.8.1 | Apache-2.0 OR MIT |
| serde | 1.0.230 | MIT OR Apache-2.0 |
| serde_json | 1.0.157 | MIT OR Apache-2.0 |
| sha2 | 0.11.3 | MIT OR Apache-2.0 |
| image | 0.25.10 | MIT OR Apache-2.0 |
| windows-sys | 0.61.2 | MIT OR Apache-2.0 |

完整传递依赖见 [src-tauri/Cargo.lock](src-tauri/Cargo.lock)。Rust 工具链、WebView2 Runtime、Windows SDK 和 Visual Studio Build Tools 由使用者本机环境或微软分发，不属于本项目产物。公开二进制发布前请把实际链接到的依赖许可证文本一并整理归档。

## 游戏与美术

《鸣潮》及相关名称、官方美术不属于本仓库的 MIT 内容。《鸣潮》等名称、商标和游戏美术归其权利人所有。详见 [ASSET_POLICY.md](ASSET_POLICY.md)。
