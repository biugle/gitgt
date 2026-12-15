# GitGT · C3 提交前复核矩阵 v3

**仅新增 Windows C3 本机证据，不改变整体验收未通过的判断。** 2026-12-15（UTC+8）。从[台账](../../changes/git-graph-polish.md)索引到[待验范围 v1](git-graph-c3-gate-map.md)、[后续复核 v2](git-graph-c3-gate-map-v2.md)。前 17 件原文及全部结果保留。

## 同版不等于同环境

- C3 的 612 项清单 SHA-256 为 `4d3e5ac45572d66becab1773b290e9ecf96b7bb625dc087504c1ade4e77df798`。Mac 上另含 15 份证据的 627 项清单摘要不是 Windows 构建清单。本次归档也未计入上述两组文件。
- [Mac C3 门禁](git-graph-mac-c3-gates.md)采用 Universal QA 调试包，运行 arm64；[Windows C3](git-graph-windows-c3-gates.md)采用 Dev 标识的 x64 原生 release 构建（非 Vite 热开发启动）。原生功能按各自可见终态和仓库状态记录，不能直接比较这些包的耗时。取数、同步提交、真实呈现和自动化开销各自计量。
- C2 到 C3 有九项差异：四份文档、三份 Rust、一份前端逻辑和一份前端测试。C3 的 `git_graph.rs` 第 229、238、416 行涉及共享流式命令入口；`git_command_history.rs` 第 194–205 行将普通命令交给既有分类，显式的本地标签删除仍检查记录抑制状态。`git_tags.rs` 第 892 行只为本地删除事务声明用途，不解析或记录标准输入。前端仅将相应事务标为危险操作。这解释了为何要复核 M16，也说明[Windows C2 对照](git-graph-windows-c2-paired.md)虽有参考价值，却不替代 C3 端到端性能复测。

## 构建与功能核对

- Windows 的常规测试与单独启用的用例分开记。458 个前端用例、46 个脚本用例、213 个常规 Rust 用例。5 个另跑的忽略用例在初次缺少 `cp` 的失败之后复验，5/5 通过；Rust 独立用例合计 218 个，不把首次失败和复跑当作额外覆盖。核对 `src-tauri/src/commands/git_acceptance.rs` 第 40–54 行：非 Mac 的测试夹具先用 `cp -R` 复制两个临时目录。使用 Git 自带的复制工具并未给图形程序新增依赖，首次准备的失败也不能从记录中抹去。
- Windows 取消和旧选择失效都未进入写事务，批删及重选后重试各成功一次。原生跟踪、命令历史、TAG 筛选和最终引用状态相符。过期提示称需刷新提交图，实际上在标签对话框刷新即可；记录为文案问题，未修改。对照[Mac C3 记录](git-graph-mac-c3-native.md)，分别核对取消、失败和成功，而非要求每类操作都写日志。仅本地删除标签事务属于此次修复。命令摘要不含标准输入，不等于 Git 原始报错永远不会出现本地路径或引用名。
- [两版源输入核对](git-graph-ab-evidence.md)：原两轮 WK 的输入清单 SHA-256 都是 `38f825a71a6afee1eea8d2285f381e3922346ad593ff192f055cf0bedc53a115`。对照 B01 的六个输入文件全部匹配；C3 对照当时的 B，布局、上限、主题、图调色和车道颜色五个文件匹配，`GitGraphView.tsx` 整文件不相同。按[复跑说明](git-graph-ab-replay.md)只取 `GraphLayer`，B01、当时的 B 和 C3 片段的 SHA-256 都是 `1105f90cf6c13c0d60e553b5c10537c6069a22a420cf633ccfe0cc52e8415fff`。这只说明抽取边界可比，不能推导 C3 应用显示耗时，也不表示 A/B 的布局算法相同。

## 不能据此放行的项目

1. Windows 上述构建和功能观察不是[性能清单](../windows-performance-checklist.md)中 `pnpm app:dev` 到 Vite、主窗和可交互各阶段的实测；97 ms 是一次事务的应用记录，不是点击到呈现的耗时。Windows C3 性能观察器结果另计。两端仍按[规范 §7](../git-graph-geometry-polish-spec.md)核对各路径和主机条件。[P09 分组判定](git-graph-p09-c3-result.md)未改，未以 C2 的 rAF 或本轮源输入校验抵消。
2. 仍未验证 Windows 任务栏右键关闭和第二真实 DPI。Mac 的签名隔离项、跨平台功能矩阵中的其余条目、最终变更审核与同步没有被 Windows 本轮替代。两端通过各自的部分门禁不等于全量工作树通过，亦不等于已经提交或推送。

## 归档指纹

- v2 的 17 件清单 SHA-256：`d89dbae6fa2864a27ee3ba36725cd0a72abc85779e3c96c8fd6a153168ef56a7`。
- Windows C3 脱敏验收页 SHA-256：`657106eb58f2fa8267f5d3e0ba5d39f8669747b732f65a6784dbc0366f9f1684`。
- Windows C3 未插桩 EXE SHA-256：`9e61485eecec85f0bcdab704ab7e1b748c995fea528881afff6f5c4b218566b8`。
- Windows C3 完整验证日志 SHA-256：`c8ac8f407b713b8554513a510c10dc68b2b8c0d810d479cd05a7f0843756255f`。
