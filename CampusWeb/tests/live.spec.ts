import { expect, test, type Page, type APIRequestContext } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import type { AgentResponse, Enrollment, Login } from '../src/api/types'

const username = process.env.CAMPUS_WEB_TEST_USERNAME
const password = process.env.CAMPUS_WEB_TEST_PASSWORD
const secondUser = process.env.CAMPUS_WEB_TEST_SECOND_USERNAME
const secondPassword = process.env.CAMPUS_WEB_TEST_SECOND_PASSWORD
const teacher = process.env.CAMPUS_WEB_TEST_TEACHER_USERNAME
const teacherPassword = process.env.CAMPUS_WEB_TEST_TEACHER_PASSWORD
const trainingId = Number(process.env.CAMPUS_WEB_TEST_TRAINING_ID)
const learningId = Number(process.env.CAMPUS_WEB_TEST_LEARNING_ID)
const videoId = Number(process.env.CAMPUS_WEB_TEST_VIDEO_LESSON_ID)
const shots = process.env.CAMPUS_WEB_SCREENSHOTS
const testTitle = process.env.CAMPUS_WEB_TEST_TRAINING_TITLE
const recoverySession = process.env.CAMPUS_WEB_TEST_RECOVERY_SESSION
const recoveryOperation = process.env.CAMPUS_WEB_TEST_RECOVERY_OPERATION
const chatTimeout = 100_000

async function screenshot(page: Page, name: string) {
  if (!shots) return
  await mkdir(shots, { recursive: true })
  await page.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' })
}
async function login(page: Page, user: string, secret: string, role = 'STUDENT') {
  await page.goto('/login')
  await page.getByLabel('用户名', { exact: true }).fill(user)
  await page.getByLabel('密码', { exact: true }).fill(secret)
  const response = page.waitForResponse((response) => response.url().endsWith('/api/campus/auth/login') && response.request().method() === 'POST')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  const body = await (await response).json() as { code: number; data: Login }
  expect(body.code).toBe(200)
  expect(body.data.role).toBe(role)
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
  return { Authorization: `Bearer ${body.data.token}` }
}
async function records(request: APIRequestContext, headers: Record<string, string>) {
  const response = await request.get('/api/campus/enrollment/list/mine?size=100', { headers })
  expect(response.ok()).toBeTruthy()
  const result = await response.json() as { code: number; data: { records: Enrollment[]; total: number } }
  expect(result.code).toBe(200)
  expect(result.data.records.length).toBe(result.data.total)
  return result.data.records
}
async function ask(page: Page, message: string) {
  const replies = page.getByRole('log').locator('.assistant')
  const composer = page.getByRole('textbox', { name: '发送给学习助手的消息' })
  await composer.fill(message)
  await expect(page.getByRole('button', { name: '发送消息', exact: true })).toBeEnabled()
  const before = await replies.count()
  const waiting = page.waitForResponse((response) => response.url().endsWith('/api/agent/chat'), { timeout: chatTimeout })
  await composer.press('Enter')
  const response = await waiting
  expect(response.ok()).toBeTruthy()
  const data = await response.json() as AgentResponse
  await expect(replies).toHaveCount(before + 1)
  return data
}
async function confirmAction(page: Page, name: string, double = false) {
  const waiting = page.waitForResponse((response) => response.url().endsWith('/api/agent/confirm'), { timeout: chatTimeout })
  const button = page.getByRole('button', { name, exact: true })
  if (double) await button.evaluate((element: HTMLButtonElement) => { element.click(); element.click() })
  else await button.click()
  const response = await waiting
  expect(response.ok()).toBeTruthy()
  return await response.json() as AgentResponse
}

async function openSessionWithoutHistory(page: Page, sessionId: string) {
  await page.evaluate((id) => {
    const auth = JSON.parse(sessionStorage.getItem('campusweb.auth')!)
    localStorage.setItem(`campusweb.chat.${auth.state.login.userId}`, JSON.stringify({
      active: id, sessions: [{ id, title: '断点恢复验收', messages: [], results: {} }],
    }))
  }, sessionId)
  await page.goto('/assistant')
}

