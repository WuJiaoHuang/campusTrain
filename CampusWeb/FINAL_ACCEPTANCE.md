# CampusAgent × CampusTrain 最终验收

验收于 2026-12-01 完成。环境为 Windows、本地 Java 与 FastAPI、开发虚拟机的 MySQL、Redis 和 Nacos。业务测试使用真实 Gateway、DeepSeek 和 MCP。故障注入仅作用于本地代理和指定测试请求。

## 取消报名失败的根因

操作 `ebf343ce-6e0d-4a4d-bf13-b916816920e0` 的账本记录为 `cancel_enrollment`，参数 `enrollment_id=6001`，摘要对应培训 2002 和学生 1001。旧账本记录的是 `CampusHttpError`、HTTP 503。用同一线程查询原 SQLite checkpoint，存在 interrupt、resume、execute_write 和 verify 记录。

2026-11-30 23:01，Gateway 用 trace ID `ca490bad3e5d4a5889527eb9fc4c5c46` 转发了 `POST /enrollment/cancel/6001`，身份已解析为学生 1001。报名服务随后为培训 2002 初始化 Redis，日志显示库存 0、有效报名 3，之后返回「报名高并发控制暂时不可用」。MySQL 实测记录 6001 仍为有效，培训计数仍为 3。

Redis 初始化通过 StringCodec 写入普通字符串用户 ID。旧 Lua 调用通过 Redisson 默认 Kryo 编码发送用户 ID。释放脚本用编码后的参数执行 SREM，找不到冷初始化时写入的普通字符串成员，返回非成功，报名服务回滚取消。只读检查确认 2002 的 Redis 集合含普通字符串 1001，另一个已有测试培训的集合确实同时包含普通字符串与历史 Kryo 成员。旧 Agent 又将 HTTP 503 一律判为明确失败，无法正确表示那些已写入但响应异常的情况。

## 修改范围

| 项目和文件 | 修改 |
| --- | --- |
| CampusTrain `EnrollmentRedisReservationService.java`、`enrollment-reserve.lua`、`enrollment-release.lua` | 同时识别普通字符串和历史 Kryo 成员。新预占使用普通字符串，释放两种编码时只增加一次库存。保留已有 Redis 键和并发校验，记录 Redis 结果和 trace ID。 |
| CampusTrain `EnrollmentRedisCodecTest.java` | 使用真实 Redis 的独立键验证冷初始化格式、旧格式、重复表示只释放一次，以及新预占的编码。 |
| CampusAgent `agent/service.py`、`agent/actions.py`、`config.py`、`api.py` | 明确意图直接准备卡片。保留 checkpoint 核验和原子防重，加入默认 15 分钟的待确认过期与按用户、会话读取操作状态。仅明确拒绝记录 FAILED。超时、5xx 或未知响应保留 UNCERTAIN。 |
| CampusAgent `campus_client/client.py`、`exceptions.py`、`mcp_server/tools.py` | 保留脱敏后的上游错误、HTTP 状态和可用 trace ID。Java 首次搜索无候选时最多尝试 Spring、后端、微服务三个替代词。候选须通过状态、时间、容量初筛。 |
| CampusAgent `rag/documents.py`、`rag/store.py`、`api.py` | 拆分 Markdown 时排除标题和仅有引用的段落。启动时更新索引并清理旧噪声，回复来源按主题、引用和向量距离筛选。课程推荐走业务工具。 |
| CampusWeb `src/api/agent.ts`、`types.ts`、`stores/chat.ts`、`components/agent.tsx` | 确认卡区分等待、执行、成功、失败、拒绝、过期、待核实。「找回」直接查账本，终态只展示。Java 记录核验作为独立信息，保留该操作的 UNCERTAIN。 |
| CampusAgent `tests/`、CampusWeb `tests/live.spec.ts` | 增加状态、TTL、拒绝分型、检索和 Redis 编码回归。浏览器验证自然语言直接生成确认卡、刷新后的恢复、已结束操作和防重复写入。 |

