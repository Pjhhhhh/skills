# skills

适用于 Codex、Claude Code 与 Antigravity 等编码 Agent 的日常工程技能集，包含任务交付核验、项目文档维护与应用功能验收三项技能，均可独立安装。

## 快速安装

安装器需要 Node.js 22.20+；完整前提与可选安装方式见[安装与更新](docs/安装与更新.md)。

```sh
npx skills add Pjhhhhh/skills --skill work-eval
npx skills add Pjhhhhh/skills --skill doc-maintenance
npx skills add Pjhhhhh/skills --skill app-acceptance
```

## 技能用途

- **[work-eval](skills/work-eval/SKILL.md)**：开发、电脑操作与资料研究的默认执行流程。先明确目标和验证方式，按任务需要调用第三方工程方法（[Matt Pocock](skills/work-eval/references/matt-pocock.md)）与验证方法（[pstack](skills/work-eval/references/pstack.md)），如问题排查、代码审查和真实应用检查，再用实际运行结果核对结论。
- **[doc-maintenance](skills/doc-maintenance/SKILL.md)**：编写、更新、审阅或定期清理项目文档与注释。只保留当前有效状态，清除临时阶段编号、已作废旧方案、代码符号堆砌与空洞套话。
- **[app-acceptance](skills/app-acceptance/SKILL.md)**：从真实用户入口验收前端、后端与联调改动，核对页面交互、HTTP 响应、持久化数据与导出文件；缺少可靠入口时按项目事实建立可复用验收流程。

## 独立与组合使用

三项技能各自独立，按需单独安装。使用 `work-eval` 时，文档任务交由 `doc-maintenance`；已安装 `app-acceptance` 时，前后端与联调验收直接复用其流程。

## 文档导航

| 要做什么 | 阅读入口 |
| --- | --- |
| 安装、按任务默认启用、更新或退出 | [安装与更新](docs/安装与更新.md) |
| 查看任务执行流程与方法选用条件 | [工作流程](docs/工作流程.md) |
| 查看维护、发布清单与协议校验方式 | [维护说明](docs/维护说明.md) |
| 浏览全部文档与研究依据 | [文档导航](docs/README.md) |

## 许可

项目自有内容采用 [MIT 许可](LICENSE)。
