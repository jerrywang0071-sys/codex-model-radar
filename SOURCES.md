# 本地公开基准校准卷 open-4

本地第 4 轮固定使用八道英语题。选择条件为题面可用纯文本表达、答案可独立核验、无须调用评委模型。按以下顺序合并为一次请求。题号为对应快照中从 0 开始的行号，单题标识另存于 `open-data.mjs`。不执行来源仓库代码。各题的中文题名、解题提示和本地评分规则由本项目提供。

| 题号 | 数据源与署名 | 快照与行号 | 授权 |
|---|---|---|---|
| 1–4 | Google DeepMind，Mehran Kazemi 等，[BIG-Bench Extra Hard](https://arxiv.org/abs/2502.19187) | [BBEH/bbeh](https://huggingface.co/datasets/BBEH/bbeh/tree/08e07a803851822c04399782ece3c4a07ce419f9) 的 default/train 分片 0，3989、923、389、4514 | [数据许可说明](https://github.com/google-deepmind/bbeh#license-and-disclaimer) 与 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 5–7 | M-A-P 与 SuperGPQA 贡献者，[SuperGPQA](https://arxiv.org/abs/2502.14739) | [m-a-p/SuperGPQA](https://huggingface.co/datasets/m-a-p/SuperGPQA/tree/4430d4458112c7d4497fdcf94d7cc223313d6acf) 的 default/train 分片 0，13510、10279、24044，均标记为 hard | 数据库按 [ODC-BY 1.0](https://opendatacommons.org/licenses/by/1-0/) 提供。[数据卡](https://huggingface.co/datasets/m-a-p/SuperGPQA/blob/main/README.md) 说明原始内容由各权利人保留权利，单题没有独立来源字段。本地评测选用，外部分发前需另核实原题权利及署名。 |
| 8 | OpenAI，[FrontierScience](https://huggingface.co/datasets/openai/frontierscience) | [Olympiad 物理题](https://huggingface.co/datasets/openai/frontierscience/blob/25ed67db7da8f4591484e764008ff585544f5a30/olympiad/test.jsonl)，45 | [Apache 2.0](LICENSE-FrontierScience.txt) |

## 转换和判分

保留各题问题和原选项次序。BBEH 只读取题面和目标答案。SuperGPQA 依次为十个选项标上 A–J。FrontierScience 去除题尾的通用输出要求，清理转义与换行，答案取题库的三位有效数字。统一要求以竖线分隔最终答案，模型只收到题面及格式说明。题库编号、答案、中文核验说明不发送。未使用官方全卷评测流程，结果只代表这一组本地短答题。

第 1 题三项必须全部正确。第 2 题为步骤编号或 No，第 3、5、6、7 题按字母判定，第 4 题为位置，第 8 题与标准数值作等值比较。大小写、相应括号和数字尾零不影响得分。格式无效时整卷不计分。每题计 12.5 分，两个板块各 4 题，分别换算为百分制。两份有效卷在某题一对一错时才算该题有分歧。未拉开差距时停止扩测。手选小样本存在偏差，公开材料可能被记忆。

## SHA-256

Hugging Face 自动转换的 Parquet 文件可能更新。以下两项是取数时的实际文件摘要。

- BBEH 分片 0　`90d5e1cfd3abefa4e653f500d004ac63f2ce197f8a8bf48dd1012495a5119796`
- SuperGPQA 分片 0　`fe723f20f7ad9d51d570be2cda6ff6960d62f883960b5bdd1d5a7427093e523b`
- Olympiad JSONL　`450e7fceb53c8140283a752f0d62a3abc69a85e252d4dbbd5d9dfbfb762db4e4`
- 合并后的题面 UTF-8　`341ae781cb2951e23146c3cdc76c74d405568219d3b8d45217334d8db8009934`
