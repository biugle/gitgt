# Windows x64 · Git-flow 错误提示增量复验

2026-12-15，UTC+8。独立 FF 合成验收目录，无用户库写入、无线上操作。

## 证据边界

- FT 清单 SHA-256：73ddea29bf364d247a2c3d8c42a9f901c9a1d8c49c5e8421572db4e6a6045314。
- FF 清单 SHA-256：1da3bef23afb2d0bb1c8dd39b147c20e5a400fc5915f8d4cf0e7e0a40b86b3a6。
- 增量补丁：73a573751427bd2e1447a8924af06262170f68caa4959dd081b11b362da6ea8a；差异清单：fd2693a256f6a0150792a22ef05882b970b8001178accc09af1385f109c04e1b。
- 仅八份翻译、对应测试、Git 文档与更新记录。翻译与对话框单测不代替原生点击、实机显示与性能测试。未改布局、交互、原生执行语义或权限。
- 对 FT 克隆副本先校验 627 项原始字节并运行 git apply --check，再施加增量。开测与测后复核 FF 627/627，变化与 11 项清单一致。

## 串行复验

| 步骤            | 完成时间 | 耗时（秒） | 结果 | 日志 SHA-256                                                     |
| --------------- | -------- | ---------: | ---- | ---------------------------------------------------------------- |
| offline-install | 10:29:56 |       4.05 | 0    | 432ea8463cd76f478f2391cf52adc906dbf3e4fc7b37e28650b432f579f189c4 |
| i18n            | 10:29:57 |       0.94 | 0    | 544374076f0e18fed47c43594dc7ba182cbc0e73959c47bfc1e7eb4ad83a0480 |
| format          | 10:30:08 |       10.9 | 0    | 82f2ecd7958ddf50cca6ad7526edb2a9d36edae70e425549ffd93390a09e90d6 |
| typecheck       | 10:30:21 |      12.49 | 0    | bfdea658fdb7e388787cb6d7dd96960ba5bca4f3f3e2812681f09127da8cd1e4 |
| delta-tests     | 10:30:27 |       6.34 | 0    | 183f75559ad5c5155e44f20dd1f82d439808a85e8b98967dcc1a278bbf817ae8 |

- pnpm.cmd install --frozen-lockfile --offline 后按顺序执行 check:i18n、format:check、typecheck、exec vitest run --maxWorkers=1 src/features/git/i18n src/features/git/components/GitErrorDialog.test.tsx。
- 5 目录、8 语言、1137 项通过；格式、类型通过；3 文件 9/9 通过。新增单测逐一检查所有语言中的 git.operationActive、git.dirtyWorktree、git.tagExists、fs.symlinkUnsupported，空参数也要有明确提示，不能退到通用错误。

## 精确变更

| 文件                                    | SHA-256                                                          |
| --------------------------------------- | ---------------------------------------------------------------- |
| changes/unreleased.md                   | c98a0d3988acb6bbed5127dc65071afe832a7e8c3c6c40f7323bb387a2868cdf |
| docs/git.md                             | 039a018c31aa3e37e6fb685d3aaff3e407a88ee474b706ee1883254cfd626bad |
| src/features/git/i18n/catalogs.test.ts  | 9a947cef8530efb32e13d9317607a4a9c0c5be8ec2502c68100e3b8268e3e463 |
| src/features/git/i18n/messages/en.ts    | f7c708109416521c4ac5c43d9022aa9da9ce260fc08047b45d2bbd0b449bb32a |
| src/features/git/i18n/messages/es.ts    | 9d6d3da742343210b320b2f4bd71f636d64e3376bf78280200e750902c963ec2 |
| src/features/git/i18n/messages/fr.ts    | 27270252d6b3ac184ac333d8737c9de4e17a814c1f959c16b3432327d0b530e2 |
| src/features/git/i18n/messages/ja.ts    | a843091eef3464e779724a3f29bb428e0b89f229a25ed33e0ef4ee2f879d65d2 |
| src/features/git/i18n/messages/ko.ts    | 6093812bd61e538a9e611e4bd2e17ceaea1b2485ea54494fba15964bcf77ad83 |
| src/features/git/i18n/messages/ru.ts    | ad1643180e8a5e9b95870f1f48de598ae2f730bbda230f12b624078b8f725d87 |
| src/features/git/i18n/messages/zh-CN.ts | 08d0c47cb14b9737521c57a296761f6dc8784666dd94c33892baecc0c386a24f |
| src/features/git/i18n/messages/zh-TW.ts | 0d41d458218347e9a50461f28b37b1fb04a3f80a683221745392489a70de0f26 |

本记录仅证明上述隔离 SHA 上的定向增量；不代表合并后台账、最终整套门禁、Windows 冷暖时延或 UI 交互已通过。