## 调用链

前端用当前用户的 JWT、会话 UUID 和 Agent 返回的 operation ID 调用 `POST /agent/confirm`。FastAPI 验证 JWT，Agent 按身份计算内部线程 ID，从账本查找同一用户同一线程的操作，检查过期状态和原 checkpoint 的待恢复节点。确认后以 `Command(resume=...)` 恢复，确认节点核对操作 ID，写入节点只允许一次账本状态转换，并重新绑定本次 JWT 到 MCP 子进程。MCP Server 使用报名记录 ID 经 Gateway 调用 Enrollment Service。Java 更新 MySQL、培训计数和 Redis 后返回。Agent 用报名列表核验状态并持久化结果，前端刷新 Java 业务数据。拒绝分支不调用写工具；查询卡片和核验报名状态也不会提交写入。

## 联调证据

| 场景 | 结果 |
| --- | --- |
| 原问题及两种 Redis 格式 | 新建独立培训 199052。旧格式报名 7685 与冷初始化报名 7686 均由真实 Agent 确认后取消，账本 SUCCEEDED。报名服务日志与 MySQL 两条 status=0、培训计数=0 相符。原记录 6001 保持有效。 |
| 多轮识别 | 先查询独立培训的报名编号，下一轮仅说「请帮我取消刚才这条报名」，直接生成 7685 的确认卡。 |
| 错误报名 ID | 真实对话提交 999999999，Agent 用 MCP 查询本人报名，未生成可确认操作。 |
| 浏览器报名与恢复 | 真实登录，读取课程分页、详情和个人报名。拒绝后仍为 status=0。再次申请后刷新，查回同一个待确认 ID，只有一张卡片。确认报名及取消后，Java 分别返回 status=1 和 status=0。终态查回无可执行卡片，双击只发出一次确认。 |
| Java 相关课程与知识来源 | 真实 Gateway 上首次 Java 无合格候选，MCP 用 Spring 找到唯一状态、窗口和容量均合格的专项培训。报名和取消规则分别引用对应文档。Java 推荐不附加规则噪声。 |
| 确认过期 | 用独立 Agent 将 TTL 设为 10 秒，过期后查询并确认，均返回 EXPIRED，测试代理收到零次写请求。 |
| JWT 过期 | 独立 Auth 实例签发 5 秒真实 JWT。Gateway 过期前返回 200，过期后 Gateway 和 Agent 确认接口均返回 401。 |
| Gateway 不可用 | 测试代理将指定写请求发往无监听入口并返回 503，真实 Java 记录保持取消，账本为 UNCERTAIN。 |
| 写入已提交、响应超时 | 代理先让真实 Gateway 完成报名，再扣住该响应。确认约 12.1 秒后进入 UNCERTAIN，Java 记录已有效，同一操作再次确认返回 409。测试结束后通过业务接口将记录恢复为取消。 |

专项培训 199052 验收后置为已结束，报名计数为 0。浏览器回归使用已有独立压测培训 199001，测试记录恢复为已取消。

## 自动化结果与边界

- Java Maven 全模块测试 101 项，其中 89 通过、12 跳过、0 失败。跳过项是学习进度、积分映射和社区互动的既有外部环境测试。新增真实 Redis 回归通过。修复后的 enrollment-service JAR 构建成功。
- CampusAgent Ruff 通过，pytest 49 项通过，包含真实 Gateway 读接口。
- 前端 TypeScript、ESLint 和生产构建通过。对本机生产预览执行 Playwright，7 项全部通过，用时 50.7 秒。
- 本次使用虚拟机开发数据，没有验证线上部署或 Redis/MySQL 跨系统的所有故障时序。新实例兼容旧 Redis 数据，发布时应统一替换报名服务实例，因为旧实例仍不能识别新实例写入的普通字符串成员。

## 封版复验：CONFIRMED 断点恢复

