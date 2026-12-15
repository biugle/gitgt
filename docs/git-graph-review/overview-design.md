# GitGT 提交图：设计、演示与验收留档

这份目录只收 Markdown、离线 HTML 和 SVG；不参与应用或官网打包。这里没有用户仓库内容：提交、分支、文件和障碍都为合成数据。用户确认的是整体 UI 和线条方向，不等于已通过发布门禁。

| 文件                                                                           | 用途                                                                                                                          |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| [同组拐点 HTML](aligned-shoulders.html) · [SVG 对照](aligned-shoulders.svg)    | 用产品的 GraphLayer 实际路径展示同高拐点。HTML 可切换日期顺序、行高和深浅色，并对照几个旧版。SVG 虚线只标中点，不是产品装饰。 |
| [局部避障 HTML](obstacle-study.html) · [SVG 对照](obstacle-study.svg)          | 单独的几何研究，展示压过圆心、擦边、两个独立障碍及净空足够。没有接入产品。                                                    |
| [几何与交互决策](design.md)                                                    | 规则、理由、适用范围和保持不变的行为。                                                                                        |
| [性能 A/B 实测](git-graph-ab-evidence.md) · [复跑方法](git-graph-ab-replay.md) | 两轮原始样本、匹配版本、对比口径与未过性能项。                                                                                |
| [完整回归台账](../../changes/git-graph-polish.md)                              | 可重复测试的入口、用例矩阵、已执行证据和未通过的门禁。                                                                        |
| [生效的提交图规范](../git-graph.md)                                            | 生产行为，以此为准。                                                                                                          |

打开 HTML 不需要服务器、依赖、登录或网络。图库标题、对比排版和示例编号是演示外壳，不是应用界面。可用合成 Git 仓库从真实提交重新验证图和定位：

```sh
rtk proxy pnpm exec vitest run --maxWorkers=1 \
  src/features/git/lib/gitGraphLayout.test.ts \
  src/features/git/lib/gitGraphGeometry.test.ts \
  src/features/git/lib/gitGraphLaneReplay.test.ts \
  src/features/git/components/GitGraphView.test.tsx \
  src/features/git/components/GitGraphNavigation.test.tsx
rtk proxy python3 scripts/git-graph-regression-fixture.py
rtk proxy pnpm check:ai
rtk proxy pnpm verify
```

原生测量、跨平台实机和打包签名不能从这两个演示推断。未完成的项在回归台账保留，不能以旧结果代替。保留测试脚本在仓库原处，不在本目录复制代码和依赖。
