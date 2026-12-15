# GitGT 历史图验收日志

记录时区：北京时间（UTC+8）。需求和发布门槛见 [几何改造规格](../git-graph-geometry-polish-spec.md)。此处记录实测、失败、重跑和缺项，旧报告是其所在候选的历史证据，不能替代最终版验收。

## 2026-12-15：36 路连续汇入修正（静态检查）

- 36 路示例的四个相邻节点同时汇入与分出，原有处理会退回整段曲线。仅对同列、同色且通过真实第一父边相连的连续混合节点启用短圆角和直线；其余组合保留原判定。路径与路径可以交叉，不作避让。通过线的端点必须位于本行真实提交点的同侧才采用新路径，不新增全图避障。
- 保留提交、父边、车道和叠色顺序。添加源代码回归用例，覆盖原 36 路结构、偏移位置、正反日期顺序和三种行高；本次不运行用例或实机复测。
- 基于最新上游 `ec607af` 同步。上游的分支、标签筛选恢复与本地的未提交行跳转一并保留；只有定位到正确提交且放开了指定引用的候选筛选才会生效。

## 2026-12-15 16:32：交付决定

- 按要求基于最新 main 交付源码，不再追加原生验收或性能复测。早期候选的结果只适用于各自的源码指纹。
- FY 日期列候选已通过 macOS 和 Windows 源码门禁及构建；合入的上游基础为 `ed6372a`。冲突解决后仅检查了两个 TypeScript 项目的类型、八种语言的目录和 Git 补丁空白；未跑验收或性能复测。
- 最终版 Dock、Windows 100% 缩放及双端原生性能复测未执行。对照中曾出现慢尾，保留原记录，不标记通过。
- 本次只交付源码和验收记录，不打发布标签，不发布安装包。

## 2026-12-15 11:37：阶段进度

| 项目            | 具体操作与结果                                                                                                                                                                                      | 状态                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Windows 原生 C3 | 昨夜最终配对中断，当前补到 A/C3 共 124 条有效交互。完整稳定落点无回退；同窗热开首行中位 91.3 → 100.65 ms（+10.24%），P95 120.1 → 109.2 ms。首行与视口变化同帧，正分离排查，不能按完整落点成绩代替。 | C3 已采样，最终版待验                                                                             |
| Mac 原生 C3     | 默认窗口 24 次、48 次刷新、11,520 个主动滚动间隔；两版滚动 P95 均 19 ms。首轮暖档差异读取偏慢，24 次独立暖档复跑配对中位 -3.7%，未复现原回退。                                                      | C3 已采样，最终版大/小窗 48 次已跑，高负载不代替低负载                                            |
| 回顶部竞态      | 点回顶部后，在途跳转或筛选结果可能把页面拉回深处。旧与新版本对照，修复前 5/5 复现，F 版 5/5 原生通过；17 项图与导航定向测试通过。                                                                   | Mac F 通过；Windows 复验中                                                                        |
| Mac F 自动门槛  | `check:ai` 后跑 `verify`：前端 461、脚本 46、Rust 常规 223；附加 6 项通过。Windows 先前 Rust 首次有单例受测试进程模拟作者污染，去掉该覆盖后按原断言复跑。                                           | Mac F 通过，Windows 已修正环境并通过 F 和 F-flow（F-flow Rust 213/213，另 5 项在 F 独立夹具通过） |
| OpenPGP         | Mac 的 C3、F 分别用隔离 Ed25519 密钥真实签名/验签；坏密钥不改变 HEAD 或暂存区。测试后清理密钥和代理。                                                                                               | 对应候选通过                                                                                      |
| 超时提示        | 历史图确等约 30 秒，但原提示写 20 秒。F+ 只改八种语言提示及相关测试、文档，不改实际超时。Mac 原生验证超时、取消、错误后可重试；文案定向测试 52 项通过。                                             | 定向通过，双平台最终验收中                                                                        |

## 2026-12-15 12:15：恢复复测

- [Windows V6 原生 ABBA 对照完成](git-graph-windows-ft-v6-abba.md)，72/72 条定位、文件、差异和焦点符合预期。线性仓库切到密集仓库 P50/P95 从 778.05/922.4 ms 升至 956.35/1102.4 ms，仍未过性能门槛。差异就绪到稳定的中位数从 249.1 ms 升至 399.5 ms，正定位原因。
- [Mac 七次低载预检](git-graph-mac-p01-midday.md)未达标。独立补测发现 Dock 项目标题会吞掉字面 `&`；[菜单对象复测](git-graph-mac-dock-object-qa.md) 记录了原版 142/242 不符、隔离修正后 242/242 正确及 4 个 Rust 定向测试。尚未实际操作系统 Dock，也未把补丁合入正式工作区。

