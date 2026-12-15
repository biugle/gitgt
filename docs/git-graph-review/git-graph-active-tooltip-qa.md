# GitGT · 历史日期排序的悬浮提示与辅助说明

2026-12-15 12:20–12:26（UTC+8），macOS arm64，Vitest 5.1.2 / jsdom。**这是无窗口的真实 React 组件及共享浮层验证**，Git IPC 和窗口尺寸使用测试夹具。未启动 Windows WebView2 或 macOS WKWebView，不将 DOM 的 title 当作最终系统辅助功能树的实测结果。

## 问题与归属

日期栏显示的是**当前选中的排序方式**，不是下一次点击的动作。默认「时间倒序」，按钮的 `aria-label`、`data-tip`、`title` 与列头 `aria-sort`、箭头及右键菜单勾选项一一对应。点击后新排序的加载提示先出现，旧图和旧行一起保留，待结果返回后再一起替换。本文在新结果稳定后检查提示，排除过渡态。

旧版 `src/shared/tooltip.ts` 进入时取走标题，延迟 400 ms 却继续使用刚进入时的文本；退出时无条件写回旧标题。即使排序按钮本身已正确更新，浮层和退出后的标题仍然过时。**无需假设操作系统缓存就能复现**；这也意味着只改 Windows、交换两个翻译，或只在日期栏隐藏 title，都不是根因修复。

## 可复现操作

1. 使用 `GitGraphView.test.tsx` 已有排序场景：挂载真实 `GitGraphView`，8 条合成提交，首行短 SHA 为 `10000000`。将正序读取延后，安装真实 `installTooltips`。
2. 在倒序按钮上按 `pointerover → pointerdown → focus → click` 触发排序。确认加载时图和列表未各走各的。交付延后的反序页面，验证全部 SHA 和首行 `80000000`，再检查列头与按钮状态。
3. 中文对照探针提前加载简体中文目录并在隔离的偏好夹具固定 `gitLocale=zh-CN`。等待超过 400 ms，读取 `role="tooltip"`、`aria-describedby`、`title`；随后移到正文，再次经过按钮，末尾使其失焦。探针与原始日志不打进应用或正式测试。英文及一次语言切换也复现同一旧值覆盖。
4. 持久化的真实图回归不等待墙钟：直接检查图已切换、离开日期栏后最新 title 仍然正确。延迟期间、浮层可见期间及同一事件内的变更由共享层测试以可控时钟覆盖。

| 中文场景检查点                                                   | 未修 FS      | 单独应用提示补丁 |
| ---------------------------------------------------------------- | ------------ | ---------------- |
| 点击前，倒序，首行 10000000                                      | 时间倒序     | 时间倒序         |
| 正序页面到位，首行 80000000，列头 ascending，按钮名称和 data-tip | 时间正序     | 时间正序         |
| 焦点触发的 400 ms 浮层                                           | **时间倒序** | 时间正序         |
| 首次移开后 title                                                 | **时间倒序** | 时间正序         |
| 再次进入后的 400 ms 浮层                                         | 时间正序     | 时间正序         |
| 失焦后 title                                                     | **时间倒序** | 时间正序         |

旧 3 个断言失败，修后为 0。对照中没有替换按钮实例。修后浮层显示期间 title 暂为空串，以避免与浏览器原生气泡重叠；说明关联到当前浮层，移出时还原最新标题并解除临时关联。

## 改动及资源边界

唯一生产代码变化在 `src/shared/tooltip.ts`，图的排序算法、数据读取、渲染、键盘行为和翻译均未更改。另含共享测试、图测试、DESIGN 及变更说明。

