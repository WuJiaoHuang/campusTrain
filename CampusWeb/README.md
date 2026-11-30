# CampusTrain Web

CampusTrain 智能培训与学习平台的 React 单页应用。Java Gateway 提供登录、课程、报名、用户和学习数据，FastAPI 提供对话和报名确认。两者共享 CampusTrain JWT。

## Windows 启动

需要 Node.js 22、npm、Java 17、Maven、Python 3.12 与 uv。在 PowerShell 中执行。

### CampusTrain Java

在 CampusTrain 根目录按根目录的 `.env.example` 和本地 `AGENTS.md` 配置开发环境。确认 MySQL、Redis、Nacos、RabbitMQ 可用，已导入开发 schema，Nacos 已加载 `config/nacos` 的 dev 配置。首次部署参见 [CampusTrain README](../README.md)。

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

待健康检查报告 `UP` 后继续。若所需 JAR 已构建，可直接执行启动部分。

### CampusAgent

在另一个 PowerShell 中启动。按 CampusAgent 的 `.env.example` 配置模型和 JWT 验证，签名算法和密钥须与 Java 相同。模型 Key 和签名密钥仅配置在后端。

```powershell
Set-Location C:\path\to\CampusAgent
uv sync --locked
$env:CAMPUS_AGENT_GATEWAY_URL = 'http://127.0.0.1:8080'
uv run --locked uvicorn campus_agent.api:app --host 127.0.0.1 --port 8000
```

首次启动加载知识库和本地向量模型。访问 `http://127.0.0.1:8000/openapi.json` 可检查 HTTP 服务是否就绪。

### CampusWeb

```powershell
Set-Location C:\path\to\CampusTrain\CampusWeb
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```

打开 `http://127.0.0.1:5173` 并使用 CampusTrain 学生账号。生产构建使用 `npm.cmd run build`。部署时提供 `dist` 静态文件、SPA 路由回退以及同源代理。反代 `/api/campus/*` 时删除 `/api/campus`，反代 `/api/agent/*` 时删除 `/api`。保留 Authorization，代理读超时应允许非流式对话完成。

## 检查与浏览器联调

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npx.cmd playwright install chromium
$env:CAMPUS_WEB_TEST_USERNAME = '<开发学生账号>'
$env:CAMPUS_WEB_TEST_PASSWORD = '<密码>'
$env:CAMPUS_WEB_TEST_SECOND_USERNAME = '<第二个开发学生账号>'
$env:CAMPUS_WEB_TEST_SECOND_PASSWORD = '<密码>'
$env:CAMPUS_WEB_TEST_TEACHER_USERNAME = '<拥有培训的开发教师账号>'
$env:CAMPUS_WEB_TEST_TEACHER_PASSWORD = '<密码>'
$env:CAMPUS_WEB_TEST_TRAINING_ID = '<专用报名测试培训 ID>'
$env:CAMPUS_WEB_TEST_TRAINING_TITLE = '<专用报名测试培训名称>'
$env:CAMPUS_WEB_TEST_LEARNING_ID = '<已报名且带章节课时的开发培训 ID>'
$env:CAMPUS_WEB_TEST_VIDEO_LESSON_ID = '<已完成且绑定可访问视频的开发课时 ID，可选>'
$env:CAMPUS_WEB_SCREENSHOTS = 'screenshots'
npm.cmd test
```

写入测试要求培训仍可报名，且首个学生已有一条已取消的专用报名记录。测试验证复用原报名 ID，最后恢复为已取消。LLM 调用超时或工具选择不符会导致测试失败。网络故障用例在浏览器拦截确认请求，待确认提案、清理和状态核验使用真实后端。缺少环境变量时相关用例跳过。

验收生产构建时，可另开终端执行 `npm.cmd run preview -- --host 127.0.0.1`，再设置 `CAMPUS_WEB_BASE_URL=http://127.0.0.1:4173` 运行同一套用例。

参见 [API](API.md)、[设计规范](DESIGN.md) 和 [联调报告](INTEGRATION_REPORT.md)。