- [排序提示复现与独立修正](git-graph-active-tooltip-qa.md)：Windows 原生发现状态标签滞后；Mac 真实 React 组件无窗口复现，定向 3 轮共 21 项和扩展 62 项通过。Windows 原生修正版仍需复测。

- [Windows V7 性能对照](git-graph-windows-ft-v7-abba.md)另跑 48/48 次，线性→密集 P50/P95 为 −0.23%/−3.47%，未复现 V6 超限；两轮结果都保留。稳定前等待发生在分页控件禁用期间。另见 [Windows FF 原生界面](git-graph-windows-ff-native-qa.md)。

- [Mac 12:43 低载准入通过](git-graph-mac-resize-preflight.md)，但专用桌面的候选窗口没被原生控制找到，已安全退出；列宽界面补测及正式性能采样未开始。

- FX 合并清单两平台均为 627/627；[Mac 源码门槛](git-graph-mac-fx-source-qa.md)与 [Windows 源码和 125% 实机复测](git-graph-windows-fx-gates-native.md)通过。Windows 鼠标与键盘均已验证排序气泡、辅助描述修正，另覆盖 64/65 父与密度重启。实际 1×、Mac 原生补跑及最终上游复验仍未完成。

## 2026-12-15 13:41：图列复测与 1× 状态

- [Mac 列宽实机、表头对齐和 FX-date 门禁](git-graph-mac-grid-qa.md)：C3 实机拖列、滚动、初始化及恢复已留证；新补丁在离屏 WebKit 72 组对照使 ID 偏移从最大 16.97px 降到 0，且 Mac 精确候选门禁通过。Windows 正顺序复验。
- [Windows 1× 可操作条件](git-graph-windows-scale-preflight.md)：系统设置访问未获准，未改显示设置；13:34 核实仍为 125%，QA 与对应 WebView2 均已退出。

- 最新日期列候选：Mac [Universal QA 构建与本机签名](git-graph-mac-fdate-package.md)通过；Windows [精确清单、源码门禁及 x64 构建](git-graph-windows-fy-date-gates.md)通过。两个新包都未启动实际原生界面；1×、Dock 和原生低载性能仍待测。

## 从这里查原记录

- [几何设计与离线演示](overview-design.md)
- [Windows FTb 原生对照（反向未完）](git-graph-windows-ftb-switch-v6-partial.md) · [Windows FS 测试差量](git-graph-windows-fs-delta.md)
- [Mac 五次低载预检与剩余原生门槛](git-graph-mac-native-pending.md)
- [Mac 原生主题和 Retina](git-graph-mac-fg-retina-qa.md)
- [Mac 远端和标签定位](git-graph-mac-ft-refs-qa.md)
- [Mac Git-flow 原生保护](git-graph-mac-fg-guards-qa.md)
- [Mac FS 后台全门槛：失败复现、修复和复验](git-graph-mac-fs-source-qa.md)
- [监督、失败与重跑时间线](git-graph-supervision-log.md)
- [Windows 候选文件、失败复跑及构建](git-graph-windows-ft-source.md) · [F-flow 全量验证与断线复跑](git-graph-windows-ff-gates.md)
- [C3 历史验收台账](git-graph-c3-gate-map-v4.md)
- [Windows C3 原生切仓与首行 124 条实测](git-graph-windows-c3-switch.md) · [滚动与刷新](git-graph-windows-c3-perf-dev.md) · [启停及资源](git-graph-windows-c3-startup.md)
- [Mac C3 常用窗口同机对照](git-graph-mac-c3-p01-qa.md) · [暖档复跑](git-graph-mac-c3-warm-controls.md) · [原生补验](git-graph-mac-c3-native-qa.md)
- [Mac 回顶、超时及取消的复现与复测](git-graph-mac-f-navigation-qa.md)
- [Mac F+ 常用窗压力对照](git-graph-mac-ft-p01-qa.md) · [最小窗口压力对照](git-graph-mac-ft-p01-mini-qa.md)
- [Git-flow 失败原因与八语文案验证](git-flow-guard-regression.md) · [Windows 定向验证](git-graph-windows-ff-locale.md)
- [Mac C3 签名](git-graph-mac-c3-n06.md) · [Mac F 签名复测](git-graph-mac-f-n06.md)

FS 目前是最新的源码门槛候选，只改变 F-flow 的测试等待，运行时代码不变，清单 SHA-256：`2178bf44cf6e484200471440fac86d22b5de58499517f76011cb163363e1bbfa`。F-flow 是从 F+ 加入守卫文案后的候选，源码清单 SHA-256：`1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6`。F+ 源码清单 SHA-256：`73ddea29bf364d247a2c3d8c42a9f901c9a1d8c49c5e8421572db4e6a6045314`。报告中的 B01、C2、C3 与 F 不等于 F+。在下述交付决定以前，未提交或推送。原始屏幕记录、开发机私有路径和临时密钥不进仓库；测试统计、复现步骤、故障处理和校验摘要保留在这里。
