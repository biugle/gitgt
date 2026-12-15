# GitGT · Mac 定位测试同步与源码复验

2026-12-15（UTC+8）。Mac ARM64、macOS 27.2.1。本次在隔离副本按顺序验源码，不启动原生窗口，不代表 Mac 实机界面、Windows、低载性能、最终合并树或正式发布已验收。

## 失败记录与原因

F-flow（清单 `1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6`）首次与唯一一次整轮复跑均停在 Vitest：103 / 104 文件、462 / 463 测试通过。原始耗时为 62.76 和 64.65 秒。断言均在原文件第 1983 行，等待首次加载的 `detached-0`，当时还未点击 Current branch。两个失败没有越过前端继续跑 Rust。每轮执行前后源清单都保持 627 / 627。

1. 原 F-flow 只跑这条用例，3 次都在首次渲染失败；同一文件 12 条单独跑有一次全部通过，说明不能用一次绿灯盖掉时序问题。早一版 F 同样独立复现，B01 代码已有这个等待顺序。
2. 另用诊断副本让首次模拟读取等待 90 ms。记录到请求只发 1 次且已返回，旧测试在 React 的 `act` 里反复轮询 DOM 仍查不到行；随后让 React 提交待处理更新，不再发请求，行立即出现。这是测试把 DOM 断言放在更新提交前，不是已点击后定位错误。
3. 只修测试的同步边界：在 `act` 内等 `api.gitGraphPage` 确实返回该页，退出后再断言同一行。保留 Current branch、实际 HEAD、跨页选中 `detached-25`、只定位一次和没有 checkout 的断言。不加休眠、不改 timeout、不改运行时代码。
4. 改后相同单项连续 3 次通过（173 / 169 / 171 ms）；另加 90 ms 延迟的诊断副本也通过（226 ms）；完整测试文件 12 / 12 和单文件 Prettier 通过。延迟和诊断记录代码不在交付树。

## 相关用例反查

仅修正 detached 的中间版 FD 已通过按序执行的一轮 463 个前端、46 个脚本、229 个 Rust 测试，但另两条首屏同类用例各自单跑仍在原文件第 1067 行（分页排序的 history-24）和 2379 行（深页恢复的 resident-0）等待超时，不能依赖套件顺序。

FS 对这两处施加同样的同步边界：先在 act 等初次读取完成，交由 React 提交，再核对原有文本。保留排序时行相对位置、无额外读取、过期分页结果丢弃、恢复滚动和动效等断言。三条用例各以独立命令连跑三次，9 / 9 通过；整文件 12 / 12 通过。三次修正在同一个测试文件，未修改业务、构建配置、时限或其他文件。逐项比较 F-flow、FD、FS 三棵 627 文件的源码树：除该测试文件外 626 项散列一致。

## 可复跑命令

工具：Node v24.22.3、pnpm 10.20.0、cargo 1.100.1 (3acc79c0c 2026-11-05)、rustc 1.100.1 (20ddd0171 2026-11-25)、git version 2.54.0 (Apple Git-157)。所有测试仓和远端均为本机独立夹具，未登录、推送或使用日常仓库。

先在只读输入的临时副本复现；单项命令在修复前后相同，完整门禁另一次独立执行。

```sh
rtk proxy pnpm exec vitest run --maxWorkers=1 src/features/git/components/GitGraphView.test.tsx -t 'keeps the selected Worktree commit located' --reporter=verbose
rtk proxy pnpm exec vitest run --maxWorkers=1 src/features/git/components/GitGraphView.test.tsx -t 'locates resident commits during a pending page read' --reporter=verbose
rtk proxy pnpm exec vitest run --maxWorkers=1 src/features/git/components/GitGraphView.test.tsx -t 'locates a nonresident detached HEAD' --reporter=verbose
rtk proxy pnpm check:ai
rtk proxy pnpm verify
```

5 个需主动启用的用例先准备好独立的 1,028 提交样本，令 `GITGT_ACCEPTANCE_ROOT` 指向其临时目录。签名用例使用无个人配置的隔离 HOME、临时密钥目录和 GnuPG 2.5.24；`TEST_BIN` 为上述候选同一 Cargo 选中的测试程序，执行前核对散列。

