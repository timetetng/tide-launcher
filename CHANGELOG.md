# 更新记录

## 未发布 — 后端自动安装、内置下载与壁纸包（2026-12-23）

- 游戏本体下载：未检测到游戏本体（目录为空或没有 `Wuthering Waves.exe`）时，主界面启动按钮变为「下载游戏」，选择服务器与画质档位后执行 `ww download <server> <tier>`。向导里也允许选择空目录作为下载目标。
- 画质档位切换：左栏「当前在航」的档位变成按钮，点开读取 `ww resource` 菜单数据，列出 SD/HD/UHD 的状态（当前/已安装/未安装）、版本与占用大小，选择后执行 `ww resource <tier>`。
- 官方壁纸包进 UI：左下壁纸胶囊新增拉取入口，把官方壁纸下载到 `%LOCALAPPDATA%\WwLauncher\wallpapers`（逐个校验大小和 SHA-256），带进度，下载完立刻替换轮播壁纸，也可一键删除。
- 后端面板：右上角「已连接 ww-manager」改为可点按钮，打开后查看当前/最新版本与安装来源，可手动「检查更新」、更新到新版，或用 GitHub 按钮打开上游仓库；有新版本时角标带红点。
- 预下载/更新入口移到主界面启动按钮左侧，点开是小菜单（后台预下载 / 立即下载 / 稍后提醒），不再占用左栏提醒面板。
- 新增 Tauri 命令：`tier_status`、`run_tier_switch`、`run_game_download`、`wallpaper_status`、`wallpaper_fetch`、`wallpaper_remove`；`system_action` 支持 `github`。

## 未发布 — 后端自动安装与首次向导（2026-12-23）

- 首次运行向导：检测到没有 ww-manager 后端或没配置游戏目录时，启动后弹出「初始化启动台」。
  - 一键安装 ww-manager：下载官方 uv 发布包到 `%LOCALAPPDATA%\WwLauncher\backend\uv`，再用 `uv tool install ww-manager --python 3.13` 把 ww-manager、托管 Python 3.13 和其它依赖装进启动器自己的 `backend` 目录（`tools/`、`bin/`、`python/`），并自动写入 `WwExe=`。
  - 选择游戏目录：调用 Windows 文件夹选择框，自动识别 `Wuthering Waves.exe`（也支持选外层目录），校验后写入 `GameDir=` / `GameExe=`。
- 后端版本更新：启动时通过已安装的 ww-manager Python 查询 PyPI 最新版本；有新版时标题栏显示「更新 ww-manager x.y.z」，点击后走 `uv tool upgrade ww-manager`（自己安装的 uv tool 安装用本机 uv，其余非 uv 安装仍提示手动 `ww update`）。
- 新增 Tauri 命令：`backend_info`、`backend_install`、`backend_update`、`pick_game_dir`、`set_game_dir`；`config.ini` 写入统一为保留原有注释/BOM/换行的 `save_launcher_values`。

## 上线后文档补充 — 2026-12-23

- 新增 [新用户后端安装与连接指南](docs/BACKEND-SETUP.md)：明确公开 exe 不含 `ww-manager` 后端与 Python 环境，列出上游安装命令、默认 `ww.exe` / `python.exe` 路径、`%LOCALAPPDATA%\WwLauncher\config.ini` 示例和只读排查步骤。
- README 顶部与真实功能要求处增加显著说明，避免用户误以为只下载 exe 就自动连接后端。只补文档，不改变 v0.7.0 程序与已发布附件。

## 0.7.0 — 2026-12-22（功能基线） / 2026-12-23（开源整理）

### 致谢与分工

- 核心后端 [`ww-manager`](https://github.com/timetetng/wutheringwaves-cli-manager) 由本项目作者的朋友 **timetetng** 独立开发并维护，采用 MIT；本项目提供桌面界面、编排、桥接与体验整合，后端业务能力归属上游。

### 开源版新增

- 建立独立的干净 Git 仓库，只纳入可公开再分发的原创源码与文档，原个人工作目录、实测记录、exe 和桌面程序保持不变。
- 新增三张原创抽象背景「夜潮 / 翠潮 / 余晖」，带独立配色和轮换；代码生成全新品牌图标与 favicon，代替原先的 Q 版角色头像。
- 可选脚本 `scripts/fetch_wallpapers.py`：按官方公开地址下载壁纸到本机、校验大小和 SHA-256，生成本地配色目录；下载结果不进入 Git。
- 新增 **MIT License** 于本项目原创代码、文档与原创美术，允许使用、修改、分发与商用，须保留版权与许可声明。上游 ww-manager 也采用 MIT，第三方依赖保留各自原有许可。
- 新增上游 ww-manager 许可、第三方依赖声明、素材与商标范围、贡献与安全说明、默认素材离线自检及 GitHub Actions 工作流。

### 功能基线（与个人版 v0.7.0 相同的业务源码）

- 「潮汐驾驶台」全幅背景、顶部壁纸胶囊、左下航迹、右下舵与工具弹层；工具对话框、确认框、状态机保留真实业务。
- 上游提醒、增量下载进度与速度、进入游戏时暂停并保留断点、重启续传 / 暂不 / 丢弃；只读更新计划快照与确认后应用。
- 三服读取与切换启动、国际服缓存策略、校验修复、磁盘清理、工具设置、手动处理更新、强制结束游戏确认、日志与无障碍适配。

真实的 `ww-manager` 集成仍需自行安装上游工具和游戏；开源仓库本身不分发游戏、官方美术或已签名的安装包。
