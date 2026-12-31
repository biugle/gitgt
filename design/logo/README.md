# GitGT Logo 设计底稿

保留树形、五个等大圆点、双竖线 worktree 和分组底座。成品只用深炭灰 `#292832` 与
灰白 `#f1f0f4` 两种实色，透明版及黑白版使用同一几何。正式资产位于
[assets](../../assets/icon.svg)，本目录只用于设计留底，不进入桌面应用包。

## 设计规则

- 所有尺寸由圆点半径 r = 1 和黄金比例 φ = (1 + √5) / 2 推导，最后整体等比缩放。
- 内、外构造圆同心，半径分别为 φ²r、φ³r。上下两层树枝都是所在构造圆的精确圆弧，
  终点落在构造圆与圆点圆周的交点，不使用手工拟合曲线。
- 顶部三点中心在水平轴上：中点在两条轴线交叉处，两侧在内圆水平直径的端点。
  下部两点中心在外圆与 y = 外圆半径 / 2 水平线的交点，左右对称。
- 线宽为 2r / φ²；双竖线中心相距 r，净间隙为 r / φ³。
  横线位于两竖线可见开口的正中，与竖线同粗，用最小改动保留抽象 B 的拆字提示。
- 底座宽为 2φ²r，高等于线宽，圆角为底座高度 / φ³。圆角小于底座高度的四分之一。
- macOS 程序坞单独把外框与图案整体缩放到 90%，保持画布中心不变；外框占画布宽度
  81.5625%，与用户提供的相邻程序坞图标尺寸对齐。其他平台保留标准外框尺寸。
- 深色框边长 21.75，图案边界正方形边长为 21.75 / √φ。
  四边留白均为 2.325604（24 单位画布），两边界正方形面积比为 φ。
  这个面积比指边界，不代表实际填充面积；横线居中使用二等分，不宣称黄金分割。

## 留底文件

| 文件                                                                               | 内容                                                   |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [construction.svg](construction.svg)                                               | 成品叠加构造圆、水平交叉线、中轴、圆角辅助圆与留白边界 |
| [wireframe.svg](wireframe.svg)                                                     | 纯线稿：分枝中心线、圆点轮廓、节点中心十字与交叉线     |
| [geometry.json](geometry.json)                                                     | 可重算的完整几何参数、节点及交点坐标                   |
| [iterations/00-canopy-b-experiment.svg](iterations/00-canopy-b-experiment.svg)     | 未采用的树冠 B 连接试稿，保留探索过程                  |
| [iterations/01-golden-circular-nodes.svg](iterations/01-golden-circular-nodes.svg) | 黄金比例与等留白版本，上枝为直线，未加横线             |
| [iterations/02-centered-crossbar.svg](iterations/02-centered-crossbar.svg)         | 增加双竖线中间横线，上枝仍为直线                       |
| [iterations/03-circular-canopy.svg](iterations/03-circular-canopy.svg)             | 当前版本：上下枝均为圆弧，圆点落在明确的轴线/圆形交点  |

[成品预览](previews/icon-standard.png)、[macOS 程序坞预览](previews/icon-macos.png)、
[构造图预览](previews/construction.png)和[线稿预览](previews/wireframe.png)是本轮 SVG 的
256px 导出，便于快速查看；精确编辑和后续重新导出以 SVG 为准。

用户提供的原始参考截图保留在本地 `references/` 目录，已从 Git 提交和发布内容中排除。
公开留底包含原创 SVG、几何、构造图和线稿；不会发布用户桌面截图。

## 重建

唯一生成源是 [scripts/logo.mjs](../../scripts/logo.mjs)。运行
`rtk proxy node scripts/logo.mjs`，同时生成正式 SVG、当前几何、构造图、线稿及当前圆弧版快照。
应用和官网直接引用 `assets/icon.svg`。生成器保留源码、探索稿、前两份迭代草图和用户参考。
格式化生成的 JSON 后，运行 `rtk proxy node --test scripts/logo.test.mjs` 验证圆形交点、留白、比例、
横线位置和生成结果，再按 [图标文档](../../docs/logo.md) 导出原生图标。

辅助图中的蓝色和黄色只用于解释构造；成品继续保持两种实色。各 SVG 可独立打开、放大或导出，
没有字体、外部资源、滤镜或动画。
