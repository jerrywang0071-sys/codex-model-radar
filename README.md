# 降智雷达（Codex 模型多档对比评测看板）

本项目旨在检验 **Codex** 是否存在降智情况，通过同分布高难度客观题横评各模型与推理档位的真实求解能力、耗时及 Token 消耗，辅助判断模型是否出现能力下滑或档位倒挂。

本地运行的模型能力与性价比对比看板，用于横评 **6 个模型 × 4 个推理档位**（`high`、`xhigh`、`max`、`ultra`）在无固定时长压迫下的真实求解质量、耗时与 Token 开销，并按「得分优先、3 分内比成本」给出推荐排名。

---

## 核心特性

- **双榜排名与 6×4 对比矩阵**
  - **排名规则（`scoreMargin = 3`）**：每次从剩余最高分往下看 **3 分（含）以内** 的完整交卷组合，分别按**完成用时最短（用时榜）**与**总 Token 最少（Token 榜）**排序。
  - 多轮区同时展示双榜、`6×4` 全档均值矩阵及 24 组明细表。
- **自由设定运行次数与参与轮次**
  - **网页端「开始评测」**：可自由设置 **起始轮次** 与 **连跑次数（1–64 轮）**，跨轮自动跳过已完成组合；遇到停止、周额度上限或预算暂停时安全中止后续轮次。
  - **多轮对比区筛选**：可按需勾选或取消 **参与均值轮次**，自由决定拿哪几轮计算均值和双榜。
- **额度保护与只存指标不存作答文本**
  - 运行前检查本机 Codex 账户可用档位与 `week` 周用量百分比，超出设定周上限或读数变化时暂停/停机，并发按软预算动态探测控制。
  - 落盘结果经 `stripRecord` 清理原始答案文本，仅保留得分、目标值、分项分、耗时和 Token 回执。

---

## 环境要求

- **Node.js**：原生 ES Modules，零第三方依赖（已于 Node.js `v24.15.0` 验证通过）。
- **Codex CLI**：需本机已安装并登录 Codex（位于 `PATH` 中的 `codex.exe` 或 npm 全局 `@openai/codex` 目录，由 `codex.mjs` 中的 `findCodexBin()` 自动定位），通过 `codex app-server` JSON-RPC 通讯。
- **仅本机回环访问**：HTTP 服务监听 `http://127.0.0.1:4173`。

---

## 快速启动

### 方式一：Windows 一键启动

双击根目录下的 [`启动雷达.cmd`](./启动雷达.cmd)：若端口 `4173` 已有服务运行则直接打开浏览器；否则自动启动 `node server.mjs` 并访问 [`http://127.0.0.1:4173/`](http://127.0.0.1:4173/)。

### 方式二：命令行启动前端看板

```powershell
node server.mjs
```

启动后在浏览器打开 `http://127.0.0.1:4173/`，点击右上角 **「开始评测」**：
1. 核对账户可用模型与周额度；
2. 设定 **起始轮次** 与 **连跑次数（1–64 轮）**；
3. 选择要测试的模型、推理档位、并发检测上限和单轮软预算；
4. 点击开始，看板每 3 秒自动刷新进度与实时图表。

## 默认评测题库（`frustrated-10`）

共 64 套确定性参数卷（种子 `0..63`），逻辑推理与科研推断各占 50%，全部采用客观连续评分（0–100）：

| 题号 | 板块（权重） | 题型标识 | 评分方式 |
| :--- | :--- | :--- | :--- |
| Q1 | 逻辑推理（共 50%） | `分级容错分离` | 参考解与随机基线连续计分 |
| Q2 | 逻辑推理（共 50%） | `二次指派优化` | 参考解与随机基线连续计分 |
| Q3 | 科研推断（共 50%） | `固定基数D-最优` | 参考解与随机基线连续计分 |
| Q4 | 科研推断（共 50%） | `阻挫Ising推断` | 最优整数估计与全猜 50 的 RMSE 线性计分 |

注：当前待测的 6 个模型名称与 4 个档位定义在 `quiz.mjs`（`models`、`levels`）。

---

## 目录结构

| 文件 | 职责说明 |
| :--- | :--- |
| `server.mjs` | 本地 HTTP 服务（`127.0.0.1:4173`），提供静态资源与 `/state`、`/capacity`、`/run`、`/repeat`、`/stop` 接口 |
| `index.html` / `ui.css` / `app.mjs` | 评测看板 UI、双榜与 `6×4` 对比矩阵、分项/趋势曲线、自由选轮次对比与「开始评测」弹窗 |
| `codex.mjs` | Codex `app-server` 通信封装、临时空工作区隔离、评测规则（`perqUntimedRules`）与逐题执行计分 |
| `store.mjs` | `results.jsonl` / `tiebreak.jsonl` 持久化、计划验证（`plan`、`planSeries`、`resolveBatchRounds`）、脱敏与多轮调度器（`Job`、`MultiRoundJob`、`createJob`） |
| `adaptive.mjs` / `capacity.mjs` | 并发探路、周额度读数检查（`inspectAccount`、`accountWindows`）与软预算预留（`reserve`、`preview`） |
| `quiz.mjs` / `frustrated10.mjs` | 题库生成、答案校验、多轮统计汇总与 3 分内双榜排序 |
| `frustrated.mjs` / `frontier.mjs` / `signal.mjs` / `mixed.mjs` / `probe.mjs` / `open.mjs` / `focus.mjs` | 历史版本题库实现与归档兼容 |
| `replicate.mjs` / `replicate-store.mjs` / `stability.mjs` / `tiebreak.mjs` | 同分加试与稳定性复测模块 |
| `results.jsonl` / `.perq-checkpoint.json` | 历史评测结果数据与在途单题断点文件 |
| `SOURCES.md` / `LICENSE-FrontierScience.txt` | 公开校准题源说明与相关许可 |

---

