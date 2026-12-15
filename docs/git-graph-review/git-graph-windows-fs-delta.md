# GitGT · Windows x64 · FS 测试同步修正增量

2026-12-15（UTC+08）。**仅 FS 增量验收，不代替重新同步主线后的全量门禁或原生测试。**

## 来源与边界

- FF：1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6。FS：2178bf44cf6e484200471440fac86d22b5de58499517f76011cb163363e1bbfa。在 Windows 隔离目录按 FF 清单独立重建，不覆盖既有候选，不共享 node_modules。逐一核验两组 627 个文件，除 src/features/git/components/GitGraphView.test.tsx 外其余 626 文件逐字节相同，包含全部产品及原生实现。不存在需要切换的生产构建差异。
- 变更前测试文件 SHA-256：007e14ce6e2094c09d20bff75636d9ecabe6a20488aeef4116dcee3638c23b8c。变更后：2279c59062071bf7ea17ef18452192025e3ac481831404750ec9494b4a6dabb7。
- 三处测试在 React act 内等待请求 Promise 完成，退出 act 后校验实际行文本；覆盖排序中的原选择、独立 detached 头和 resident 首行。未跳过、删除或降低界面断言。复用 FF 的未变更产品验证，不把 FF 的整套 verify 记作 FS 已重跑。

## 实测

- Windows 11 x64。仓库 RTK 缺失，用隔离 pnpm 10.20.0。离线冻结锁文件安装，先 check:ai：六项技能检查通过，Knip 6.50.0 零候选。未并行执行 TypeScript 与 Rust。
- Vitest 5.1.2 --maxWorkers=1：GitGraphView.test.tsx 和 GitGraphNavigation.test.tsx，2/2 文件、17/17 测试；Prettier 检查变更文件，桌面端 tsc --noEmit 通过。日志 SHA-256 如下，原始日志留在隔离 QA 区。

| 步骤         | 完成     |    秒 | 退出 | SHA-256                                                          |
| ------------ | -------- | ----: | ---: | ---------------------------------------------------------------- |
| install      | 11:00:22 |  4.07 |    0 | a90a66f907e2e89b014a6b40367386936138f59a5f975f6b075121ea7bfd1b48 |
| check-ai     | 11:00:26 |  4.79 |    0 | 2971f7c8b61f4aab4c6784d2a780bbf39e2f5c28ad3a3cea4409214f6cf197a0 |
| vitest-graph | 11:00:46 | 19.87 |    0 | 2538d2b28a8e9e91d23405cb6bc959d16f906892798607becfea8f6338fd5266 |
| format-graph | 11:01:29 |  1.12 |    0 | f20510a9da4717c51c4cffee6d0dd88d6c9a723d0a83711d01216f5b48961283 |
| ts-graph     | 11:01:40 | 11.04 |    0 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
