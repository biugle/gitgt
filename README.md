# GitGT

GitGT 是轻量的跨平台 Git 图形客户端。一个窗口管理多个仓库和 Worktree，让查看历史、暂存更改、提交代码与处理冲突保持清晰。

使用系统 WebView 和已安装的 Git，不捆绑浏览器、编辑器或 AI 服务。Git 页面按需加载，长列表虚拟滚动，离开项目后释放历史、差异和图片等重数据。Git 写操作保留原有校验与锁保护，不因页面回收而中断。

项目仓库：[biugle/gitgt](https://github.com/biugle/gitgt)。官网由 Vercel 部署，下载与更新来自正式 GitHub Releases。

## 主要功能

- **多仓库工作区**：欢迎页显示最近项目；分组与项目分别占一行，可拖动排序、跨组移动、固定左侧、滚动和独立窗口打开。
- **分支与历史**：提交图三种密度，按分支、远端来源、时间、标签和提交信息筛选；常用搜索、分支定位和 ahead/behind 状态。所有分支保留可识别的标签，完整名称可悬停查看。
- **暂存与提交**：独立的已暂存、未暂存区域，各自支持列表/目录树、多选、全选、批量操作及按行暂存。支持合并上一次提交、跳过检查、Signed-off-by 与 OpenPGP/SSH 签名。
- **差异与冲突**：并排或合并差异、图片/SVG 前后预览、内容与路径复制。冲突块显示当前/传入两侧，保留其他正常增删；支持逐块处理或处理剩余冲突。
- **日常 Git 操作**：Fetch、Pull、Push、分支、标签、贮藏、Merge、Rebase、Cherry-pick、Reset、子模块、子树，以及在当前项目执行的自定义 Actions。
- **按需工作流工具**：跟随重命名的单文件历史、手动标记冲突已解决、可恢复的 Git-flow 向导和 macOS Quick Look。Git LFS 为可选系统扩展，支持初始化、跟踪、获取、拉取、推送、还原和验证后清理；软件不会自动安装或开启。
- **Worktree**：从指定起点创建新分支，或使用未被占用的本地分支；自动建议名称与目录。关闭标签保留工作树，重新打开、修复登记和删除各有明确边界。
- **外观与迁移**：默认跟随系统的浅色/深色主题，21 套本地配色；界面和差异字体分别设置，八种语言，共享的语言入口。导入导出偏好，可选包含通用 Git 配置，排除身份、SSH、凭据与脚本。
- **签名更新**：启动检查、版本号更新提示、下载和验签；安装前等待配置保存及 Git 操作完成，再重启。

演示截图仅使用虚构的 Demo 仓库，不包含真实项目或身份信息。

![浅色历史界面](site/public/screenshots/history-light.webp)
![深色文件状态界面](site/public/screenshots/commit-dark.webp)

## 运行与开发

需要 Git、Node.js 22.12+、pnpm 10、Rust 1.90+，以及 [Tauri 前置环境](https://v2.tauri.app/start/prerequisites/)：macOS Xcode 命令行工具；Windows C++ 构建工具和 WebView2；Linux WebKitGTK 4.1 及桌面构建库。

```sh
rtk proxy pnpm install --frozen-lockfile
rtk proxy pnpm dev        # 浏览器预览：http://127.0.0.1:1430
rtk proxy pnpm app:dev    # 原生 GitGT Dev
rtk proxy pnpm site:dev   # 官网预览：http://127.0.0.1:1432
rtk proxy pnpm verify     # 完整源码检查，顺序执行
```

浏览器预览不能操作真实仓库。应用使用系统 Git CLI；凭据与 SSH 解锁仍由系统 Git、凭据管理器和代理管理。

| 构建 | 名称 / Bundle ID                            | 输出与配置                                                         |
| ---- | ------------------------------------------- | ------------------------------------------------------------------ |
| 生产 | GitGT / `dev.gitgt.desktop`                 | 正式配置目录；默认 `src-tauri/target/`                             |
| 开发 | GitGT Dev / `dev.gitgt.desktop.development` | 独立配置与 WebView 缓存；`src-tauri/target/development/`；禁用更新 |

`pnpm app:dev` 自动使用开发身份；优化后的开发包使用 `pnpm app:build:dev`。两者可以同时运行，单实例范围和前端存储相互独立。实际选中的 Git 仓库和系统 Git 配置仍然共享，不会复制身份或绕过 Git 锁；开发测试应使用独立仓库。

## 构建与产物

```sh
rtk proxy pnpm app:build -- --bundles app,dmg                       # 当前 Mac
rtk proxy pnpm app:build -- --target universal-apple-darwin --bundles app,dmg
rtk proxy pnpm app:build -- --bundles nsis                          # 在 Windows 执行
rtk proxy pnpm app:build -- --bundles appimage,deb                  # 在 Linux 执行
rtk proxy pnpm app:build:dev -- --bundles app                       # 优化的开发包
rtk proxy pnpm site:build                                         # 官网
```

macOS Universal 需要 `aarch64-apple-darwin` 和 `x86_64-apple-darwin` Rust targets。生产包生成位置：

| 目标            | 产物目录                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------ |
| macOS 当前架构  | `src-tauri/target/release/bundle/macos/` 与 `bundle/dmg/`                                  |
| macOS Universal | `src-tauri/target/universal-apple-darwin/release/bundle/`                                  |
| Windows x64     | `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`（指定目标时）               |
| Linux x64       | `src-tauri/target/x86_64-unknown-linux-gnu/release/bundle/appimage/`、`deb/`（指定目标时） |
| 官网            | `site-dist/`                                                                               |

官网截图、文档、下载包和开发缓存不会进入桌面前端。安装包、界面和签名升级必须在对应系统验收；源码检查不能替代。最新结果见 [验收记录](docs/verification.md)。

## 版本发布与更新

只有推送 `vX.Y.Z` 标签触发三端打包和发版；分支、PR、定时或手动执行不发包。推送 main 通过 Vercel Git 集成部署官网，没有自动版本回写提交。

1. 维护 `changes/unreleased.md`，运行 `rtk proxy pnpm release:prepare X.Y.Z` 同步版本与发布说明。
2. 运行 `rtk proxy pnpm verify`，审阅后提交并推送 main。
3. 推送已审阅的 `vX.Y.Z` 标签。
4. Actions 构建 macOS Universal、Windows x64 NSIS、Linux x64 AppImage/deb；三端齐全且更新签名验证成功后，才公开 Release。

更新密钥在项目外生成并安全备份。`GITGT_UPDATER_PUBLIC_KEY` 是公钥，`TAURI_SIGNING_PRIVATE_KEY` 是私钥，可选密码使用 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`；后两者只能放入 Actions Secrets。更新签名与 Apple Developer ID、Windows Authenticode 证书是两套独立配置。当前生产配置已接入公钥；开发版不初始化更新器。

正式更新源：`https://github.com/biugle/gitgt/releases/latest/download/latest.json`。首个 Release 发布前没有可下载更新；手动检查不会安装。下载并验签后，版本号右侧显示安装按钮。完整步骤、证书选项与失败恢复见 [发布文档](docs/releases.md)。

## Vercel 官网部署

Vercel 导入 `biugle/gitgt`，使用 Git 集成，并设置：

| 配置              | 值                               |
| ----------------- | -------------------------------- |
| Root Directory    | 仓库根目录，留空；不要选 `site/` |
| Framework Preset  | Other                            |
| Node.js           | 22.x                             |
| Production Branch | main                             |
| Install Command   | `pnpm install --frozen-lockfile` |
| Build Command     | `pnpm site:build`                |
| Output Directory  | `site-dist`                      |

`vercel.json` 已配置命令和仅 main 部署规则。域名在 Vercel 中绑定；确定后把完整 HTTPS 地址写入 `site/site.config.json.url`，再推送 main 生成 sitemap/robots。无需 Vercel Token 或 GitHub Pages。

官网访问时读取最新正式 Release，发布标签后无需另行部署；网络异常时使用已有可信下载快照。尚无 Release 时显示未发布状态，不编造下载地址。截图浅色、深色分上下两行，交互、后台或减少动态效果时暂停运动。详见 [官网文档](docs/website.md)。

## 开发原则

[架构](docs/architecture.md) · [Git 行为](docs/git.md) · [设计规范](DESIGN.md) · [性能边界](docs/performance.md) · [配置](docs/settings.md) · [代码规范](docs/code-standards.md)

按需读取、取消过期请求、限制历史/差异/进程输出；只在活动且前台的项目按配置刷新，默认间隔 180 秒。回收不会取消写操作。关闭标签不删除工作树，破坏性操作明确确认。没有应用快捷键、遥测、远程字体或隐藏 WebView 服务；保留系统编辑和选择操作。

第三方来源及必要版权记录见 [NOTICE.md](NOTICE.md)，使用 [MIT](LICENSE)。
