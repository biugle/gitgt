# GitGT · Intel 兼容性补测（Apple Silicon + Rosetta）

**对象**：2026-12-14，macOS 27.2.1 (26B131)，GitGT 0.1.10，WKWebView。本项测试只能确认本机 Rosetta 下运行 x86_64 代码时看到的行为，不代替真 Intel 硬件、正式签名、公证、安装、更新测试或总体性能结论。

> **交付范围更新：** 本次仅豁免实体 Intel Mac 测试。其状态为“已豁免，未运行”，不是通过。以下 Rosetta 失败与诊断结果均保留，Universal 打包及其他平台要求不变。

## 来源与重现

1. 采用固定的 `352569eb5625f85b0238be8bea3e38b6a0e4a4df` 工作基线及当前 UI、列宽、错误分类两项修补后的 612 文件集成快照，SHA-256 清单摘要 `41a4a53dd8bd88f1d496d6b52d288382eec9ad6026835d83f9371cf5d14dfa42`。开发包副本仅在 `app.config.json` 的 development 段设置显示名与独立标识，其他源输入一致。
2. 预设 Node、pnpm 10.20.0、Rust 1.100.1 与本地已核验离线依赖。以 `rtk proxy pnpm app:build:dev -- --target x86_64-apple-darwin --debug --bundles app --ci` 生成名为 GitGT QA Intel 的独立调试包（`dev.gitgt.desktop.graphintel1214`），不是拿旧 Universal 重新切片。开发版桌面资源：首屏 gzip 39,378 / 79,872 B，全量 442,528 / 524,288 B；该开发身份的预算不是正式发版门槛。
3. 只用 `scripts/git-graph-regression-fixture.py` 产生的合成 `history`。对 `git log --date-order --all --format="%H %P"` 去掉首尾空白后计算 SHA-256：`aca22feeadaac66092672458832f2fb263b97e701e583a4aeaf706d05b49eb95`，1,028 条，main `09b10811`，工作区干净。已知顶端是 `Main showcase` 的 `current.txt` 新增一行 `fixture 1028`，父提交为 24 路合并，第三行 `3e055bc` 为 `Fan 24`，文件 `lanes/1024.txt` 新增 `fixture 1024`。
4. 指定应用路径操作 UI。以 macOS libproc 的 `proc_pidpath` 限定 QA 可执行文件，以 `PROC_PIDARCHINFO` 和 `ps` 的 `P_TRANSLATED` 共同判断运行架构；仅抽样检查该 QA 进程的 Git 直接子进程，抽样数不是执行次数。该采样不用于性能判断。

## 路径对照与安全边界

- 系统 `/usr/bin/git` 自身含 x86_64 切片，但当前 `/Library/Developer/CommandLineTools/usr/lib/libxcrun.dylib` 只有 arm64、arm64e。在 x86_64 环境对同一合成仓库进行 `rev-parse --is-inside-work-tree`，默认系统入口退出 1，诊断前缀 `xcrun: error: unable to load libxcrun`。
- 对照仅在独立 QA 包设置局部 `LSEnvironment.PATH`，把 `/Library/Developer/CommandLineTools/usr/bin` 放在标准系统路径前。检查了目录链和可执行文件的根用户所有权与写权限，验证 `codesign` Apple 锚点及 `com.apple.git` 标识。Apple Git 2.54.0 (Apple Git-157) 为 arm64，SHA-256 `5c5d6527325adcf024e229a9eb540cc0bdd21e1e23ce8f125cf3d8b3704e2659`。在同样的进程局部环境下，x86_64 shell 调用该 Git 可返回 true 和正确 HEAD。
- 未改系统 PATH、Git、Command Line Tools、开发机全局配置、工作区授权策略或产品 Git 解析算法。对照只是诊断：不把替代环境成功当作原环境通过。默认和仅 plist 对照使用独立 QA 的同一编译身份，第三个包另设编译身份；均不使用日常应用数据。

## 实测结果