test('恢复卡片只允许 CONFIRMED 继续，执行中、待核实和终态均不可写入', async ({ page }) => {
  test.skip(!username || !password, '需要测试账号登录页面')
  await login(page, username!, password!)
  const sessionId = 'browser-recovery-state-fixture'
  const operationId = 'browser-state-operation'
  const transitions = [
    ['EXECUTING', '正在执行'], ['UNCERTAIN', '操作结果待核实'],
    ['SUCCEEDED', '业务状态已核实'], ['FAILED', '操作执行失败'],
    ['REJECTED', '已拒绝操作'], ['EXPIRED', '确认已过期'],
  ]
  let status = 'CONFIRMED'
  await page.route('**/api/agent/operation?**', (route) => route.fulfill({ json: {
    session_id: sessionId, answer: '状态回归测试', tool_calls: [], citations: [],
    operation_result: { operation_id: operationId, status },
    ...(status === 'CONFIRMED' ? { pending_action: {
      operation_id: operationId, status, operation: 'create_enrollment',
      training_id: 7, training: { title: '恢复卡片样例' }, before_enrollment: null,
      arguments: { training_id: 7 },
    }} : {}),
  } }))
  await openSessionWithoutHistory(page, sessionId)
  const lookup = page.getByRole('button', { name: '找回待确认操作' })
  const card = page.getByLabel('操作确认')
  await lookup.click()
  await expect(card.getByRole('button', { name: '继续执行' })).toBeEnabled()
  await expect(card.getByRole('button', { name: '拒绝操作' })).toHaveCount(0)
  await lookup.click()
  await expect(page.getByText('状态回归测试', { exact: true })).toHaveCount(2)
  await expect(card).toHaveCount(1)
  for (const [next, label] of transitions) {
    status = next
    await lookup.click()
    await expect(card).toContainText(label)
    await expect(card.getByRole('button', { name: /继续执行|确认报名|确认取消|拒绝操作/ })).toHaveCount(0)
    await expect(card.getByRole('button', { name: '核实报名状态' })).toHaveCount(status === 'UNCERTAIN' ? 1 : 0)
  }
})

test('真实进程重启后从浏览器找回 CONFIRMED 并只继续写入一次', async ({ page, request }) => {
  test.skip(!username || !password || !trainingId || !recoverySession || !recoveryOperation,
    '先用独立 Agent 在确认入账后中断，并提供会话和操作 ID')
  const headers = await login(page, username!, password!)
  const target = async () => (await records(request, headers)).find((row) => row.trainingId === trainingId)
  const baseline = await target()
  expect(baseline?.status).toBe(0)
  const sent: unknown[] = []
  page.on('request', (event) => {
    if (event.url().endsWith('/api/agent/confirm')) sent.push(event.postDataJSON())
  })
  try {
    await openSessionWithoutHistory(page, recoverySession!)
    const card = page.getByLabel('操作确认')
    await expect(card).toHaveCount(0)
    for (let count = 1; count <= 2; count++) {
      await page.getByRole('button', { name: '找回待确认操作' }).click()
      await expect(page.getByRole('button', { name: '找回待确认操作' })).toBeEnabled()
      await expect(card.getByRole('button', { name: '继续执行' })).toBeVisible()
      await expect(card).toHaveCount(1)
    }
    await expect(card.getByRole('button', { name: '拒绝操作' })).toHaveCount(0)
    const result = await confirmAction(page, '继续执行', true)
    const payload = { session_id: recoverySession, operation_id: recoveryOperation, approved: true }
    expect(sent).toEqual([payload])
    expect(result.operation_result).toEqual({ operation_id: recoveryOperation, status: 'SUCCEEDED' })
    await expect(card.getByText('业务状态已核实', { exact: true })).toBeVisible()
    await expect(card.getByRole('button')).toHaveCount(0)
    expect(await target()).toMatchObject({ enrollmentId: baseline!.enrollmentId, status: 1 })
    const duplicate = await request.post('/api/agent/confirm', { headers, data: payload })
    expect(duplicate.status()).toBe(409)
  } finally {
    if ((await target())?.status === 1) {
      const cleaned = await request.post(`/api/campus/enrollment/cancel/${baseline!.enrollmentId}`, { headers })
      expect((await cleaned.json()).code).toBe(200)
    }
    expect((await target())?.status).toBe(0)
  }
})

