# Windows x64：FY 自动日期列修正

2026-12-15，时间 UTC+08，独立源代码验收。本记录不覆盖旧版本的不利结果，不表示全部门禁或原生场景均已完成。

## 样本与校验

- 基线 FX：627/627，清单 SHA-256 c1d19d83b3644c05c280331b4cc1ed312f9d689fca1bc37cd7f8e164db21f3be。仅按清单新建副本，复制后先按原 SHA 校验，未更改基线。
- 补丁 fx-auto-date.patch：SHA-256 68788a402323ada667dc06ab03d55666c9aac8ed729e7044e3d4ea8a9629a18e。git apply --check --whitespace=error-all 通过，再以同一空白规则应用。
- FY（FX-date）：清单 SHA-256 9b28e5c4ea1eaa755ac0c53c7ec569745bbdf2fc21a654fbce79a60929219dd2。应用后、verify 后、显式 Git 测试后、构建后及归档前均再次核对 627/627。四个文件变化：`changes/unreleased.md`、`docs/git.md`、`src/features/git/components/GitGraphView.test.tsx`、`src/features/git/components/GitGraphView.tsx`。
- Windows 11 x64，同一台本地测试机。pnpm 冻结锁文件、离线安装；Cargo 离线锁定，Git 隔离全局配置、仅开放 file 协议，Rust 与 TypeScript 不并跑。未指向生产账户或真实远程仓库。Git 提交等业务行为仅在测试夹具中执行，未对项目仓库提交或推送，未签名发布。

## 顺序与结果

| 步骤       | 结束时间 | 耗时（秒） | 退出码 |
| ---------- | -------: | ---------: | -----: |
| install    | 13:40:17 |       3.86 |      0 |
| check-ai   | 13:40:21 |       4.24 |      0 |
| verify     | 13:47:01 |     399.87 |      0 |
| rust-optin | 13:47:49 |      46.99 |      0 |
| build-dev  | 13:47:51 |       1.88 |      0 |
| release    | 13:50:55 |     184.64 |      0 |

- pnpm check:ai：6 个技能通过；Knip 6.50.0 报告未发现待处理项。
- pnpm verify：Prettier、5 组 8 语言 1,137 条词条、两套 TypeScript、104 文件 469 项前端用例、46 项脚本、运行契约、Rust fmt/check/test、桌面与网站构建和预算。常规 Rust 214 通过、0 失败、5 项按默认标记忽略。
- 显式五项在隔离 2,001 tags、5,028 refs、HEAD 09b10811 夹具以 --ignored --test-threads=1 跑完，5 通过、0 失败。与上一项合计 219 个不重复 Rust 用例。
  - ds_web_conflict_strategies_and_rebase_sides ... ok
  - ds_web_graph_pages_filters_and_real_tags ... ok
  - ds_web_native_worktree_lifecycle_and_guards ... ok
  - ds_web_rebase_and_reset_recovery ... ok
  - ds_web_status_lines_commit_stash_tags_and_branches ... ok
- Initial JS + CSS gzip: 39400 / 39936 bytes; total: 443973 / 524288 bytes
- Website JS + CSS gzip: 44683 / 49152 bytes; screenshots: 484630 / 1048576 bytes
- Dev x64：独立 development 应用标识，build:assets 后 cargo build --release --locked --offline --features tauri/custom-protocol，验证依赖源路径、二进制 PE32+ AMD64；9480704 字节，SHA-256 cec204aab33ab2a70a8e456a02f990a26d188d133062427454f175f5b978ece1。原生编译不等同于安装包、签名发布或人工验收。
- 保留非阻塞诊断：Windows Rust 测试中 DockProjectAction 未实例化，Vite 原生配置及大分块提示未屏蔽；预算以上方实测值为准。

## 日期列回归的证据边界

- 自动模式下表头继续按 26ch 计算日期轨，工作目录行和普通提交行复用表头实测宽度；手动改列仍使用手动列模板。复用既有 ResizeObserver，没有增加每行测量、滚动时的 DOM 读取或常驻计时器。
- 对应用例在两行（含 HEAD）的 grid 模板上验证自动宽及 207.875px 更新、手动调整、隐藏后重置和恢复；模拟 ResizeObserver 和布局数值，验证状态传递而非物理像素。工作区行沿用同一模板来自源码检查，不能把模拟数据当 Windows WebView2 原生截图。
- 本轮未请求新的应用访问授权，未启动新路径 FY 的 UI，未更改系统缩放；本机 FY 在 125% 下的日期列与 tooltip 定向复验、实机 1× 均不能据此计为通过。此前 FX 的原生验收仅是其自身版本的证据。
- 对照同机 FX 的桌面首载 39,399 与总量 443,924 B，FY 分别增加 1、49 B。这个差值仅表明此主机的构建结果，不是输入延迟或帧率。

## 原始日志索引

仅保留摘要和 SHA-256，原日志留在独立 QA 工作目录，不在仓库写入本机用户名、临时路径或全量构建日志。

| 阶段           | 字节数 | SHA-256                                                          |
| -------------- | -----: | ---------------------------------------------------------------- |
| preflight.log  |    259 | 2dce824fd9b4f9f076db768766b4219b102655a2a95872108533b838de3ee554 |
| install.log    |    905 | bf759e9137c721c6e8608c9840a92f5e4328f9f552d66a8a1aeb964c369a2340 |
| check-ai.log   |    378 | ae9951a047a91e78989c28ad166378e684851670adf4e888960aeb2f9e4e9711 |
| verify.log     |  48655 | a6badac5e3f4e43d83e51569d0e98acbf454647011efd25a33997f4e13c9a8f0 |
| rust-optin.log |   1071 | c75bf3916204aa6cd01308655fa35d577f0b970d5bbc6af7650696e4f73e8e8e |
| build-dev.log  |  16525 | 00835eb64743509779e610ed02ae72ae563bfedaa0433e485914e7ec3542136e |
| release.log    |    129 | f5e9a88b06d3aae9b27493986feb63463e4096000f9fa0164f3e12c8d8b68018 |
| stages.log     |    711 | b8ee479071c266ca8ca994f9e8ab2ca9dd7be7fbf5d071e83c427ec501de7a5b |
