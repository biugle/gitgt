# Windows x64 · GitGT Dev 0.1.10 / C3 标签事务验收

时间：2026-12-15（UTC+08:00）。仅一次性合成工作库及同机 bare，未测试或修改真实远程。文档中的 `commit: ok` 是 Git 引用事务结果，不是创建提交。

## 构建及可信范围

- 612 项输入清单 SHA-256 `4d3e5ac45572d66becab1773b290e9ecf96b7bb625dc087504c1ade4e77df798`，在 C2 基础上 9 件变更。M16 v2 补丁 `ff048e6a5ab72c506f38fadbc4c42ece8e922bb7b080c5eb68da9408708d70d4`。外部验收档案不计入 612。
- Windows 11 x64，VS 2022、Rust 1.100.1、Node 24.20.0、pnpm 10.20.0、Python 3.14.7、Git 2.55.0.windows.5。禁用用户 Git 配置和联网传输，仅接受 file 协议，使用离线依赖缓存。`pnpm install --offline --frozen-lockfile` → `VITE_GITGT_DEVELOPMENT=true` + `pnpm build`，按 scripts/build-profile.mjs 生成独立 Dev 标识和 TAURI_CONFIG，然后 `cargo build --manifest-path src-tauri/Cargo.toml --locked --offline --release --features tauri/custom-protocol`。01:16:52 结束，release 227.30 秒。
- 未插桩 EXE 9,480,704 B，SHA-256 `9e61485eecec85f0bcdab704ab7e1b748c995fea528881afff6f5c4b218566b8`。122/122 Web 资源核对原文件与编译依赖路径；最初脚本直接匹配 dist 路径未命中，改按 src-tauri/../dist 正规化后全匹配，产物不变。Web 清单 `660f9f979bf693aa407e9ef9250854c705778b8c865bc462ff5cd6ad0eb9ed2b`。Dev 另按严格 gzip 预算检查，39,399/39,936 B，442,648/524,288 B。

## 自动化

- pnpm skills:check：6 份一致。01:17:27–01:25:00 串行 pnpm verify 452.41 秒，退出 0：格式、5 组词条 × 8 语言 / 1,133 源项、两套 tsc、104 文件 458 前端用例、46 脚本用例及静态合同，Rust fmt / check / 213 常规测试通过。包含 only_explicit_local_tag_transactions_count_as_tag_operations。保留原编译警告：DockProjectAction 在对应测试构建无实例。正式前端 gzip 首屏 39,401/39,936 B、全部 442,629/524,288 B；官网 44,495/49,152 B、截图 484,630/1,048,576 B。
- 5 项显式验收：使用 scripts/git-acceptance-prepare.py 生成同目录工作副本和 bare，合成源主分支、5,028 个引用、2,001 标签，GITGT_ACCEPTANCE_ROOT 指向准备目录。同一 Rust 测试程序（`76ae8295df808c08dad45210a200ac408278266d09ce275b0276a04fef555d17`）执行 `ds_web_ --ignored --test-threads=1`。第一次 0/5，`git_acceptance.rs:53` 准备夹具时找不到外部 cp，保留失败日志；仅将 Git for Windows 自带 usr/bin 追加到该测试进程 PATH，未改系统、程序和测试逻辑。第二次 5/5，46.72 秒：冲突与变基两侧、图分页筛选和标签、worktree 生命周期与保护、变基与重置恢复、状态行/提交/储藏/标签/分支。前后复核主分支、HEAD、干净状态及本地 bare 一致；常规加显式共 218 个不同 Rust 用例。
- verify 日志 SHA-256 `c8ac8f407b713b8554513a510c10dc68b2b8c0d810d479cd05a7f0843756255f`，显式复测日志 `b83e1b0ef9e385ca51793cdd226865d20269b3df1e861778635b89676c3348eb`。仅移开本次生成的 5 个构建目录，最终复核候选 612/612 一致，无多余文件。

## 原生 M16

使用上列未插桩 EXE、简中、跟随系统、独立 WebView 配置。此处原生功能观察与自动化时段重叠，此处 97 ms 仅作事务记录字段的证据，不计作性能样本。

1. 单选一枚临时标签，确认框显示正确名称，点取消，仍有 3 条本地引用。再勾另一项，核对确认框仅 2 条且「同步删除同名远端标签」未勾选。确认后仅剩对照标签，图与详情更新。01:19:42 命令历史仅新增一笔红色 TAG `git update-ref --stdin`，成功、97 毫秒、退出码 0，输出 `start / prepare / commit: ok`，未展示输入载荷及临时标签名。TAG 下拉过滤与刷新后只见该笔和早前对照标签创建。
2. 再创建两枚临时本地标签，同指 提交甲。打开双选确认框后，由第二个本机 Git 进程按原 SHA 将其中一枚改指 提交乙。01:23:16 旧选择提交被拒，界面提示「分页期间历史已变化，请刷新提交图。」该提示描述偏泛，实际在标签对话框刷新即可，未归为成功执行。刷新后列表同时保留 提交甲 与 提交乙、对照标签不变、选中清空且删除禁用。重新选择两个临时标签，远端同步关闭，01:23:55 重试成功；命令历史第二笔事务落库，退出码 0，未见失败预检误记为执行。
3. 原生进程 Git Trace2 独立交叉核对：仅两次 `update-ref --stdin` 均退出 0，无 push，取消和过期预检均未进入写事务。最终原 10 个本地引用和 3 个 bare 引用逐条与测试前完全一致，工作区 clean，QA 窗口关闭，未留本次标签。

## 边界

本页不将 C2 原生界面、基线或冷启动证据算作 C3 重测。C2 记录单字更正：“日、法、繁中、韩、德、西语”中“德”应为“俄”（俄文菜单 Файл / Ввод / Вид / Git / Окно / Справка）。第二真实系统 DPI 和任务栏右键关闭未验证。机型之外、真实远端、安装和签名不在本次合成测试覆盖内；测量副本另计。

**归档说明（2026-12-15，UTC+8）。** 独立执行记录 SHA-256：`e0670ac7def9adfb741de8247cb03c36268ff530f8fdf72b17e357ded4253ac2`。本页将两个合成提交短标识分别改称甲、乙，隐去合成分支名，标明并行时段并统一排版。结合[Windows C2 记录](git-graph-windows-c2-paired.md)阅读，勿混用两版可执行文件、原生结果或耗时。