test('真实 Gateway 页面、搜索、课程目录、学习进度及移动端', async ({ page }) => {
  test.skip(!username || !password || !testTitle, '需要真实开发学生账号和测试课程名称')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/trainings')
  await expect(page).toHaveURL(/\/login/)
  await screenshot(page, 'login')
  await login(page, username!, password!)
  await expect(page).toHaveURL(/\/trainings$/)
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '学习首页' }).click()
  await expect(page.getByText(/当前有 \d+ 门有效报名/)).toBeVisible()
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(page.getByRole('progressbar').first()).toBeVisible()
  await screenshot(page, 'dashboard')
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '个人中心' }).click()
  await expect(page.getByText(username!, { exact: true }).last()).toBeVisible()
  await screenshot(page, 'profile')
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '课程中心' }).click()
  await expect(page.locator('.training-card').first()).toBeVisible()
  const next = page.getByRole('button', { name: '下一页' })
  await screenshot(page, 'training-center')
  if (await next.isVisible()) {
    await next.click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.locator('.training-card').first()).toBeVisible()
  }
  await page.getByRole('textbox', { name: '课程名称', exact: true }).fill(testTitle!)
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(page).toHaveURL((url) => url.searchParams.get('title') === testTitle)
  await expect(page.locator('.training-card')).toHaveCount(1)
  await page.getByRole('combobox', { name: '培训状态' }).selectOption('1')
  await expect(page).toHaveURL(/status=1/)
  await expect(page.locator('.training-card')).toHaveCount(1)
  await page.locator('.training-card').first().click()
  await expect(page.getByRole('heading', { name: testTitle!, exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '课程目录' })).toBeVisible()
  await expect(page.locator('.catalog, .empty')).toBeVisible()
  await screenshot(page, 'training-detail')
  await page.getByRole('button', { name: '向 AI 咨询' }).click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: '发送给学习助手的消息' })).toHaveValue(new RegExp(String(trainingId)))
  await screenshot(page, 'assistant-panel')
  await page.getByRole('link', { name: '在完整页面打开' }).click()
  await expect(page.getByRole('textbox', { name: '发送给学习助手的消息' })).toHaveValue(new RegExp(String(trainingId)))
  if (learningId) {
    await page.goto(`/learning/${learningId}`)
    await expect(page.getByRole('progressbar', { name: '学习完成度' }).first()).toBeVisible()
    await page.locator('.chapter summary').first().click()
    await expect(page.getByRole('progressbar', { name: '学习完成度' }).nth(1)).toBeVisible()
    await page.locator('.lesson-details summary').first().click()
    await expect(page.locator('.lesson-details .lesson-content').first()).toContainText(/已完成|待完成|已学/)
    await screenshot(page, 'learning')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: '展开导航' })).toBeVisible()
  await page.getByRole('button', { name: '展开导航' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: '课程中心' })).toBeVisible()
  await page.getByRole('dialog').getByRole('link', { name: '课程中心' }).click()
  await expect(page.locator('.training-card').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await screenshot(page, 'mobile')
  await page.goto('/assistant')
  await expect(page.getByRole('log').getByText('今天想了解什么？')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await screenshot(page, 'mobile-assistant')
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto('/trainings')
  await expect(page.locator('.training-card').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768)
  expect(errors).toEqual([])
})