```sh
rtk proxy cargo test --offline --locked --manifest-path src-tauri/Cargo.toml ds_web_ -- --ignored --test-threads=1
rtk proxy "$TEST_BIN" --ignored --exact commands::git_signing::tests::openpgp_commit_and_key_metadata_use_only_an_isolated_keyring --test-threads=1
```

## 修正候选的实际结果

- 6 个项目技能的元数据、链接、镜像同步及未用项报告命令通过。未用项扫描为报告模式。
- Prettier、5 个目录 8 语言的 1,137 项国际化校验、桌面和官网 TypeScript、项目检查通过。Vitest 104 个文件、463 项通过；Node 脚本 46 项通过。
- Rust 格式、检查、常规测试 223 项通过，6 项按默认配置跳过。后续按测试名逐一核对，5 项真实 Git 用例和 1 项 GnuPG 用例补跑后都通过，合计 229 项不同用例。
- 5 项覆盖真实分页、过滤、标签、状态、提交、暂存、分支、变基及重置恢复、冲突处理与工作树保护；签名用例用一次性 Ed25519 密钥，核验签名提交、无效密钥失败后 HEAD 和索引未变。测试后临时密钥目录、临时目录与本次代理进程无残留。
- gzip 字节数：桌面首载 39,405 / 39,936，合计 443,753 / 524,288；官网 JS + CSS 44,495 / 49,152，截图 484,630 / 1,048,576。产物预算通过不等于设备性能通过。
- 冻结输入与执行副本各 627 项核对一致，未改输入。

## 证据摘要（SHA-256）

| 对象                        | 摘要                                                               |
| --------------------------- | ------------------------------------------------------------------ |
| 修正候选清单                | `2178bf44cf6e484200471440fac86d22b5de58499517f76011cb163363e1bbfa` |
| 中间版单处补丁              | `939d1169b384dab12d45cba4c8c5e9fb67c91dfb666e8652d15d4b5b03a6bef3` |
| 原始整套失败 1              | `ccb062ca665194c616fbe0f1fa29449a0e1eb2ffb07a7a375bd0ff033a8f4280` |
| 原始整套失败 2              | `263925bff0b392445d95bef78b288af9e41ff698d8caab40d940945198b1d8d3` |
| 独立延迟观察记录            | `be675c4afb95728058af727704174d2913ba20f81170e8dcfbe292fb48f3b40a` |
| 技能和未用项报告            | `cc8c867a4d721411e6fcded58c20d207f51100d995d6fd24b571babcd7ce9cd2` |
| 整套源码门禁                | `a3be8be28e01d2a9bd3b536e5a6691bd7e3d0e7c484797af5619a73759d3cc3e` |
| 五个真实 Git 用例           | `cf19d37c483ffb15b5ba2e499853e68d43e64ccf0892a93e961a9059d5cdde66` |
| Unix 签名用例               | `062b0c5ff6bb67219fbd747ee221f756c1a0b05e4dd029eff709218b0132d724` |
| Rust 测试程序               | `58f997009f0dd8f6f59e2b61642237cff886112bdf287233b186c39240b7b246` |
| 三处合一补丁（相对 F-flow） | `260aac15a3896ca7cf25b1cb1d71debe789a9147408108a3237f715e7a8f86e3` |
| 最终测试文件                | `2279c59062071bf7ea17ef18452192025e3ac481831404750ec9494b4a6dabb7` |
| 首条反查失败                | `1c70197b3b225963909e1f7d907fadac9cc576af2c2e2036929138de0030998e` |
| 第二条反查失败              | `4a03a82ea7b8a12be1b0eb83e4e1fc7633368cc5d0cb029e96d59633dc7551b3` |
| 中间版整套门禁              | `d863b6319b0b78ed52c7c71c17406932fd9dd5a7c17024c7eed84f4c1d5d6ba6` |
| 最终版整文件                | `7ffb67bdf126366c62c16636dc3179fc1b749abc3e22afba0e621bfa3a0a832a` |
