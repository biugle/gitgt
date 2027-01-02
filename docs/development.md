# 开发、构建与部署

## 运行与开发

Linux x64 直接从官网获取 AppImage，也可在正式发布页下载 DEB。安装依赖后用 `pnpm app:build --bundles deb,appimage` 本地构建。校验与手动升级见[构建说明](releases.md#linux-packages)。

验收版与正式版使用不同的应用标识。macOS 清理按标识和应用文件名识别 Dev。Windows 打包的验收版使用独立的 `GitGT Dev.exe`，卸载前检查安装位置和产品名称，遇到同名异路径进程时停止。源码开发模式仍使用 Cargo 的默认程序名。Windows 更新临时文件仅由启用正式更新器的版本按安装器名称和目录内容清理。

需要 Git、Node.js 22.12+、pnpm 10、Rust 1.90+，以及 [Tauri 前置环境](https://v2.tauri.app/start/prerequisites/)：macOS Xcode 命令行工具；Windows C++ 构建工具和 WebView2；Linux x64 需要 WebKitGTK 4.1、GTK 3、AppIndicator 和 Secret Service。Ubuntu 的开发包见 [Linux 工作流](../.github/workflows/linux.yml)。

```sh
rtk proxy pnpm install --frozen-lockfile
rtk proxy pnpm dev        # 浏览器预览：http://127.0.0.1:1430
rtk proxy pnpm app:dev    # 原生 GitGT Dev
rtk proxy pnpm site:dev   # 官网预览：http://127.0.0.1:1432
rtk proxy pnpm verify:local # 完整源码检查，前后自动清理
```

浏览器预览不能操作真实仓库。应用使用系统 Git CLI，凭据与 SSH 解锁仍由系统 Git、凭据管理器和代理管理。

验证[本地 Agent](ai.md) 时使用原生 Dev。先核对应用和终端实际调用的 CLI 路径、版本与登录方式，再比较模型目录。Codex 支持用 `CODEX_CLI_PATH` 指向已有程序。Antigravity CLI 需要 `agy acp`，只检测到桌面应用不足以验收。分别核对 Gemini CLI 的 `gemini --acp`、DeepSeek Harness 的 `dsh --profile acp`、ZCode 的 `zcode app-server --stdio`、Pi 的 `pi --mode rpc`。协议模拟与真实账户测试分开记录。Windows 终端可用但应用未检测到的场景按[实机清单](windows-performance-checklist.md#agent-detection)记录。

Dev 与正式版隔离 GitGT 配置、缓存和会话，但仍能访问同一仓库和本机工具。变更测试使用临时仓库、隔离的 Agent 配置或模拟服务。验证本地刷新时，在测试项目关闭「刷新时获取所有远端」或只配置临时远端。

| 构建 | 名称 / Bundle ID                            | 输出与配置                                                         |
| ---- | ------------------------------------------- | ------------------------------------------------------------------ |
| 生产 | GitGT / `dev.gitgt.desktop`                 | 正式配置目录；默认 `src-tauri/target/`                             |
| 开发 | GitGT Dev / `dev.gitgt.desktop.development` | 独立配置与 WebView 缓存；`src-tauri/target/development/`；禁用更新 |

`pnpm app:dev` 自动使用开发身份；优化后的开发包使用 `pnpm app:build:dev`。生产版与开发版可以同时运行，单实例范围和前端存储相互独立。实际选中的 Git 仓库和系统 Git 配置仍然共享，不会复制身份或绕过 Git 锁；开发测试应使用独立仓库。

本地开发与验收统一使用以下生命周期入口，执行前清理旧产物，进程正常退出、构建失败或中断后再次清理。提交前的完整检查也执行同样的清理流程。

```sh
rtk proxy pnpm app:dev         # 源码 Dev 会话
rtk proxy pnpm app:acceptance  # 当前宿主优化 Dev；Mac 直接启动 .app，Windows 直接启动 EXE
rtk proxy pnpm site:acceptance # Mac 新建本地下载包并启动官网预览
rtk proxy pnpm verify:local    # 完整 pnpm verify 门禁，前后清理
rtk proxy pnpm clean:local     # 手工验收前/后、提交和 push 前独立清理
```

`clean:local` 正常请求退出正在运行的 macOS GitGT Dev，等待退出后按配置中的应用名称与 Bundle ID 核验并移除 `/Applications`、`~/Applications` 中的开发包。Windows 对当前用户登记的精确开发产品使用其 NSIS 卸载程序；无法确认身份或正常结束应用时报告失败。正式安装的 GitGT、用户配置和 Git 仓库保留。`app:acceptance` 直接运行仓库内新构建的应用，不需要安装。手工验收安装器时须先 `clean:local` 再构建，完成后再次执行；自定义安装目录内的开发包使用正常卸载方式清理。

`clean:generated` 是纯仓库清理入口，删除 `dist/`、`site-dist/`、`site/.generated/`、`.local-acceptance/` 和原生默认、目标架构及开发目标目录中的 `debug/bundle/`、`release/bundle/`，覆盖旧应用包、DMG、NSIS、官网 ZIP 和临时脚本、日志及截图。临时诊断脚本和可丢弃输出统一放入 `.local-acceptance/`，在会话启动后创建并在结束时清理。命令跳过符号链接，保留编译缓存、源码、手工保存的 `artifacts/`、发布历史和用户数据。手工导出的验收安装包及显式放在项目外的临时镜像由验收者在结束时删除；默认大历史夹具也存放于 `.local-acceptance/` 并自动清理。自定义 `CARGO_TARGET_DIR` 由相应构建者清理。

`pnpm test` 与 `pnpm test:rust` 使用独立测试入口 `scripts/testing/`。每次测试建立临时目录与空 Git 全局配置、禁用系统配置并显式设置初始分支，移除继承的 Git 环境参数，退出时清理整个测试目录。测试配置只存在于测试子进程。手工大历史镜像按 [Git 验收说明](../changes/git-acceptance.md) 删除。正式发布只运行发布所需脚本，保留本次必要的签名包及校验文件。官网本地验收 ZIP 与正式构建使用独立生成目录。

可同时直接运行和导入的脚本通过 `scripts/is-main.mjs` 判断入口。在带符号链接的工作目录执行也必须运行主体，作为模块导入时不触发配置、发布或清理。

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

推送 `vX.Y.Z` 标签或显式恢复未发布标签触发 macOS、Windows、Linux 打包和发版；分支、PR、定时不发包。推送 main 通过 Vercel Git 集成部署官网，bot 只回写已发布日志和快照，不改版本或标签。

1. 维护 `changes/unreleased.md`，运行 `rtk proxy pnpm release:prepare X.Y.Z` 同步版本与发布说明。
2. 运行 `rtk proxy pnpm verify:local`，审阅与 `clean:local` 后提交并推送 main。
3. 推送已审阅的 `vX.Y.Z` 标签。
4. Actions 先在独立只读验证工作流运行前端/脚本与两端 Rust 门禁。校验通过后从同一标签 SHA 的全新 checkout 独立构建 macOS Universal、Windows x64 NSIS 和 Linux x64 AppImage、DEB；三平台齐全，校验和与 macOS/Windows 更新签名通过后才公开 Release。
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
archives enabled and signs them with its secrets. Keep the current native app only during acceptance; run `pnpm clean:local` immediately after acceptance.