test('普通报名、MCP 查询、AI 报名和取消、刷新恢复及双击防重', async ({ page, request }) => {
  test.skip(!username || !password || !trainingId || !testTitle, '需要专用可报名测试课程和学生账号')
  const headers = await login(page, username!, password!)
  const target = async () => (await records(request, headers)).find((row) => row.trainingId === trainingId)
  const baseline = await target()
  expect(baseline?.status, '写入验收需使用初始为已取消的专用记录').toBe(0)
  const enrollmentId = baseline!.enrollmentId
  const confirmationRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/agent/confirm')) confirmationRequests.push(request.method())
  })
  let pending: AgentResponse | undefined
  const askToEnroll = `请帮我报名培训 ID ${trainingId}（${testTitle}）。`
  try {
    await page.goto(`/trainings/${trainingId}`)
    await page.getByRole('button', { name: '重新报名', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认报名', exact: true }).click()
    await expect(page.getByText('已报名', { exact: true })).toBeVisible()
    expect(await target()).toMatchObject({ enrollmentId, status: 1 })

    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: 'AI 学习助手' }).click()
    const latest = await ask(page, '我报名了哪些课程？请调用 get_my_enrollments 获取最新记录，并列出培训名称和状态。')
    expect(latest.tool_calls.some((call) => call.name === 'get_my_enrollments')).toBeTruthy()
    expect(latest.answer).toContain(testTitle!)
    await expect(page.getByText('工具调用意图').last()).toBeVisible()
    await page.getByText('工具调用意图').last().click()
    await expect(page.locator('.tool-detail').getByText('get_my_enrollments', { exact: true }).last()).toBeVisible()

    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '我的报名' }).click()
    const row = page.locator('.record').filter({ has: page.getByRole('link', { name: testTitle!, exact: true }) })
    await row.getByRole('button', { name: '取消报名' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '确认取消报名' }).click()
    await expect(row.getByText('已取消', { exact: true })).toBeVisible()
    expect(await target()).toMatchObject({ enrollmentId, status: 0 })
    await screenshot(page, 'enrollments')

    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: 'AI 学习助手' }).click()
    await page.getByRole('button', { name: '新建会话' }).click()
    pending = await ask(page, askToEnroll)
    expect(pending.status).toBe('pending_confirmation')
    expect(pending.pending_action?.operation).toBe('create_enrollment')
    if (pending.pending_action?.operation === 'create_enrollment') expect(pending.pending_action.training_id).toBe(trainingId)
    await expect(page.getByRole('button', { name: '确认报名', exact: true })).toBeVisible()
    expect(await target()).toMatchObject({ enrollmentId, status: 0 })
    await page.reload()
    await expect(page.getByRole('button', { name: '确认报名', exact: true })).toBeVisible()
    const lookup = page.waitForResponse((response) => response.url().includes('/api/agent/operation?'))
    await page.getByRole('button', { name: '找回待确认操作' }).click()
    const recovered = await (await lookup).json() as AgentResponse
    expect(recovered.pending_action?.operation_id).toBe(pending.pending_action?.operation_id)
    await expect(page.getByRole('button', { name: '确认报名', exact: true })).toHaveCount(1)
    await screenshot(page, 'assistant-pending')
    const confirmed = await confirmAction(page, '确认报名', true)
    expect(confirmed.session_id).toBe(pending.session_id)
    expect(confirmed.operation_result).toMatchObject({ status: 'SUCCEEDED', operation_id: pending.pending_action?.operation_id })
    expect(confirmationRequests).toEqual(['POST'])
    await expect(page.getByText('业务状态已核实', { exact: true })).toBeVisible()
    expect(await target()).toMatchObject({ enrollmentId, status: 1 })
    const duplicate = await request.post('/api/agent/confirm', { headers, data: {
      session_id: pending.session_id, operation_id: pending.pending_action?.operation_id, approved: true,
    } })
    expect(duplicate.status()).toBe(409)
    pending = undefined

    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '我的报名' }).click()
    await expect(row.getByText('有效报名', { exact: true })).toBeVisible()
    await row.getByRole('link', { name: testTitle!, exact: true }).click()
    await expect(page.getByText('已报名', { exact: true })).toBeVisible()

    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: 'AI 学习助手' }).click()
    pending = await ask(page, `请帮我取消报名记录 ${enrollmentId}（${testTitle}）。`)
    expect(pending.pending_action?.operation).toBe('cancel_enrollment')
    expect(pending.session_id).toBe(confirmed.session_id)
    expect(await target()).toMatchObject({ enrollmentId, status: 1 })
    const cancelled = await confirmAction(page, '确认取消')
    expect(cancelled.operation_result?.status).toBe('SUCCEEDED')
    await expect(page.getByText('业务状态已核实', { exact: true })).toHaveCount(2)
    expect(await target()).toMatchObject({ enrollmentId, status: 0 })
    pending = undefined

    pending = await ask(page, askToEnroll)
    expect(pending.status).toBe('pending_confirmation')
    const rejected = await confirmAction(page, '拒绝操作')
    expect(rejected.operation_result?.status).toBe('REJECTED')
    await expect(page.getByText('已拒绝操作', { exact: true })).toBeVisible()
    expect(await target()).toMatchObject({ enrollmentId, status: 0 })
    pending = undefined
    const finishedLookup = page.waitForResponse((response) => response.url().includes('/api/agent/operation?'))
    await page.getByRole('button', { name: '找回待确认操作' }).click()
    const finished = await (await finishedLookup).json() as AgentResponse
    expect(finished.operation_result?.status).toBe('REJECTED')
    expect(finished.pending_action).toBeUndefined()
    await screenshot(page, 'assistant-result')
  } finally {
    if (pending?.pending_action) {
      const cleanup = await request.post('/api/agent/confirm', { headers, data: {
        session_id: pending.session_id, operation_id: pending.pending_action.operation_id, approved: false,
      } })
      expect([200, 409]).toContain(cleanup.status())
    }
    if ((await target())?.status === 1) {
      const cleanup = await request.post(`/api/campus/enrollment/cancel/${enrollmentId}`, { headers })
      expect((await cleanup.json()).code).toBe(200)
    }
    expect(await target()).toMatchObject({ enrollmentId, status: 0 })
  }
})

