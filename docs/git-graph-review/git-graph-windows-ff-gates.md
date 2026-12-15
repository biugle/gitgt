# GitGT · Windows x64 · FF 独立源码整套复验与 Dev 编译

2026-12-15，UTC+08:00。独立 Mac 同源清单 F-flow-627.sha256：1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6。Windows 复核 627/627。仅适用于此清单，不推断同步主线后最终提交。脚本不代替实机交互、画面或性能。

## 执行方式

- VS 2022 x64 MSVC + Windows SDK，按锁文件离线安装，pnpm.cmd（本机无 RTK）。Cargo 离线，Git 系统/个人配置隔离，未向子进程传入覆盖测试签名的四个身份变量。仅合成测试、本地 file 协议。
- 先 check:ai，6 个技能元数据、链接和同步副本一致，Knip 6.50.0 无候选输出；独立编译 Dev，不插入观察器。再于新进程还原普通构建参数并完整串行执行 pnpm.cmd verify，未同时跑 Rust 与 TypeScript。
- 第一次 verify 10:36:25 启动，连接断开，停在 Prettier 检查中，无结束码；未计通过。恢复同一台 Windows 后核对原测试进程未运行、源码 627/627 及 Dev 可执行文件无变化，10:38:52 单独重启完整 verify 并另存日志。
- 原生包：VITE_GITGT_DEVELOPMENT=true、dev.gitgt.desktop.development、cargo build --manifest-path src-tauri/Cargo.toml --release --locked --offline --features tauri/custom-protocol，PE32+ AMD64，9480704 B，SHA-256 6f8ae43d7a33427eff07eeed2cf91a1bc5b3ac1d124fa7e627ccf5da80ecce13。此包参与后续 UI 验证前须再次核对 SHA，未表示安装、更新或签名交付。

## 结果

- 5 catalogs, 8 languages, 1137 source entries. 格式、两个 TypeScript 工程检查通过。
- Vitest 104 文件 463/463；Node 脚本 46/46；品牌、版本、图标、文档、更新日志和运行合同校验通过。
- Rust fmt、check、test：213 通过，无失败，5 个按仓库默认忽略。F 的五项显式夹具验收见单独源报告，不列作本轮 FF 自动执行。
- Windows 测试构建有一条非阻断警告：DockProjectAction 在 Windows 未构造，基线同文件和 FF 逐字节一致，实际构造逻辑在 macOS Dock 模块。
- 生产前端预算（非 Dev 宽松阈值）：39403 / 39936 bytes; total: 443726 / 524288 bytes。
- 官网预算：44495 / 49152 bytes; screenshots: 484630 / 1048576 bytes。

## 本机证据索引

| 步骤          | 结束时刻 | 用时（秒） | 退出 | SHA-256                                                          |
| ------------- | -------- | ---------: | ---: | ---------------------------------------------------------------- |
| check-ai      | 10:32:39 |       4.07 |    0 | 438258309796a1226926a52e52ef4e7eb6dd620fe6bd0e3a8a718de4afb3c395 |
| build-dev     | 10:32:41 |       2.14 |    0 | ce93698f2c7dc10c1589f99f6f55667134df784c29049b424f5e0b84b6c0c3f8 |
| release       | 10:36:00 |     197.79 |    0 | ee09992b3db7d4ec78d2ca12d601e5180b4b0160d8f478aa6b005ea76b41b26a |
| verify        | 连接中断 |       未知 |   无 | ebb540bee981d442a7ad465b423a622a0db1e862bfe9ae33556a14831bbf5af2 |
| verify-resume | 10:45:10 |     377.96 |    0 | 21b896619b306e917bc6c6fc4582dc4ec816db661e96028c79a9c36a73c3983b |

原生 Dev 构建前资源列表 SHA-256：f9bd25fafa814de8948cc70491f2585455a933bf2fa489593040b8e903111e6e。源码目录之外的证据及测试包不进入正式产品。
