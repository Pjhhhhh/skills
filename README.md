# skills

面向代码开发、文档维护与应用验收的三项 Agent 技能，均可独立安装和使用。

## 快速安装

```sh
npx skills add Pjhhhhh/skills --skill work-eval
npx skills add Pjhhhhh/skills --skill doc-maintenance
npx skills add Pjhhhhh/skills --skill app-acceptance
```

按任务自动触发、复制或软链安装、最小验收与更新步骤见[安装与更新](docs/安装与更新.md)。

## 技能用途

- **[work-eval](skills/work-eval/SKILL.md)**：统筹需要实际执行的开发、操作与研究任务。动手前明确目标与外部验收判据，按需调用 [Matt Pocock 工程技能](skills/work-eval/references/matt-pocock.md)与 [pstack 验证方法](skills/work-eval/references/pstack.md)，交付前核对真实终态与结论依据。
- **[doc-maintenance](skills/doc-maintenance/SKILL.md)**：编写、更新、审阅或定期清理项目文档与注释，保证只描述当前有效状态，清除临时阶段编号、已作废旧方案、代码术语堆砌与防御性套话。
- **[app-acceptance](skills/app-acceptance/SKILL.md)**：从真实入口验收前端、后端与联调变更，核对页面交互、HTTP 响应、持久化状态与导出文件；缺少可靠入口时按项目事实建立可复用验收流程。

## 独立与组合使用

三项技能各自自包含，可按需单独安装。使用 `work-eval` 统筹完整任务时，文档改动交由 `doc-maintenance` 处理，已安装 `app-acceptance` 时前端、后端与联调验收直接复用其方法，结果统一回到原任务验收。

## 文档导航

| 要做什么 | 阅读入口 |
| --- | --- |
| 安装、按任务默认启用、更新或退出 | [安装与更新](docs/安装与更新.md) |
| 查看任务执行流程与方法选用条件 | [工作流程](docs/工作流程.md) |
| 查看维护、发布清单与协议校验方式 | [维护说明](docs/维护说明.md) |
| 浏览全部文档与研究依据 | [文档导航](docs/README.md) |

## 许可

项目自有内容采用 [MIT 许可](LICENSE)。