test('检索来源、会话隔离、双用户隔离及接口鉴权', async ({ page, request }) => {
  test.skip(!username || !password || !secondUser || !secondPassword, '需要两个真实开发学生账号')
  const headers = await login(page, username!, password!)
  await page.goto('/assistant')
  const course = await ask(page, '请调用 search_trainings 工具，搜索名称中含 Java 的课程并列出结果。')
  expect(course.tool_calls.some((call) => call.name === 'search_trainings')).toBeTruthy()
  const knowledge = await ask(page, '报名培训需要满足什么条件？请根据培训规则回答。')
  expect(knowledge.citations.length).toBeGreaterThan(0)
  expect(knowledge.session_id).toBe(course.session_id)
  await page.getByText('知识库来源').last().click()
  await expect(page.locator('.citation').last()).toBeVisible()
  await screenshot(page, 'assistant-sources')
  const marker = 'CT-E2E-朱砂七号'
  await ask(page, `请记住代号 ${marker}，只回复收到。`)
  const follow = await ask(page, '请复述我在本会话刚才让你记住的代号。')
  expect(follow.answer).toContain(marker)
  await page.getByRole('button', { name: '重命名会话' }).first().click()
  await page.getByRole('textbox', { name: '会话名称' }).fill('浏览器联调会话')
  await page.getByRole('button', { name: '保存名称' }).click()
  await page.getByRole('button', { name: '新建会话' }).click()
  const isolated = await ask(page, '请复述我在本会话刚才让你记住的代号。如果本会话没有提供代号，请直接说明。')
  expect(isolated.session_id).not.toBe(course.session_id)
  expect(isolated.answer).not.toContain(marker)
  await page.getByRole('button', { name: '浏览器联调会话', exact: true }).click()
  await expect(page.getByRole('log').getByText(marker, { exact: false }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('log').getByText(marker, { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: '删除本地会话' }).last().click()
  await page.getByRole('dialog').getByRole('button', { name: '删除本地会话' }).click()
  await expect(page.getByRole('button', { name: '浏览器联调会话', exact: true })).toHaveCount(0)
  await page.locator('summary[aria-label="账号菜单"]').click()
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect(page).toHaveURL(/\/login/)
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('campusweb.chat.')))).toEqual([])
  const secondHeaders = await login(page, secondUser!, secondPassword!)
  await page.goto('/assistant')
  await expect(page.getByRole('log').getByText('今天想了解什么？')).toBeVisible()
  const secondReply = await ask(page, '请调用 get_my_enrollments 查询我的报名记录，并列出结果。')
  expect(secondReply.tool_calls.some((call) => call.name === 'get_my_enrollments')).toBeTruthy()
  const firstRows = await records(request, headers)
  const secondRows = await records(request, secondHeaders)
  expect(secondRows.length).toBeGreaterThan(0)
  expect(secondRows.every((row) => !firstRows.some((first) => first.userId === row.userId))).toBeTruthy()
  const reusedId = await request.post('/api/agent/chat', { headers: secondHeaders, data: {
    session_id: course.session_id, message: '请复述本会话刚才让我记住的代号。如果没有，请说明。',
  } })
  expect(reusedId.ok()).toBeTruthy()
  expect(((await reusedId.json()) as AgentResponse).answer).not.toContain(marker)
  const invalid = { Authorization: 'Bearer invalid-token' }
  expect((await request.get('/api/campus/auth/get/token-info', { headers: invalid })).status()).toBe(401)
  expect((await request.post('/api/agent/chat', { headers: invalid, data: { session_id: 'invalid-test', message: '测试' } })).status()).toBe(401)
})

