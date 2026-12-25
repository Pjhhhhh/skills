# 可运行的协议示例

本示例演示记录检查 CLI 如何处理作者自检与失效引文。日常任务的执行与验收按[工作流程](../docs/工作流程.md)选择。

## 运行前提

- 在完整仓库根目录执行，使用 Python 标准库（Python 3.9+）。
- 可通过 `--agent-dir` 或 `WORK_EVAL_AGENT_DIR` 指定端目录；未指定时按[全局使用范围](../docs/全局使用范围.md#端目录约定)自动识别。

## 执行命令

```sh
python3 examples/run_demo.py
```

## 输出位置与预期结果

程序在启动目录的 `<端目录>/verification/demo-时间/` 下创建两个独立运行目录：

1. `self`：写入合成文件并使用 schema 4 自检记录；CLI 退出码为 `1`，状态为 `provisional`（仅有作者自检，独立评审未完成）。
2. `changed`：替换合成文件正文，使已声明主张的引文消失；CLI 退出码为 `1`，状态为 `partial`（引用正文失效、证据不足）。

示例程序确认上述两个状态后，自身以退出码 `0` 结束。复现某次结果时，运行该目录下 `invocation.json` 中的精确命令。示例与协议回放均使用合成输入，其中的评审身份标签属于测试数据。

准备真实任务的 CLI 输入时，按[输入协议](../skills/work-eval/references/record-checking-protocol.md)填写实际要求、工件、来源及评审结果。