| 判据                                | 观察                                                                                                                                                                                                                                                                                                  | 判定                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 程序架构、签名与启动                | 三个 QA 包的 `lipo -archs` 均只有 `x86_64`，`codesign --verify --strict` 均通过，本地 ad-hoc 签名。三次独立主进程的 `PROC_PIDARCHINFO` 均为 `0x01000007`，flags `0x34084` 含 `P_TRANSLATED`，并已分别打开真实 WKWebView 欢迎页。                                                                      | 启动及翻译架构通过，非分发签名。                                                            |
| 默认 Intel QA                       | 在“打开本地仓库”选择合成 history，实际显示“无法运行 Git。请确认本机已安装 Git 且能正常运行。”；没有显示非仓库误判、原始 JSON 或底层路径诊断。                                                                                                                                                         | **错误分类与中文提示通过，默认打开仓库失败。**                                              |
| 仅改应用 plist 的 Apple Git 对照    | 复制默认包，变更独立系统标识与名称，加入 LSEnvironment.PATH 后重新本地签名。对比 17 个有文件内容的 Mach-O 节，全部一致。再次打开同一合成仓库，仍显示上述中文错误。                                                                                                                                    | **失败。** 前两次抽样未捕获短时 Git 子进程，不能断言 plist 的 PATH 被采用或子进程没有启动。 |
| 进程入口 PATH 对照                  | 另起干净的专用 QA 包。除独立开发标识外，仅在 Rust main 开始处、在 Tauri 初始化之前增加限定 macOS + x86_64 + debug 的进程 PATH。抽样确认该翻译进程有 7 个不同的直接 Git 子进程，路径均为上文 Apple CLT Git，`PROC_PIDARCHINFO` 为 `0x0100000c`（arm64）。                                              | **进程内对照通过。** 仅说明当前机器上换用健康 Git 后能互操作，不代表默认路径通过。          |
| 进程内对照 · 历史 / 详情 / 差异     | 原生选择合成 history 后，显示 `main 09b10811`、`24 lanes converge 0e7fd338`、`Fan 24 3e055bce`，首条选中文件及差异为 `current.txt` + `fixture 1028`。点 Fan 24，详情与文件切到 `lanes/1024.txt`，新增 `fixture 1024`。                                                                                | 对照路径实测通过。                                                                          |
| 进程内对照 · 父链跳转和当前分支定位 | 点击父提交按钮 `8ba18f2f`，选中 `Graph sample 1000`，文件和新增行切至 `sequence.txt` / `fixture 1000`；与单独 Git 读取父 SHA 和内容一致。再点击“定位当前分支”，选中回到 `main 09b10811`，详情与差异回到 `current.txt` / `fixture 1028`。自动分隔条读数在起止均为 317 / 425.1094 / 90 / 180 CSS 像素。 | 对照路径实测通过；不是完整 AX、拖动或全部历史功能回归。                                     |
| 隔离与退出                          | 三个实例逐一结束，原生应用列表、精确可执行路径检索均未发现残留实例。集成清单仍为前述 612 文件；合成仓库前后 HEAD、1,028 行摘要和干净状态一致。                                                                                                                                                        | 本项通过。                                                                                  |

## 身份与二进制 SHA-256

| 专用开发标识                                                   | 可执行文件 SHA-256                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `dev.gitgt.desktop.graphintel1214`                             | `dfc807291195036da1e44323d97cce10ffae46de4ee385693393d89d0e20bb9d` |
| `dev.gitgt.desktop.graphintelclt1214`（复制签名的 plist 对照） | `9cdc8f88063ebf6d15442001291cf44f6baeb466549225951bc8428eb2e11acb` |
| `dev.gitgt.desktop.graphintelpath1214`（仅进程入口设置 PATH）  | `306aff3c7c2b2c8fa21c2e811c2c3e979ea7b765682a305dd4ff3e2d8473f399` |

第三个包的唯一额外源改动（只在隔离测试目录，不是交付代码）：

```rust
#[cfg(all(debug_assertions, target_os = "macos", target_arch = "x86_64"))]
std::env::set_var("PATH", "/Library/Developer/CommandLineTools/usr/bin:/usr/bin:/bin:/usr/sbin:/sbin");
```

默认错误涉及的路径是工作区检查 `src-tauri/src/commands/git.rs::worktree_probe`、`src-tauri/src/commands/git_repositories.rs::repository_info` 和 `src/workspace-shell.ts::repositoryOpenError`。只有 Git 正常返回 true 才可能继续注册；受控报错不授予访问权限。CLI 对照与进程路径观测支持“本机翻译模式与系统 Git 启动链不兼容”的解释，未证明每台 Intel 机器都会出现相同问题。**本轮既不能宣布 Intel 默认兼容，也不能代替原生 Intel、最终 Universal 和其他平台门槛。** 没有提交、推送或更改生产仓库。