test('真实待确认操作遇到网络失败时不会自动重试写入', async ({ page, request }) => {
  test.skip(!username || !password || !trainingId || !testTitle, '需要专用可报名测试课程和学生账号')
  const headers = await login(page, username!, password!)
  await page.goto('/assistant')
  const baseline = (await records(request, headers)).find((row) => row.trainingId === trainingId)
  expect(baseline?.status).toBe(0)
  const response = await ask(page, `请调用 create_enrollment 准备报名培训 ${trainingId}（${testTitle}）的待确认操作。`)
  expect(response.status).toBe('pending_confirmation')
  let attempts = 0
  await page.route('**/api/agent/confirm', async (route) => { attempts += 1; await route.abort('failed') })
  try {
    await page.getByRole('button', { name: '确认报名', exact: true }).click()
    await expect(page.getByText('操作结果待核实', { exact: true })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('AI 学习助手暂时不可用')
    await page.getByRole('button', { name: '核实报名状态' }).click()
    await expect(page.getByText('操作结果待核实', { exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByText('操作结果待核实', { exact: true })).toBeVisible()
    expect(attempts).toBe(1)
    expect((await records(request, headers)).find((row) => row.trainingId === trainingId)?.status).toBe(0)
  } finally {
    const cleanup = await request.post('/api/agent/confirm', { headers, data: {
      session_id: response.session_id, operation_id: response.pending_action?.operation_id, approved: false,
    } })
    expect((await cleanup.json()).operation_result?.status).toBe('REJECTED')
  }
})

test('Gateway 连接中断后显示错误并可恢复查询', async ({ page }) => {
  test.skip(!username || !password, '需要真实开发学生账号')
  await login(page, username!, password!)
  await page.route('**/api/campus/training/list/page?**', (route) => route.abort('failed'))
  await page.goto('/trainings')
  await expect(page.getByRole('alert')).toContainText('培训服务暂时不可用')
  await page.unroute('**/api/campus/training/list/page?**')
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.locator('.training-card').first()).toBeVisible()
})

test('教师通过受权限约束的入口查看所负责培训的报名名单', async ({ page }) => {
  test.skip(!teacher || !teacherPassword, '需要拥有培训的真实开发教师账号')
  await login(page, teacher!, teacherPassword!, 'TEACHER')
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '培训报名名单' }).click()
  await expect(page.getByRole('heading', { name: '培训报名名单' })).toBeVisible()
  await page.locator('.roster-row a').first().click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.roster-row').first().or(page.getByText('这门培训暂无报名记录。'))).toBeVisible()
})

test('已绑定的真实课时视频通过签名地址加载并保存进度', async ({ page }) => {
  test.skip(!username || !password || !learningId || !videoId, '需要真实开发学生与已有进度的视频课时')
  await login(page, username!, password!)
  await page.goto(`/learning/${learningId}`)
  await page.locator('.chapter summary').first().click()
  const lesson = page.locator(`.lesson-details[data-lesson-id="${videoId}"]`)
  await lesson.locator('summary').click()
  await expect(lesson.getByText('已完成', { exact: true }).first()).toBeVisible()
  await lesson.getByRole('button', { name: '打开视频' }).click()
  const video = lesson.locator('video')
  await expect(video).toBeVisible()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThan(0)
  await lesson.getByRole('button', { name: '保存视频学习进度' }).click()
  await expect(lesson.getByRole('status')).toContainText('已保存')
})
