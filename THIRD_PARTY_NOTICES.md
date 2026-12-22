# Third-party notices / 第三方声明

本项目原创部分采用 [MIT License](LICENSE)，允许使用、修改和商用；该许可不是对下列第三方软件、名称或素材的重新授权。这里列的是构建或运行时直接使用的组件；间接依赖的精确版本记录在两个锁文件中。

**许可边界**：本项目作者有权许可的原创代码、文档、默认背景和自绘图标采用 MIT；上游 `ww-manager`（也是 MIT）及第三方组件保留各自的版权与许可证。分发包含多份作品的完整程序时，需要同时保留本项目和第三方的版权、许可声明。

## ww-manager

- 作者与维护者：**timetetng**（本项目作者的朋友，独立开发并维护上游后端）
- 项目：[timetetng/wutheringwaves-cli-manager](https://github.com/timetetng/wutheringwaves-cli-manager)
- 许可证：MIT，Copyright (c) 2025 timetetng
- 许可证全文：[licenses/ww-manager-LICENSE.txt](licenses/ww-manager-LICENSE.txt)

**后端的核心能力来自朋友 timetetng 的独立项目 `ww-manager`。** 潮汐启动台是第三方桌面界面，通过使用者自行安装的 `ww-manager` Python 包及其命令行完成状态读取、切服、更新等操作；下载、校验、清理、更新提醒等业务逻辑不是本项目重写或发明的。上游版权与 MIT 许可条款保留在 [licenses/ww-manager-LICENSE.txt](licenses/ww-manager-LICENSE.txt)。

上游发行包不包含在本仓库中，需另行安装并遵守其许可证。`src-tauri/resources/` 下的 Python 桥接脚本是本项目编写的桌面集成代码，作为本项目原创部分适用 MIT；它们调用的 `ww-manager` 是朋友 timetetng 的独立 MIT 项目，其代码、接口归属与 MIT 许可原文均保留。不要把桥接脚本当作 `ww-manager` 发行版的一部分，也不要把本项目写成上游的官方桌面客户端。上游接口变化可能导致桥接失效，本项目与上游作者是朋友间的技术合作与致谢关系，不代表任何公司或游戏官方的隶属、合作或背书。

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
| windows-sys | 0.61.2 | MIT OR Apache-2.0 |

完整传递依赖见 [src-tauri/Cargo.lock](src-tauri/Cargo.lock)。Rust 工具链、WebView2 Runtime、Windows SDK 和 Visual Studio Build Tools 由使用者本机环境或微软分发，不属于本项目产物。公开二进制发布前请把实际链接到的依赖许可证文本一并整理归档。

## 游戏与美术

《鸣潮》及相关名称、官方美术不属于本仓库的 MIT 内容。《鸣潮》等名称、商标和游戏美术归其权利人所有。详见 [ASSET_POLICY.md](ASSET_POLICY.md)。
