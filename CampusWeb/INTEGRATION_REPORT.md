# CampusWeb 联调报告

报名故障修复、人工确认与异常注入的后续验收见 [最终验收](FINAL_ACCEPTANCE.md)。

验收日期为 2026-11-30，使用 Windows、Node.js 22、Java 17、Python 3.12 和 Playwright Chromium。联调访问开发 VM 中的 MySQL、Redis、Nacos、RabbitMQ，以及本机 Java 和 Python。所有正常业务场景均使用真实服务。

最终在本机 4173 的生产构建预览完成整套验收，Playwright 7 项全部通过，用时 59.1 秒。TypeScript、ESLint、Vite 构建与独立目录的 `npm ci` 均通过。此前开发预览被 README 和报告变更触发热重载，造成对话响应中断。Vite 已调整对文档、测试与截图产物的监听范围。

## 已交付

- 统一登录、学习首页、课程中心、课程详情和目录、我的报名、学习进度和个人中心。课程详情可确认报名，报名页可取消或返回重新报名。学习页支持培训、章节和课时完成度、图文标记完成、使用签名地址观看视频与保存进度。
- 可折叠的右侧 AI 面板和独立助手共享会话、草稿和待确认状态。支持创建、切换、重命名、删除本地历史、刷新恢复、Markdown 表格、工具调用意图和 RAG 来源。
- 学生可通过普通页面与 AI 操作同一笔报名。教师和管理员可查看由 Java 校验权限的培训报名名单。
- [接口说明](API.md)、[设计规范](DESIGN.md)、[环境变量示例](.env.example)、[Playwright 测试](tests/live.spec.ts) 和 [Windows 完整启动命令](README.md#windows-启动)。

## 运行环境

| 组件 | 实测 |
| --- | --- |
| Java Gateway 与微服务 | 8080、8081、8082、8083、8084、8087、8088、8090 的 Actuator 均为 UP。真实登录、培训查询、报名和学习通过 Gateway。 |
| 虚拟机中间件 | MySQL、Redis、Nacos、RabbitMQ 的 TCP 连接成功。Java 日志显示 Nacos 配置载入、MySQL 连接池启动，报名及学习请求成功。 |
| CampusAgent | FastAPI 在本机 8001 就绪，OpenAPI 200。真实 DeepSeek、MCP、LangGraph 和向量库参与联调。README 使用默认端口 8000。 |
| CampusWeb | Vite 在 5173，使用同源双代理。Playwright 使用真实预置学生、教师及专用测试培训。 |
| OSS | Stage16 测试视频签名接口 200，对实际文件请求字节区间返回 HTTP 206。Chromium 加载视频元数据并提交进度。 |

报名写入使用开发测试培训 199001。验证开始与结束时，测试学生的报名记录 7634 均为 status=0。中途普通和 AI 报名都复用了该 ID。学习场景使用 Stage16 测试培训 16001。故障场景在浏览器请求层主动中断指定请求，并用真实后端检查前后状态。

## 验收清单

| # | 场景 | 结果及证据 |
| --- | --- | --- |
| 1 | 真实学生登录 | 通过。Java 登录成功并返回 STUDENT 身份。 |
| 2 | 查询当前用户 | 通过。页头与个人中心展示当前账号资料。 |
| 3 | 查询真实课程分页 | 通过。课程页查询真实列表并进入第 2 页。 |
| 4 | 名称搜索与状态筛选 | 通过。专用课程名称与状态 1 筛出唯一记录。 |
| 5 | 查看课程详情与目录 | 通过。课程详情加载 Java 目录，学习详情展开课程、章节和课时。 |
| 6 | 普通页面报名 | 通过。确认窗提交创建接口，Java 回查为 status=1。 |
| 7 | 查询我的报名 | 通过。页面展示报名 ID 与有效、已取消状态。 |
| 8 | 普通页面取消 | 通过。用报名 ID 操作，页面与 Java 回查为 status=0。 |
| 9 | AI 查询课程 | 通过。真实模型选用 search_trainings。 |
| 10 | AI 查询报名 | 通过。普通报名后，真实 MCP 读取记录并在回答中包含目标课程。 |
| 11 | 知识库回答 | 通过。真实回答有检索来源，浏览器展开知识片段。 |
| 12 | AI 显示待确认报名 | 通过。渲染后端 pending_confirmation 和真实课程摘要。 |
| 13 | 确认前业务状态 | 通过。Java 回查仍为 status=0。 |
| 14 | 确认后 Agent 写入 | 通过。POST /agent/confirm 使用原会话 ID 和操作 ID，账本返回 SUCCEEDED。 |
| 15 | Java 出现有效报名 | 通过。回查同一记录变为 status=1。 |
| 16 | 普通页面同步 | 通过。确认后我的报名与课程详情显示有效状态。 |
| 17 | 拒绝且状态保持 | 通过。账本返回 REJECTED，Java 仍为 status=0。 |
| 18 | AI 取消并确认 | 通过。真实 cancel_enrollment 进入确认，恢复后返回 SUCCEEDED。 |
| 19 | 取消后 status=0 | 通过。Java 回查报名 ID 对应状态。 |
| 20 | 取消后重新报名 | 通过。普通取消后 AI 重新报名复用 ID。 |
| 21 | 同一会话上下文 | 通过。后续请求复用 UUID，模型复述前一轮记住的测试代号。 |
| 22 | 不同会话隔离 | 通过。新 UUID 的回答不包含旧会话代号，前端可切回旧历史。 |
| 23 | 不同用户隔离 | 通过。退出清理本地历史，第二学生查询到独立报名。第二用户复用第一用户的 UUID 也没有读取其测试代号。 |
| 24 | 刷新恢复待确认 | 通过。刷新后在原会话看到待确认卡片，并用原操作 ID 确认。 |
| 25 | 重复点击确认 | 通过。连续两次点击只发出一个 POST。再次直接提交同一操作时，服务端返回 409。 |
| 26 | 无效 JWT | 通过。Java 和 Agent 对无效 Token 均返回 401。 |
| 27 | 接口不可达提示 | 通过。浏览器中断 Gateway 请求后提示错误并可恢复读取，Agent 确认连接中断后提示无法确认。 |
| 28 | 结果不明确 | 通过。确认请求中断后显示「操作结果待核实」，刷新保留提示，只读核验产生零次额外确认请求。 |
| 29 | TypeScript | 通过。`npm.cmd run typecheck`。 |
| 30 | ESLint | 通过。`npm.cmd run lint`。 |
| 31 | 生产构建 | 通过。`npm.cmd run build` 生成 dist。 |
| 32 | 布局、控制台和截图 | 通过。桌面 1440px、平板 768px、手机 390px 检查，核心只读浏览流程无控制台错误，移动页面无横向溢出。 |

额外验收包括用真实教师访问授权报名名单、管理员读取同一名单、学生直接请求名单被 Java 拒绝、知识来源展开以及会话重命名和删除。Agent 的 pytest 使用真实 Gateway 读取用例，共 43 项通过。Agent 本次改动文件通过 Ruff。工作区原有的 `mcp_bridge.py` 注释修改带来一条 E501，提交基线的该文件单独检查通过。

## 人工确认时序

测试先经 LangGraph 准备报名，确认前用 Java 校验已有记录仍为已取消。刷新浏览器后，原会话卡片带着同一个操作 ID，用户点击确认。Agent 从 interrupt 恢复，经 MCP 写入 Java，再在工作流里回查。前端收到已完成状态后也回查 Java，更新报名缓存和培训页面。取消和拒绝沿用同一流程。连接中断场景保留不确定状态，测试用明确的拒绝请求清理服务端尚待确认的提案。

## 后端变更

- CampusAgent 的 `AgentService.confirm` 在既有响应上附加可选 `operation_result`，值取自已写入的操作账本，只含操作 ID 和状态。原有响应字段和状态码保留。真实浏览器验证 SUCCEEDED 和 REJECTED，Agent 回归测试覆盖 UNCERTAIN 和重复确认。
- CampusTrain Java 源码沿用现有行为。

## 验收边界

- 图文课时完成入口已接入，选用的 Stage16 学生课时在验收前已完成。新图文完成记录写入未单独验证，以保持现有进度。视频验证覆盖签名文件加载和保存已有学习进度。
- 服务不可达用浏览器中断模拟网络故障。整机断电、生产部署、写入完成后才丢失响应、跨浏览器未确认卡片恢复未实测。前端支持按 Java 最新业务状态只读核实。
- 服务端按用户和 UUID 保存工作流。浏览器丢失 UUID 后无法列出或找回原会话，当前流程使用保留的 UUID 请求 Agent 重新显示待确认操作。跨浏览器同步和服务端会话删除需另行设计。
- 教师和管理员入口覆盖已确认拥有服务端权限校验的报名名单。培训和用户管理写入未交付。现有编辑接口的角色校验未在本次范围内建立。
- 本机 Growth 日志出现 XXL-JOB 执行器注册令牌错误。应用链路与 Actuator 验收通过，XXL-JOB 注册未修复。

## 关键页面截图

[登录](screenshots/login.png) · [学习首页](screenshots/dashboard.png) · [课程中心](screenshots/training-center.png) · [课程详情](screenshots/training-detail.png) · [我的报名](screenshots/enrollments.png) · [学习进度](screenshots/learning.png) · [个人中心](screenshots/profile.png) · [AI 侧边栏](screenshots/assistant-panel.png) · [AI 待确认](screenshots/assistant-pending.png) · [AI 执行结果](screenshots/assistant-result.png) · [RAG 来源](screenshots/assistant-sources.png) · [手机课程列表](screenshots/mobile.png) · [手机 AI](screenshots/mobile-assistant.png)

## Windows 启动命令

先按 [README](README.md#windows-启动) 为两个后端填写本地配置并准备开发 VM 中间件。三个区块分别在独立 PowerShell 窗口执行。以下使用默认 Agent 端口。

```powershell
Set-Location C:\path\to\CampusTrain
mvn -DskipTests package
$modules = 'user-service','training-service','enrollment-service','auth-service','learning-service','growth-service','community-service','campus-gateway'
foreach ($module in $modules) {
  $jar = Get-ChildItem "$module/target" -File -Filter '*.jar' | Select-Object -First 1
  if (-not $jar) { throw "找不到 $module 的构建产物" }
  Start-Process -WindowStyle Hidden -FilePath java.exe -WorkingDirectory (Get-Location).Path -ArgumentList @('-jar', ('"' + $jar.FullName + '"'))
}
Invoke-RestMethod http://127.0.0.1:8080/actuator/health
```

```powershell
Set-Location C:\path\to\CampusAgent
uv sync --locked
$env:CAMPUS_AGENT_GATEWAY_URL = 'http://127.0.0.1:8080'
uv run --locked uvicorn campus_agent.api:app --host 127.0.0.1 --port 8000
```

```powershell
Set-Location C:\path\to\CampusTrain\CampusWeb
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```
