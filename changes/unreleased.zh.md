# 未发布

- Windows Dev/打包前校验 Node、固定 pnpm 与 MSVC/Windows SDK；Tauri 子命令沿用同一个 Node，并从当前 Visual Studio 环境解析 linker 和 SDK 工具。
- 点选历史提交后立即显示行内摘要，并行加载完整提交信息与文件列表；文件路径到达后立即读取差异，忽略已切换提交的过期结果。
- 当前提交与父提交的 blob 大小改为一次 Git 批量检查；Windows `ds-web` 实测该预检减少约 145 ms，旧版 Git 保留现有回退路径。
- 仓库激活时减少多余 Git 子进程；可选的后台 Fetch 等待远端时不再锁定全局工具栏。
- 显式 Fetch 跳过不相关的工作区状态读取；Fetch/Pull 所需的状态和 refs 快照更新后只刷新一次历史。
- Windows Git 子进程已退出时不再启动 `taskkill`；抑制辅助进程输出，同时保留对活跃进程树的取消处理。
- 高核心数 Windows 环境中的 Rust 测试限制为最多四个并行线程，不降低应用读取超时；修复严格 `safe.bareRepository` 配置下隔离验收仓库准备失败的问题。
- 补充 Windows 源码开发前置条件、PowerShell 下 Node/pnpm 路径、平台生成窗口配置和 RTK 官方来源说明。
- 新增 Windows 实机性能排查清单，记录源码 Dev 复现、分层计时、进程树内存、真实仓库保护和 Fetch/Pull 隔离测试原则。
