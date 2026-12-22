# 开发、构建与部署

## 运行与开发

需要 Git、Node.js 22.12+、pnpm 10、Rust 1.90+，以及 [Tauri 前置环境](https://v2.tauri.app/start/prerequisites/)：macOS Xcode 命令行工具；Windows C++ 构建工具和 WebView2。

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

本地启动或重启验收前，先正常退出上次启动的 GitGT/GitGT Dev 与相关本地预览服务，再运行清理命令并构建当前源码。

```sh
rtk proxy pnpm clean:generated
rtk proxy pnpm app:build:dev -- --bundles app
```

`clean:generated` 只清理仓库自有的 `dist/`、`site-dist/`、`site/.generated/` 和原生默认、目标架构及开发目标目录中的 `debug/bundle/`、`release/bundle/`，覆盖旧 `.app`、DMG、NSIS 安装包及本地官网下载 ZIP。它跳过符号链接，保留编译缓存、源码、手工保存的 `artifacts/`、发布历史和用户数据，不递归扫描 Cargo 的依赖或增量目录。自定义 `CARGO_TARGET_DIR` 下的产物由相应构建者管理。

`app:dev` 使用独立开发身份；`app:build:dev` 禁止生成更新归档。测试使用系统临时目录或隔离仓库，并在完成或失败时清理；成功创建的手动验收镜像由验收者按 [Git 验收说明](../changes/git-acceptance.md) 删除。正式发布工作流保留本次必要的签名包及校验文件。官网本地验收 ZIP 仅在 `.generated/dev` 下，正式构建使用独立 `.generated/build` 目录。

## 构建与产物

```sh
rtk proxy pnpm app:build -- --bundles app,dmg                       # 当前 Mac
rtk proxy pnpm app:build -- --target universal-apple-darwin --bundles app,dmg
rtk proxy pnpm app:build -- --bundles nsis                          # 在 Windows 执行
rtk proxy pnpm app:build:dev -- --bundles app                       # 优化的开发包
rtk proxy pnpm site:build                                         # 官网
```

macOS Universal 需要 `aarch64-apple-darwin` 和 `x86_64-apple-darwin` Rust targets。生产包生成位置：

| 目标            | 产物目录                                                                     |
| --------------- | ---------------------------------------------------------------------------- |
| macOS 当前架构  | `src-tauri/target/release/bundle/macos/` 与 `bundle/dmg/`                    |
| macOS Universal | `src-tauri/target/universal-apple-darwin/release/bundle/`                    |
| Windows x64     | `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`（指定目标时） |
| 官网            | `site-dist/`                                                                 |

官网截图、文档、下载包和开发缓存不会进入桌面前端。安装包、界面和签名升级必须在对应系统验收；源码检查不能替代。最新结果见 [验收记录](verification.md)。

## 版本发布与更新

只有推送 `vX.Y.Z` 标签触发两端打包和发版；分支、PR、定时或手动执行不发包。推送 main 通过 Vercel Git 集成部署官网，bot 只回写已发布日志和快照，不改版本或标签。

1. 维护 `changes/unreleased.md`，运行 `rtk proxy pnpm release:prepare X.Y.Z` 同步版本与发布说明。
2. 运行 `rtk proxy pnpm verify`，审阅后提交并推送 main。
3. 推送已审阅的 `vX.Y.Z` 标签。
4. Actions 共用前端与脚本检查，两端保留 Rust 检查并分别构建 macOS Universal、Windows x64 NSIS；两端齐全且更新签名验证成功后，才公开 Release。
5. 同一任务自动核验公开下载、更新清单、校验和及中英文日志。GitHub Actions bot 自动回写日志与官网快照，下次发布自动恢复已有公开历史，无需手动提交归档。

更新密钥在项目外生成并安全备份。`GITGT_UPDATER_PUBLIC_KEY` 是公钥，`TAURI_SIGNING_PRIVATE_KEY` 是私钥，可选密码使用 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`；后两者只能放入 Actions Secrets。更新签名与 Apple Developer ID、Windows Authenticode 证书是两套独立配置。当前生产配置已接入公钥；开发版不初始化更新器。

正式更新源：`https://github.com/biugle/gitgt/releases/latest/download/latest.json`。首个 Release 发布前没有可下载更新；手动检查不会安装。下载并验签后，版本号右侧显示安装按钮。完整步骤、证书选项与失败恢复见 [发布文档](releases.md)。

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

官网通过公开下载清单读取最新正式版，发布标签后无需另行部署或提交快照；Vercel 构建自动生成可信兜底快照，网络异常时保留兜底。尚无 Release 时显示未发布状态，不编造下载地址。截图浅色、深色分上下两行，交互、后台或减少动态效果时暂停运动。详见 [官网文档](website.md)。

## 开发原则

AI 工具的共享入口、可选 UI 评审、本地 Knip 报告和发布 skills 见
[AI 开发工作流](ai-workflow.md)。这些工具按用户触发在本地执行，不增加 Actions 时长。
维护 skills 后运行 `rtk proxy pnpm skills:sync` 和 `rtk proxy pnpm skills:check`。

[架构](architecture.md) · [Git 行为](git.md) · [设计规范](../DESIGN.md) · [性能边界](performance.md) · [配置](settings.md) · [代码规范](code-standards.md)

按需读取、取消过期请求、限制历史/差异/进程输出；只在活动且前台的项目按配置刷新，默认间隔 180 秒。回收不会取消写操作。关闭标签不删除工作树，破坏性操作明确确认。除 Windows F11 全屏外没有应用快捷键；生产构建不发送遥测，开发人员仅在明确配置 `VITE_ERROR_BEACON` 时发送错误诊断。应用不使用远程字体或隐藏 WebView 服务，并保留系统编辑和选择操作。

第三方来源及必要版权记录见 [NOTICE.md](../NOTICE.md)，使用 [MIT](../LICENSE)。

For a local production-identity acceptance app with a configured updater public key, build only the
application and disable updater archive generation in a temporary CLI overlay:

```sh
rtk proxy pnpm app:build -- --bundles app --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

This does not rewrite product configuration or disable the runtime updater. Release CI keeps updater
archives enabled and signs them with its secrets. Preserve the current native app while cleaning
obsolete local archives and frontend/site outputs.
