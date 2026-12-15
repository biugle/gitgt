# GitGT · C3 Mac 源码和产物核验

2026-12-15 00:46，UTC+8。C3 在原 C2 的独立副本上应用经审阅的 M16 本地标签事务补丁，9 份文件变化；C2、原始测试数据和日常仓库不动。本报告不包含启动新包后的原生验收。

## 可复查的输入

- M16 补丁 SHA-256：`ff048e6a5ab72c506f38fadbc4c42ece8e922bb7b080c5eb68da9408708d70d4`。
- 双平台同名 612 项清单 SHA-256：`4d3e5ac45572d66becab1773b290e9ecf96b7bb625dc087504c1ade4e77df798`。本报告不代替 Windows 侧逐项复核。
- 追加既有 15 份证据后的 627 项清单 SHA-256：`2f76df026c441546c25aeba01fbac0a18d2e7fd67c11e67addbe24151364bdc3`。构建和清理全程均核对。记录在独立目录，不改变被测输入。

## 结果

1. **C3-M01 · 基础门禁通过。** arm64，Node 24.22.3、pnpm 10.20.0、Rust/Cargo 1.100.1、Apple Git 2.54.0。按顺序执行 `pnpm verify` 和 `pnpm check:ai`。格式、八语言 1,133 条、两个 TypeScript 工程、104 份前端用例文件 458/458、脚本 46/46、源码及品牌合同、Rust 格式与检查均通过。Rust 默认 223 通过、0 失败、6 忽略。六项工程技能核验通过，Knip 6.50.0 未列出候选。保留 Vite 现有大分块及后续原生配置加载提醒。
2. **C3-M02 · 补跑五项通过。** 本地临时历史副本、本地裸库，禁用外部传输和全局 Git 配置。通过原生工作树、变基和重置、冲突双方、状态与提交/储藏/分支/标签、分页过滤与标签。5,028 条引用、2,001 标签；3 页各 200 共 600 个不同提交，轻量模式 100、标签 200，SHA 搜索命中。剩余一项 OpenPGP：未发现所需 GnuPG 工具，未运行，不计通过。
3. **C3-M03 · 生产静态产物通过。** 桌面首屏 39,404/39,936 B（剩 532 B），合计 442,639/524,288 B；网站 44,495/49,152 B，截图 484,630/1,048,576 B。桌面 122 文件共 2,986,741 B，网站 20 文件共 607,520 B。28 个非运行期标记无命中，无符号链接或源码映射。运行依赖 5 个，核对 240 个相对文档路径，不含联网或锚点核验。
4. **C3-M04 · Universal QA 开发包通过文件检查。** 在另一目录只调整开发应用名和标识。以 `pnpm app:build:dev -- --target universal-apple-darwin --debug --bundles app --ci` 构建。主程序 SHA-256 `8aa2399f8b458384ed57fba1ff1dfbbe15ed6677d335671c850fa2ad97dbe6d5`。lipo 逐一验证 arm64 和 x86_64，codesign 严格校验全部架构通过，仅临时签名，非开发者签名、公证或 Release 产物。
5. **C3-M05 · 隔离目录清理通过。** 6 个生成目录移至候选之外，627/627 文件字节匹配，未发现多余文件、符号链接或空目录。

## 不计入通过的部分

本次未把 C2 已做的 MAC-N01、原生菜单、性能诊断当成 C3 结果。M16 尚需在 C3 原生窗口验收标签删除、历史展示和持久化。实体 Intel 豁免不等于通过；Rosetta 默认 Git 限制仍在。此报告不能替代 Windows、剩余原生与性能、最终同步和实际工作区核验。未提交、未推送。

## 独立记录摘要（SHA-256）

- verify.log：`25a0f7befadb8555c7186b35ea5d9e2a49bb7fdf88353c647506d6fad416c4b3`
- check-ai.log：`b71363d170bac4a40d448be7d3e7805329ae11541446747d0f32f0543a3df554`
- five-opt.log：`ef94ae7e7bdc7f0d7baa7ad8be8d47ea03f3dcad5e76e7429a47dc3545f8aeae`
- inventory.log：`fe6a703cc3725dfeea5568c9b593e2ccf4e4dc17b5549b60875902f391a3057d`
- dist.sha256：`29941dd3e9fd2858b058e85044d3c3556d3b6257dc1f6eb94aedb81b6c042650`
- site-dist.sha256：`4bedd728be27bd156ee6f534357ffcf9c279aa8ed36d813bb4b5b7412f81563e`
- package.log：`fcaa53fdd94b2fa30343abeb3d3bf2b8a21750ee535ccf75e4de59d10be3bd1f`
- qa-check.log：`3552456e3f0c05d0db177373ebdacaf2d8f5790c6033786427afdabf5f71d17c`
- cleanup.log：`f403bb3c222fd69c73780e330f81d323a5918bc582d51de2d4aa4e80f4c41e4b`
