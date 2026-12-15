# Windows x64 · F 整套门禁逐段复核与 FT 定向复验

2026-12-15，UTC+8。下列“完成”是对应阶段退出时间。仅在隔离合成仓与本地 origin 测试，未操作个人 Git 身份或密钥、真实远端、生产环境或发布包。验证目录与编译缓存均在正式工程外。

## 对照边界

- F：以 Mac 提供的 627 文件清单逐字节核对，清单 SHA-256：2b54c21057575636c9f4c2838211c95fd589f626b5e31c2e2410d7afd25d7931。包含首行定位竞态修复。
- FT：同样 627/627，清单 SHA-256：73ddea29bf364d247a2c3d8c42a9f901c9a1d8c49c5e8421572db4e6a6045314。差异恰为 8 种语言的 20 → 30 秒提示、对应单测、更新记录与 Git 文档；未改 Rust、视图状态或计时阈值。
- 以 Corepack 和 pnpm.cmd 执行（该 Windows 主机没有 rtk）；Windows SDK + VS 2022 x64 MSVC，Rust 与 TypeScript 串行。Cargo 仅离线，依赖按锁文件解析；无私人 Git 配置。check:ai 的固定版本 Knip 由 pnpm dlx 执行，不将其描述为纯离线验证。

## 结果与可重放顺序

1. F：check:ai 先行。6 个项目技能核对通过，Knip 6.50.0 无候选输出。verify 的格式、5 目录 8 语言 1,133 词条、类型、104 文件 461 个前端测试、脚本 46/46、运行时合同与 Rust 检查先通过。
2. **原始 verify 非绿**：Rust 首轮 211 通过、2 失败、5 默认忽略。sign_off_is_opt_in_and_uses_the_effective_commit_identity 和 ssh_signing_is_explicit_verifiable_and_never_falls_back 两者均涉及有效提交者署名。隔离进程预设的 GIT_AUTHOR/COMMITTER_NAME/EMAIL 覆盖了临时仓自行设置的身份。清除这四个进程变量，保留全局和系统 Git 配置隔离，源码及断言不变，从 pnpm test:rust 整套续跑：213/213，5 个显式夹具项另测。接续 build:assets、site:build，均通过。
3. F01：首次生成的 history 副本只有一个标签，前置规模检查即停，未拿小仓跑断言。改用事前校验的全量合成仓再次执行 scripts/git-acceptance-prepare.py；新临时副本干净，2,001 个标签、5,028 个引用，HEAD 09b10811。只在这个副本上设置 GITGT_ACCEPTANCE_ROOT，再执行 cargo test --manifest-path src-tauri/Cargo.toml --locked --offline ds_web_ -- --ignored --test-threads=1。覆盖冲突及 rebase 方向、图分页/筛选/标签、工作树生命周期和保护、变基与重置恢复、状态/行级提交/stash/标签和分支，5/5。
4. FT：锁文件离线安装，i18n、format:check、typecheck 通过。pnpm exec vitest run --maxWorkers=1 src/features/git/i18n src/features/git/components/GitGraphNavigation.test.tsx src/features/git/components/GitGraphView.test.tsx，4 文件 23/23。FT 定向检查不是最终整合代码的 check:ai → verify，也不代替原生交互。
5. FT 与 F 的桌面首载 gzip 都为 39,403 / 39,936 B；总量 FT 442,635、F 442,761 / 524,288 B。两者站点 JS+CSS 44,495 / 49,152 B，截图 484,630 / 1,048,576 B。站点预算不代表网站实机完成。
6. FT：VITE_GITGT_DEVELOPMENT=true、dev.gitgt.desktop.development 覆盖，Cargo --release --locked --offline --features tauri/custom-protocol 构建。未插观察器的 Dev 可执行文件 PE-x64，9480704 B，SHA-256 b6866d35cb425893875c2788c8cb3b2eec5ff2e9b15f7f75fa76f3308c5996b0。不代表签名升级或实际用户发布。

## 可复核原始证据

| 版本/步骤                | 完成     |     秒 | 退出 | 本机原日志 SHA-256                                               |
| ------------------------ | -------- | -----: | ---: | ---------------------------------------------------------------- |
| F / check-ai             | 09:52:23 |  14.42 |    0 | 75355972ca6cdcbd39727a13dd3bda4d4c8aa8fc9f2b80d5984561898de8e8d6 |
| F / verify               | 10:01:07 | 476.95 |  101 | 3111b8fcc08db32202804e49bee4d6732255c8671a838230924cd3057e408eb5 |
| F / rust-retest          | 10:03:32 | 114.98 |    0 | 7aa086d2b2bdc766725ef75685bede49dfb9de4129a29ae99e64ede0f770d52d |
| F / assets               | 10:03:35 |   2.41 |    0 | aa9992b7b239eaa1c9c8b81373639531725cdddde8c3f72cab36beb89a341e51 |
| F / site-assets          | 10:03:36 |   1.08 |    0 | 15b7e32741b4544e5d5bcd2854609bdc1cc380b3d2b4ff89e9dfb13d6b8a50c5 |
| F / prepare-full-fixture | 10:05:37 |   2.04 |    0 | a1fa3913e91ff95e8bfe261150be57f3ecb1fc0472019236e5344fa3b84514ce |
| F / rust-optin           | 10:06:25 |  48.04 |    0 | db3371fce02da079da9acc58d769df4a3a38c8df2bdb010883a470fac7d1260e |
| FT / offline-install     | 10:06:33 |   3.96 |    0 | 1aed678eae06379b16bbc867911bf592664ca798068f1ae0802296b8d9cc2432 |
| FT / i18n                | 10:06:34 |   0.89 |    0 | b21753e905a95f7ab53f9ec4c95f3b4d22b3e09f0465a4b5f14806e17ee5a066 |
| FT / format              | 10:06:44 |  10.18 |    0 | f2387aefc2587bf0b9a6013a9347812dd59919554c65e377b691fc55a372a758 |
| FT / typecheck           | 10:06:56 |  11.77 |    0 | d78ed4f3dc97a78b0945e8c25b0f0a113b8626c893f4f825dc0d8ea98bb80691 |
| FT / delta-tests         | 10:07:17 |  21.86 |    0 | 488fc5ba70eca83b11df9c4479574ee081a0e59dae57f7dfb1ecdf980e16d730 |
| FT / assets              | 10:07:20 |   2.13 |    0 | e4924d48166911442f81e024be140cba617345a00a22a5b24a982ac628fdabda |
| FT / site-assets         | 10:07:21 |   1.08 |    0 | e5b2d81af24653247e9d9f980d33d01d25f90d46b69dbc6a02d6dfcb704bbb47 |
| FT / build-dev           | 10:07:23 |   1.77 |    0 | 11f4dc0733b3f74dd0dc971895886438787bc8056bb32c7587b9c21cf2a8ab30 |
| FT / release             | 10:11:06 | 222.24 |    0 | 320267e1fd9e0101da2d1d391155d2c8b41e4735a83587c5743777d7683fcf41 |

原日志与无须提交的临时仓、缓存、可执行文件保留在本轮 Windows QA 隔离区，正式源码中不携带这些产物。整合后的最终门禁与 OS 实操另核；不以此表覆盖性能差异、未运行场景或较晚的代码改动。
