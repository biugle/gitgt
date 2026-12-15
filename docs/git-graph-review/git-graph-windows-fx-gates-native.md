# GitGT · Windows x64 · FX 合并门禁、原生提示与边界复测

2026-12-15（UTC+08）。适用对象：独立 FS → Dock → Tooltip 候选。未修改日常工作仓库，不表示已合入最新主线或已具备提交条件。

## 可追溯性与构建

- FS 清单 SHA-256：2178bf44cf6e484200471440fac86d22b5de58499517f76011cb163363e1bbfa；合并清单：c1d19d83b3644c05c280331b4cc1ed312f9d689fca1bc37cd7f8e164db21f3be。源文件 627/627 全匹配，补丁逐一校验及 git apply --check，复验前后均确认哈希。变更仅六处：`DESIGN.md`、`changes/unreleased.md`、`src-tauri/src/native_menu.rs`、`src/features/git/components/GitGraphView.test.tsx`、`src/shared/tooltip.test.ts`、`src/shared/tooltip.ts`。
- Dock 补丁 SHA-256：afdf67ba93480cab8cce114b03201f76f6b47a64e16f8d40f6910b3e611cc0fa；Tooltip 补丁 SHA-256：30176a0f7f4dc06aa85dc446110bd62fe84640931b594af3b611ed6d966bef60。
- x64 MSVC、锁文件离线安装，pnpm.cmd（Windows 无 RTK），Dev 专用应用标识；先 check:ai，再隔离编译原生包，再清除 Dev 覆盖参数执行完整 verify。Git 配置和身份隔离，协议仅 file。无生产操作、无全局 DPI/用户设置变更。原生功能演练不是性能数据；与编译同机时不作性能判断。
- 原生 Dev 为未插桩 cargo build --release --offline --locked --features tauri/custom-protocol，PE32+ x64、9480704 字节，SHA-256：b570b59f746676ce1b0cf07379ab98165afaeb1ebe1bf9cd6f24e5be0a604416。

| 步骤       | 结束时刻 | 用时（秒） | 退出 | 本地日志 SHA-256                                                 |
| ---------- | -------- | ---------: | ---: | ---------------------------------------------------------------- |
| install    | 12:34:20 |       3.64 |    0 | 967093412372bb6e2ac12a823f52a6314011408efc1ca8fd61f4773794d1f8c3 |
| check-ai   | 12:34:24 |       4.13 |    0 | a6af36ff641fcf9003b8a70819ec4840f93ac649edb9652ef042d17ebb97d672 |
| build-dev  | 12:34:26 |       2.01 |    0 | 2e062ed1d690bf75156aff24f256671802f03effebc37b4b49324dbcb05ae70f |
| release    | 12:37:51 |     205.55 |    0 | 225884d535e69b9673835bed52f50b2058e97da5e83e32c3ccbc5455f484e207 |
| verify     | 12:45:44 |     472.11 |    0 | a0e8f96df2f1e0e7231ee8fab3cb0cc0895d2f3cd6cb8a523b219d6a36242da8 |
| rust-optin | 12:47:46 |      49.65 |    0 | a19f416aa080c90f889abdcec7e7488cc2f0f6a3865469eef51ab307081051b9 |

## 校验结果

- check:ai：6 项仓库技能检查通过，Knip 6.50.0 无候选输出。常规 verify 一次退出 0：格式、5 目录/8 语言/1137 条 i18n、双 TypeScript 工程及构建检查通过；Vitest 104 文件 469/469；Node 脚本 46/46。
- Rust 常规测试 214 通过、0 失败、5 默认忽略；另指定受控临时目录、单线程运行 commands::git_acceptance::ds_web_ --ignored，5/5 通过。夹具为 main 09b10811、2001 tags、5028 refs 的合成历史隔离副本，覆盖冲突、分页筛选标签、worktree、rebase/reset、状态/行/提交/stash/分支。两批互不重叠，不把合成测试当真实第三方私有仓库或外部签名凭据的测试。
- 警告仍保留：DockProjectAction 在 Windows 测试构建未构造，实际由 macOS 使用；构建工具另有 chunk-size、原生配置提示。主应用初始 gzip 39399/39936 B、总计 443924/524288 B；官网 44683/49152 B，截图 484630/1048576 B，均在阈值内。

## 125% 原生补测：Windows WebView2、同一浅色简中、同一组临时仓库

