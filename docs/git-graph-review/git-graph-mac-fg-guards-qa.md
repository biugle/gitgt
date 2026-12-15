# GitGT · Git-flow 拦截与错误反馈

2026-12-15，UTC+8。Mac ARM64，M1 Pro，macOS 27.2.1，WebKit 22625.2.8.11.9，GitGT 0.1.10。此处是使用 QA 身份、临时 HOME 和独立 WK 数据区的 Universal 开发应用。真实默认 Git 与 Rust 命令、真实 WKWebView 组件；测试进程内观察脚本驱动交互，不模拟网络，不操作日常仓库，不等同于物理键盘、鼠标或签名发行包。

- 627 项源码清单 SHA-256：`1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6`。QA 构建另设测试专用应用名与标识、测试驱动注册及观察脚本。
- 应用主程序：`cb3629b5d27a80d246d1aa11a8b312cf1255c534cc68165a050ab67aa9f34eb1`。
- 应用探针：`1c4a1eb1f14a763f8291ecbe383c9d89df0da1fcc3b95678949775c078f1e855`。
- 测试结果摘要：`e4c597fdd91637f8ec5ce9de0b44b49ca4570c1cafe883be130d45fdb21985d9`。
- 实际 CSS 视口宽 / 高 / DPR：[1440, 875, 2]，可见性记录：['visible']。

## 原值保护与可理解的提示

原有错误消息缺失并不是历史图几何引入的问题。已有独立组件对照；本次另在 Mac 上检查英文原生流程。相对 F+ 仅变更 8 语言目录、1 处测试、2 处说明。未改变错误码、拒绝条件和 Git 命令。

只用无远端的独立临时仓。应用内分派“打开 Git-flow”的菜单事件，随后点击真实界面元素、进行确认；不是通过系统菜单物理点击。逐案比较操作前后的 HEAD、分支和引用、索引条目、短状态、MERGE_HEAD 和配置文件存在性。最后一例另比较链接本身和哨兵文件。

| 条件                         | 错误                 | 命中的英文提示                                                                                      |
| ---------------------------- | -------------------- | --------------------------------------------------------------------------------------------------- |
| 未提交改动，开始特性分支     | `dirtyWorktree`      | The working tree has uncommitted changes. Resolve any conflicts, then commit or stash your changes. |
| 存在合并中状态，开始特性分支 | `operationActive`    | A Git operation is in progress. Finish or abort it first.                                           |
| 结束版本分支，目标标签已存在 | `tagExists`          | This tag already exists. Check the tag and the Git-flow plan before continuing.                     |
| 读取向导配置，遇到符号链接   | `symlinkUnsupported` | This operation does not support symbolic links. Check the path and file type.                       |

四个场景均保留原状态；此处不推定其他 Git-flow 正向路径、另外七种原生语言或最终发布门禁已重跑。
