# GitGT · ARM64 集成包原生冒烟

**结果：以下受影响路径通过。** 2026-12-14，macOS 27.2.1 (26B131)，Apple Silicon，WKWebView，默认系统 Git，中文界面。仅此表中路径，不能代替全量验收、性能、完整无障碍、真 Intel、Universal、Windows 或发布测试。

- 集成基线 `352569eb5625f85b0238be8bea3e38b6a0e4a4df` 加已审工作区，包括列宽和仓库错误修补。612 文件清单摘要 `41a4a53dd8bd88f1d496d6b52d288382eec9ad6026835d83f9371cf5d14dfa42`。专用开发包只在 `app.config.json` 的 development 段设置名称和独立标识 `dev.gitgt.desktop.graphintegrated1214`，不设置 PATH。
- `rtk proxy pnpm app:build:dev -- --debug --bundles app --ci` 既有产物 GitGT QA Integrated 0.1.10，程序 SHA-256 `0cddc90ffb1285afb844d08f156e601167eaa3f4ba2672d03feb4d243997dab3`，`lipo -archs` 仅 arm64，严格签名核验通过，本地 ad-hoc，未公证。
- 用原生应用操作欢迎页和系统“打开”对话框，选择 `scripts/git-graph-regression-fixture.py` 的合成 history。1,028 条、24 路合并，main `09b10811`，无未提交；`git log --date-order --all --format="%H %P"` 去除首尾空白后的 SHA-256 为 `aca22feeadaac66092672458832f2fb263b97e701e583a4aeaf706d05b49eb95`。
- 限定专用程序绝对路径后检查 libproc 元数据，主进程为 `0x0100000c`、flags `0x4084`，未设置 P_TRANSLATED；抽样捕获 6 个不同 Git 子进程，均是 `/usr/bin/git`、arm64。该计数不是所有调用次数。

| 操作                      | 原生观察                                                                                                                                                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 默认打开并选中顶端        | 显示 Main showcase、24 lanes converge 与 Fan 24，首项 `09b10811` 使用 `current.txt`，新增内容 `fixture 1028`。                                                                                                                                                  |
| 选择 Fan 24               | SHA `3e055bce`，文件换成 `lanes/1024.txt`，差异为 `fixture 1024`。                                                                                                                                                                                              |
| 选择父提交 → 定位当前分支 | 先选中 `8ba18f2f` Graph sample 1000，`sequence.txt` 的差异含 `fixture 1000`；再返回 main `09b10811` 与 `current.txt` / `fixture 1028`。                                                                                                                         |
| 侧栏查分支与历史范围过滤  | 侧栏的“所有分支”选择器预览 deep-branch，定位至 `096d2de3`；关闭后用顶部历史范围控件（Picker 的辅助功能名“分支图”）分别选择 deep-branch、所有分支。恢复后仍选中 `096d2de3`，文件 `reference.txt` 与 `fixture 1026` 一致。二者不是同一控件。                      |
| 自动列宽与手动调节        | 上述全范围 → 单分支 → 全范围时，辅助树的图列/说明列读数分别为 317 / 425.1094、76 / 666.1094、317 / 425.1094，和为 742.1094 CSS 像素；提交 ID/人保持 90/180。图列分隔条获得焦点后按向右方向键，317 → 327，说明列不变；双击实际分隔条恢复至 317，选中和详情不变。 |
| 退出                      | 快捷键退出，应用清单与精确路径进程核验均未发现残留实例。二进制、输入清单、仓库 HEAD、图摘要及干净状态前后相同。                                                                                                                                                 |

未测试真人拖动和 VoiceOver 语音播读。错误分支由另一份 Rosetta 记录说明；此处的成功是 ARM 原生默认系统路径的实际结果，并非手动替换 Git 后的诊断结果。未修改日常仓库或系统配置。
