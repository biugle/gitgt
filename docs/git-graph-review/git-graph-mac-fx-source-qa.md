# GitGT · Mac FX 合并树源码门禁

2026-12-15（UTC+8）。本次只验 FX 冻结输入的独立执行副本，未启动窗口、未修改日常仓库、未提交或推送。上线或交付前如再同步主线，须以最终合并内容为准。

## 输入与执行顺序

- FX 的 627 项相对路径及逐文件 SHA-256 清单摘要为 `c1d19d83b3644c05c280331b4cc1ed312f9d689fca1bc37cd7f8e164db21f3be`。校验纯树文件集合和内容；与 FS（`2178bf44cf6e484200471440fac86d22b5de58499517f76011cb163363e1bbfa`）相比，只有下列 6 项变化。
- 环境：macOS 27.2.1 / arm64，Node v24.22.3、pnpm 10.20.0、cargo 1.100.1 (3acc79c0c 2026-11-05)、rustc 1.100.1 (20ddd0171 2026-11-25)、git version 2.54.0 (Apple Git-157)。依赖使用本地缓存，Git 仅允许 file 协议，禁用全局和系统 Git 配置。

| 变更项                                              | FX SHA-256                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------ |
| `DESIGN.md`                                         | `b947fe6be9a1a729169b5a513ce83644a953079a6a0137f04e060a31439669f6` |
| `changes/unreleased.md`                             | `6ed3892f8676df9096f7a972fd4310a8435652a5b628c315b8bb774766bf4afd` |
| `src-tauri/src/native_menu.rs`                      | `e4c27302cf323d65e64b9f96ccbb5f92a8a97f5e4e74344a78d780e1575564d1` |
| `src/features/git/components/GitGraphView.test.tsx` | `9fde79cabd491c8164537e67249b1a700f54ae1d8d58bc716a72f270a1dc5d6d` |
| `src/shared/tooltip.test.ts`                        | `27d8e53978f69bc400fd7c30610c91abbe6c918c9bd51021db82a051b7eaa16c` |
| `src/shared/tooltip.ts`                             | `2167cedd353b388df0679605153b2063f41716d3ffd33c40e8d24a13651d70b6` |

| 阶段                     | 起止时间            | 用时（秒） | 退出码 |
| ------------------------ | ------------------- | ---------: | -----: |
| 准备隔离副本、清单、夹具 | 12:47:54 – 12:47:58 |      3.461 |      0 |
| pnpm check:ai            | 12:47:58 – 12:48:01 |      2.984 |      0 |
| pnpm verify              | 12:48:01 – 12:50:00 |    119.412 |      0 |
| 5 项真实 Git 用例        | 12:50:00 – 12:50:10 |     10.143 |      0 |
| N06 临时密钥签名         | 12:50:10 – 12:50:15 |      4.421 |      0 |
| 执行副本 627 项复核      | 12:50:15 – 12:50:15 |      0.066 |      0 |
| 纯树 627 项复核          | 12:50:15 – 12:50:15 |      0.067 |      0 |

## 结果与边界

- 项目 6 个技能通过元数据、链接和副本一致性校验。Knip 6.50.0 以报告模式执行，未输出未用候选（0 项）；未改检查规则。
- Prettier、5 组 8 语言的 1,137 个源条目、桌面与官网两个 TypeScript 项目、运行时和文档契约通过。Vitest 104 个文件 469 项、Node 脚本 46 项均通过。
- Rust 格式、检查和 224 项默认测试通过，包含 Dock 标题中的字面量 &。默认忽略的 6 项逐名核对：与随后 5 个真实 Git 测试和 1 个签名测试集合相同，且无重复，合计 230 项。
- 真实 Git 的起始仓有 1,028 个提交，HEAD 为 `09b10811256a5b823c9c933f404a92b8ab7661fc`，关联独立本地裸仓。5 份机器结果均为 passed。实读 5,028 个引用、2,001 个标签，常规分页 3 × 200 个不同提交，轻量页 100 项，主分支筛选和 SHA 搜索均通过。另验暂存、提交、分支、工作树保护、变基与重置恢复、冲突选边。
- N06 使用同一个 Cargo 测试程序、GnuPG 2.5.24、隔离 HOME 和一次性密钥，验证签名提交和无效密钥失败后状态。结束后本次密钥目录和临时目录无剩余条目，也未留下本次签名代理。
- 桌面首载 gzip 39,397 / 39,936 字节（余 539），运行时合计 443,866 / 524,288。官网 JS + CSS gzip 44,683 / 49,152，截图 484,630 / 1,048,576。保留现有 Vite 大分块、网站构建原生配置提示，未放宽预算。
- 这是源码和构建产物大小证据，不代表原生系统 Dock 菜单、实际拖列与滚动、Windows UI、P01 低载性能、签名安装或跨版本升级通过；此轮未运行这些项目。

## 复跑

先从冻结源创建临时工作副本，准备隔离 Git 夹具，设置 `GITGT_ACCEPTANCE_ROOT`，禁用个人配置，尤其不要用日常仓和真实密钥。最后一步在独立 HOME、GNUPGHOME、TMPDIR 下执行，`TEST_BIN` 与前两次 Cargo 选中的测试程序完全一致。

```sh
rtk proxy pnpm check:ai
rtk proxy pnpm verify
rtk proxy cargo test --offline --locked --manifest-path src-tauri/Cargo.toml ds_web_ -- --ignored --test-threads=1
rtk proxy "$TEST_BIN" --ignored --exact commands::git_signing::tests::openpgp_commit_and_key_metadata_use_only_an_isolated_keyring --test-threads=1
```

## 证据摘要

| 对象                              | SHA-256                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| Dock 补丁                         | `afdf67ba93480cab8cce114b03201f76f6b47a64e16f8d40f6910b3e611cc0fa` |
| 活动提示补丁                      | `30176a0f7f4dc06aa85dc446110bd62fe84640931b594af3b611ed6d966bef60` |
| 执行明细与退出码                  | `fd7d13ef8e4a2ea560f2815c21165ecc58e6223b295a46af5b9f1c779b60cc85` |
| 执行前后及纯树 627 项（输出相同） | `9ee321486f1d434a6c651974ac083ebc8a09f72746d2b887f3064525698110ba` |
| 本地 AI 门禁                      | `4a327d05c55dabeb656bfeb7c00818382d7a2506df3438c448b7677395f69c9a` |
| 完整 verify                       | `2e3c0a9f8b9fd383b9c90e7589a8a3a762faad694521df777b3cf38a2ff70512` |
| 五项真实 Git                      | `ab15aa495d650cdd971aa959ac6fbb53439436e8d031dd77d7e41352b901edda` |
| N06                               | `6104752f0e1da3fc3e627c259dfa69ed8de42636391ec93c6db8b33e2e424fba` |
| Rust 测试程序                     | `d9a7d27ea5e61055336d57e2015340e9c344850c6c9ca0abe4c9c9f2dd5c7301` |
