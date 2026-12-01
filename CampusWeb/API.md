# CampusWeb API 对接

契约来自 CampusTrain 的 Controller、DTO 和 VO，以及 CampusAgent 的 `api.py`、`AgentService` 和 `PendingActionStore`。TypeScript 类型位于 `src/api/types.ts`。

## CampusTrain Gateway

浏览器访问 `/api/campus`，Vite 去掉此前缀。Java 响应包含 `code`、`message`、`data`，成功业务码为 200。登录外的请求携带 CampusTrain JWT。JWT 失效由 Gateway 的 401 解除本地登录。

| 方法和路径 | 输入 | data |
| --- | --- | --- |
| POST /auth/login | username、password | token、tokenType、expiresIn、userId、username、role |
| GET /auth/get/token-info | Bearer JWT | userId、username、role |
| GET /user/get/{userId} | 用户 ID | id、username、nickname、role、status、createTime、updateTime |
| GET /training/list/page | pageNum、pageSize、title、status、teacherId | records、total、current、size、pages |
| GET /training/get/{trainingId} | 培训 ID | id、title、description、coverUrl、teacherId、capacity、enrolledCount、status、enrollStartTime、enrollEndTime、startTime、endTime |
| GET /training/get/catalog/{trainingId} | 培训 ID | trainingId、trainingTitle、courses，下钻 chapters 和 lessons |
| POST /enrollment/create | trainingId | enrollmentId |
| POST /enrollment/cancel/{enrollmentId} | 报名记录 ID | null |
| GET /enrollment/list/mine | page、size、可选 status | 分页，记录含 enrollmentId、userId、trainingId、trainingTitle、status、enrollTime、createTime |
| GET /enrollment/list/by-training/{trainingId} | 培训 ID、page、size | 分页报名记录，Java 校验管理员或负责该培训的教师 |
| GET /learning/get/training-progress/{trainingId} | 培训 ID | totalLessons、completedLessons、progressRatio |
| GET /learning/get/chapter-progress/{chapterId} | 章节 ID | 同上 |
| GET /learning/get-progress/{lessonId} | 课时 ID | lessonId、progressSeconds、durationSeconds、completed、lastLearnTime |
| POST /learning/complete/{lessonId} | 图文课时 ID | null |
| POST /learning/start/{lessonId} | 已绑定视频的课时 ID | lessonId、trainingId、videoDuration、playUrl、playUrlExpireAt、resumePositionSeconds、completed |
| POST /learning/report-progress/{lessonId} | 视频课时 ID、progressSeconds | 课时进度 |

培训状态 0 待发布、1 报名中、2 进行中、3 已结束。实际报名受时间、容量和当前用户状态限制。Java 培训时间按东八区解析。报名状态 0 已取消、1 有效。重新报名可复用原记录。课程 VO 提供教师 ID。学习完成度比率范围为 0 至 1。课时类型 0 为视频，1 为图文。

## CampusAgent FastAPI

浏览器访问 `/api/agent`，Vite 去掉 `/api`。同一 JWT 随请求提交。FastAPI 返回普通 JSON，错误常见字段为 `detail`。Agent 的 401 也可能由操作归属或业务参数引起。前端只在明确收到 JWT 失败提示时由 Java 验证登录状态。

| 方法和路径 | 输入 | 响应 |
| --- | --- | --- |
| POST /agent/chat | message、session_id | answer、session_id、tool_calls、citations，可选 status、pending_action |
| POST /agent/confirm | session_id、operation_id、approved | 同对话响应，可选 operation_result |
| GET /agent/operation | session_id、可选 operation_id | 当前用户会话的待确认或最近操作；无匹配时仅返回说明 |

`tool_calls` 含 name、args 及可选 id/type，展示模型提出的调用意图。`citations` 含 heading_path（字符串）、source_path、text、source_refs、distance。距离以原值展示。

`pending_confirmation` 携带 operation_id、operation、tool_name、arguments、变更前报名和课程或报名摘要。确认可返回 `operation_result`，包含操作 ID 与持久化账本状态。前端使用 Java 报名记录核验已批准操作，并失效报名、课程和首页相关缓存。对旧版 Agent 仍可按 Java 持久化状态核验。未知结果支持只读核验，写请求仅随明确确认提交。

同一浏览器会话固定使用一个 UUID。历史展示和待确认卡片保存在按用户隔离的本地缓存。退出清除本地 Token、查询缓存和会话。删除本地会话后，服务端 SQLite Checkpoint 与操作账本仍保留。页面的「找回待确认操作」用现有 UUID 读取账本，已结束操作只展示结果。待确认操作默认在 15 分钟后过期。丢失 UUID 后无法列出原会话。

账本状态包括 PREPARED、CONFIRMED、EXECUTING、SUCCEEDED、FAILED、REJECTED、EXPIRED 和 UNCERTAIN。Agent 只在收到明确拒绝时记录 FAILED。遇到写请求超时、网关 5xx 或响应无法解析时记录 UNCERTAIN，前端可另行读取 Java 当前状态，保留该操作的待核实标记。

查询到 CONFIRMED 时，响应通过 `pending_action` 返回原操作摘要，卡片只允许「继续执行」。页面使用原会话和操作 ID，传 `approved=true` 调用现有确认接口。EXECUTING 与终态不返回可执行摘要，原 checkpoint 与账本校验仍由 Agent 完成。