| 文件 | 修改与原因 |
| --- | --- |
| CampusAgent `agent/service.py` | 状态查询与会话回复在 CONFIRMED 时返回原操作摘要。只有 PREPARED 仍带 `pending_confirmation`。恢复沿用已有确认入口和原 checkpoint。 |
| CampusAgent `agent/actions.py` | checkpoint 不匹配时，只将仍处于读取时状态的 PREPARED 或 CONFIRMED 原子标记为 UNCERTAIN，避免覆盖并发请求已经推进的状态。 |
| CampusWeb `src/stores/chat.ts`、`components/agent.tsx` | 分开显示 CONFIRMED 与 EXECUTING。无本地卡片时从摘要恢复，有卡片时按操作 ID 去重。CONFIRMED 仅显示「继续执行」，复用原请求防重与业务刷新。 |
| CampusAgent `tests/test_stage7_workflow.py`、CampusWeb `tests/live.spec.ts` | 覆盖断点重启、重复恢复、缺失或不同 checkpoint、跨用户和跨会话拒绝、无本地卡片恢复以及各状态可操作性。 |

恢复链路为「找回待确认操作」→ `GET /agent/operation` → Agent 校验 JWT 和会话归属，返回 CONFIRMED 及原操作摘要 → 浏览器点击「继续执行」，以原 `session_id`、`operation_id` 和 `approved=true` 提交 `POST /agent/confirm` → Agent 校验账本状态和原 checkpoint → LangGraph 以 `Command(resume=...)` 恢复 → SQLite 原子转换 CONFIRMED → EXECUTING → MCP 用原参数经 Gateway 调用 Enrollment Service → Java 写入 → Agent 查回报名状态，持久化结果 → CampusWeb 刷新业务数据。

### 真实断点证据

使用专用培训 199001、报名记录 7634。真实 Agent 生成操作 `a2b58603-5c22-4e8b-8277-5be7127e8a52` 后，通过一次性故障注入在账本确认提交后、调用 LangGraph 之前退出进程。退出时 SQLite 为 CONFIRMED、未记录结果，Gateway 回查为 status=0。正常进程使用原 SQLite 文件重启，浏览器只保留会话 ID。两次找回均只显示一张卡片，双击「继续执行」只发送一次 POST，追加一次相同的 API 请求返回 409。

按操作 ID 核对应答日志，真实写工具分派 **1 次**。Gateway 回查原记录进入 status=1，SQLite 记为 **SUCCEEDED** 且核验成功。验收结束将记录恢复为 status=0。跨用户和跨会话恢复请求均返回 401，尝试拒绝已确认操作返回 409。

### 测试与边界

- Ruff 和 pytest 全量通过，共 51 项。用独立 SQLite 模拟确认提交后中断，并发恢复只有一次写工具调用。缺失或指向不同操作的 checkpoint 均进入 UNCERTAIN，写工具调用次数为 0。
- TypeScript、ESLint、Vite 生产构建通过。Playwright 9 项全部通过，用时 51.3 秒。浏览器状态矩阵替换了状态查询响应，仅验证界面。真实进程重启用例以及正常报名、取消、拒绝使用实际后端。
- 独立 Auth 服务签发真实 5 秒 JWT，Gateway 在到期前返回 200，到期后 Gateway 和 Agent 确认接口均返回 401。
- 独立 Agent 和定向代理复验异常。确认过期返回 EXPIRED、写请求 0 次。Gateway 503 后为 UNCERTAIN，Java 状态保持为 0。真实 Gateway 先完成写入，代理再扣住响应，期间查到 EXECUTING 且无操作摘要。约 11.6 秒后为 UNCERTAIN，Java 状态为 1，重复确认返回 409，测试记录最终恢复为 0。
- 真实断点验收采用单个 Agent 实例重启，未在多实例同时写入同一个 LangGraph checkpoint 的部署拓扑下实测。真实进程断点使用报名操作，取消报名覆盖正常回归。线上部署范围维持前述边界。