1. FF 先行复测。主仓库 history 的 Current 仅见 main 09b10811，点侧栏 deep-branch 自动转全部，选中 096d2de3 / reference.txt / +Fixture 1026，未检出。linked 的 Current 为 159db5ac（非主仓库），正序末页 800–870；点 deep-branch 转至全部分支 1000–1028，定位同一异分支且仍显示 linked 为当前。点定位当前分支后 159db5ac / worktree.txt / +Fixture 1027 一致。拖拽列宽 317→约 161.8→317，窄列按列界截断，不侵入提交说明，当前详情未丢。事后 Git 只读核实 main 09b10811，linked 159db5ac 仍带原有 worktree.txt 修改和 untracked.txt，detached 6edbed28。
2. 排序提示前后对照。A（perfA 86612543…，GraphView 与干净 base 同 SHA）及 FF（6f8ae43d…）均复现同一现象：时间表头已变正序，但 Description 为时间倒序，基线悬停仍出旧文字。FX 原生鼠标按下后保持指针，实际变至 1000–1028，tooltip、列标题、按钮名和 Description 均为时间正序；指针转到定位按钮后没有恢复旧值。反向回 0–200 显示时间倒序，并且保留目标行、未提交行、worktree.txt 与正确差异。
3. FX 键盘：Shift+Tab 后 Tab 返回表头，有可见焦点环和自绘“时间倒序”提示；Esc 收起且 Description 恢复。连续分次按 Enter 到正序末页再到倒序首页，稳定后辅助树都显示当前方向的 tooltip、表头和按钮描述，未带入旧方向。取新页稳定状态，不以加载时旧页当作结论。
4. 密度专项。正序 1000–1028，选中倒数第二行 159db5ac：默认→紧凑仍可见，紧凑→宽松视口改见 Fan 10–17，选中行在视口外但 SHA、详情和 +Fixture 1027 不变。A、FF 和 FX 实机均相同；A 和 FX 普通行空 scrollTarget 时不因单纯改变行高重写 scrollTop。FF 重新定位当前分支可见，FX 再排序后恢复可见。Spec 第 158 行指排序/过滤，181 行指密度、行高、重启和其他偏好；此处保留旧行为作为体验观察，不声称视口在单独切换密度时跟随。FX 退出再启动，宽松仍有勾、实测行距约 36，恢复默认约 28，原工作树和差异正确。
5. FX 边界：fan-64 首屏 0–66、图列 735、64 个分支可见，无超限告警。首父 track.txt 由 step 1 到 step 66。真机滚动并拖动父提交虚拟列表到末端，选择 64: c908dc55，文件列表变为新增 lanes/f2.txt、删除 lanes/f65.txt 与修改 track.txt；点回 track.txt，保持第 64 父提交，画面仍是 step 1 → step 66，符合夹具每支只加一个 lanes 文件、track.txt 继承根提交的设计。fan-65 为 0–67，出现“图线达到绘制上限，部分提交路径未显示。”，track.txt 为 step 1 → step 67；切回 linked 警示消失、恢复 317 图宽、正确 SHA 和文件。三次不同候选及 FX 重启均正常关闭，最后未遗留 QA 窗口。

## 适用边界

- 仅为本次增量的 125% 原生功能采样，未把 1.25× 当 1×，未改系统显示设置。FF 其他项目、V6 及 V7 切仓性能另表，不以这次测试覆盖此前不利结果。未执行外网、真实发布/更新、主线拉取或提交。所有适用门槛仍由最终同源结果汇总。

## 启动、字体、签名与退出复核

- 环境：同机 Windows 11 x64 / WebView2 158.0.4370.45，单屏 1920×1080 @60Hz，系统缩放 125%（DPR 1.25，桌面 1536×864 逻辑像素），Dev 窗口同机约 1440×824 内容区，简体中文、默认浅色。Node 24.20.0、pnpm 10.20.0、Rust/Cargo 1.100.1、Git 2.55.0.windows.5。启动为开发应用标识 dev.gitgt.desktop.development 的离线 x64 Dev release，不是签名安装包，不混同另测的标准开发服务器窗口。
- 字体：原生截图核对“时间正序 / 时间倒序”、中英混排的提交说明和分支标签、8 位 SHA、文件路径、差异和虚拟父提交列表。125% 默认、紧凑、宽松行距未见行间跨叠或方框缺字；窄栏和长引用有省略与滚动。源码默认 UI 14px、代码 12px，字族栈分别含 Segoe UI、Consolas。只记录肉眼检查和 CSS 声明，不断言每个字形命中的系统字体，未作所有字体逐一替换测试。
- Git 业务签名：临时 Ed25519 密钥测试 ssh_signing_is_explicit_verifiable_and_never_falls_back 通过，包含 verify-commit、签名块、Signed-off-by 和仓库设置不变；拒绝无效/缺失签名配置及密钥元数据用例也通过。OpenPGP 真密钥环集成用例受 cfg(unix) 限制，不计入本机 219；Windows Authenticode 查询为 NotSigned，不将 Dev 包当成已签发行版。
- 清理：每次只关闭本轮 QA 窗口，均先回欢迎页，最后应用窗口清单中无测试窗口。退出后于 12:53:09 核对本轮隔离目录 GitGT 和对应开发标识的 WebView2 进程，匹配数量 0。保留可复核日志和测试夹具；未操作用户其他应用。