- 一个委托层只建一个 MutationObserver，不对每行绑定，不扫描页面，不启动轮询。进入时仅观察当前控件的 title、data-tip 和 aria-label；用空字符串暂时抑制已有的原生标题，保留“移除属性”与“原本就是空串”的区别。写入临时值前断开观察，避免自反馈。
- 保留原有 400 ms 延迟；到时重新从目标读取内容。显示期间属性变化时才重新取值，文本确有改变才修改气泡并重新定位。显示后额外观察该控件直接父节点的非递归子项变更，目标直接被移除或换父节点时清理。
- 切换目标、离开、Esc、焦点转移、滚动、窗口变化或终止时，检查尚未分发的标题变更，再断开观察、释放计时器、移除气泡。已有互动浮层选择和延迟关闭规则不变。
- **边界**：待显示时会检查 isConnected。显示后若仅有更上层祖先从文档脱离，而直接父节点子项没改、也未发生任何退出、属性变更或终止事件，不会立即收到通知。没有为这个边界引入整页 subtree 观察或轮询；不能将其记为已测通过。原生鼠标悬停和 Windows 辅助说明仍需在目标机复核。

## 验证结果

| 检查                                               | 结果                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------- |
| 同一组 1 条真实排序场景及 6 条共享层用例，无修复时 | 6 失败，1 通过（空标题与无标题在 Escape/blur 后可区分）                 |
| 应用修复，定向连续 3 轮                            | 每轮 7/7，无失败                                                        |
| 扩展验证                                           | 16 文件 62/62：真实图 12、图导航 5、应用壳 10、共享组件 35（含提示 10） |
| 桌面 TypeScript、5 处改动格式、回放后清单          | 全通过，执行前后 627/627 一致                                           |

定向场景覆盖键盘聚焦、鼠标经过、激活时顺序切换、实时替换或移除 data-tip、title 新增和删除、同一事件内变更后立刻退出、切至另一控件、仅 aria-label 变化、移除活动目标、原有辅助说明还原、空标题和无标题、Esc 与失焦。扩展回归中未修改的 Worktree 过滤用例仍有原来就存在的 React act 警告；本次新增及调整用例无此警告。定向重复不累加到 62 项中。这不是整个项目或合并版本的正式门禁。

复测命令（隔离副本，在项目根目录顺序执行）：

```sh
rtk proxy pnpm exec prettier --check src/shared/tooltip.ts src/shared/tooltip.test.ts src/features/git/components/GitGraphView.test.tsx DESIGN.md changes/unreleased.md
rtk proxy pnpm exec tsc --noEmit
rtk proxy pnpm exec vitest run --maxWorkers=1 src/features/git/components/GitGraphView.test.tsx src/shared/tooltip.test.ts -t 'keeps graph order aligned|live sort hints|tracks a title|respects title updates|keeps the next control|leaves empty'
rtk proxy pnpm exec vitest run --maxWorkers=1 src/features/git/components/GitGraphView.test.tsx src/features/git/components/GitGraphNavigation.test.tsx src/shared src/app.test.ts
```

## 复核指纹（SHA-256）

- FS 输入清单：`2178bf44cf6e484200471440fac86d22b5de58499517f76011cb163363e1bbfa`。
- 独立提示补丁：`30176a0f7f4dc06aa85dc446110bd62fe84640931b594af3b611ed6d966bef60`；提示候选 627 文件清单：`f46c6b656d22f08cd5f934ed6cb2502c5eeb05775f9c47ffd0a618742f01e797`。
- 中文过程原始日志：修前 `a74bf2970242ff3b62c2d5e9b6d41efff8f05b30d5a3ee91b12dbf0dcd68a565`，修后 `2e0bf980375cd057bd428aa1f6a4cfca616a9edcd73d6f1668db2b02fcdd4f1d`。
- 扩展套件日志：`ce3bd20cb8c5e0f61f3c1107d36c31d9170213b3999c6a0934cf91a5e5c0702f`。
- 独立 Dock 补丁与提示补丁仅共享 changes/unreleased.md 的两个互不重叠区段。双向应用后全部 627 项字节相同，合并树清单 `c1d19d83b3644c05c280331b4cc1ed312f9d689fca1bc37cd7f8e164db21f3be`。合并树仅校验应用顺序及内容，未在本项中构建、执行或发布。
