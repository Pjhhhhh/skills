# skills 技能维护

本项目维护可独立安装的 `work-eval`、`doc-maintenance`、`app-acceptance`；本机维护环境通过 `~/.agents/skills/` 软链引用。根目录由 `.skills-root` 标记，规则与脚本路径均相对项目根解析。

- 实质任务读取 [默认工作流技能](skills/work-eval/SKILL.md)。新计划统一放项目根 `.plan/`，按 [任务跟踪约定](docs/agents/issue-tracker.md) 定位与更新。
- 改动验证后按宿主 `GIT.md`（无宿主规则见 [Git 提交与推送范围](skills/work-eval/references/execution-and-recovery.md#git-提交与推送范围)）交付；新增或改名分发文件须更新 `release-files.txt`。
- 修改验收协议前先在 [问题与失败清单](docs/问题与失败清单.md) 登记风险与约束；提交前跑通 `python3 scripts/verify_protocol.py`、`python3 scripts/verify_release.py --root . --manifest release-files.txt` 与 `python3 scripts/verify_agent_docs.py`。
- 图源改后按 [维护说明](docs/维护说明.md) 用 Archify 检查并保留脱敏浏览器证据；全局 hooks 与角色配置变更须专项授权。
- 本机维护环境默认选型：分析/方案/独立复审用 `gpt-6.2-astra`（`max`），实施/验证用 `gpt-6.2-sol`（`xhigh`），用户明示或固定对照冻结配置除外；委派时传入并核对实际生效模型与推理档位。

## 按任务读取
- 任务分诊：[五个默认标签](docs/agents/triage-labels.md)
- 领域与决策：[领域文档约定](docs/agents/domain.md)（根 `GLOSSARY.md` 与 `docs/adr/`，按需创建）
- 文档任务：优先宿主指定入口，否则用 [文档编写与维护技能](skills/doc-maintenance/SKILL.md)
- 核查防编造与维护细节：按需读 [防编造与范围核查](docs/防编造与范围核查.md)、[维护说明](docs/维护说明.md)
