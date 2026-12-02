# 仓库自动化

当前只选定 `.github/workflows/release.yml`：推送 `v*` 标签才执行校验、三端打包、签名验证和正式发布。
本目录保留一致参考副本。`workflows/ci.yml` 和 `dependabot.yml` 未启用。

官网由根目录 `vercel.json` 和 Vercel Git 集成部署，只允许 main 推送；没有官网 Actions 或 Pages 配置，
无需 Vercel Token。导入仓库并绑定域名后即可使用。

不需要 PAT，不自动提交版本历史。密钥、系统证书和首次发版步骤见[发布流程](../../docs/releases.md)，
Vercel 配置见[官网文档](../../docs/website.md)。Issue/PR 模板不运行任务。
