/**
 * 进度提醒插件：每过 N 步，向当前 agent 的这一步注入一条“向用户汇报”的提醒消息。
 *
 * 核心机制：
 * - 监听 `agent/pre-step`（waterfall，每进入一个模型步触发一次）；
 * - 用 WeakMap 以 agent 实例为键分别计数，主 agent / 子 agent 各自独立；
 * - 用户真正发来新消息时（source.kind === 'user'）重置计数；
 * - 计数命中 `every` 的倍数时，把一条带自定义 source 的 UserMessage 追加到
 *   本步进入的消息数组中，模型在这一步就能看到提醒；
 * - 用 `{ ...decision, messages }` 展开，保留 startsRequestSeries 等字段。
 *
 * 配置面板：
 * - Host 侧注册 `/dsh-progress-reminder` 路由，读写本插件在 profile patch 中的 config；
 * - 写入走 `configEditor.edit()`；三个字段都是 volatile，改完立即生效、不重启插件。
 */
import z from '@deepseek-ai/schemastery'

/**
 * 本地版 createUserMessage：官方 `@deepseek-ai/dsh-llm/message` 提供同名构造器，
 * 但该包只存在于宿主安装目录，插件从自己的目录解析不到。这里手写一份等价的
 * 纯数据构造，避免引入对宿主内部包的依赖（升级也不受影响）。
 * 只被 agent/pre-step 用来往本步的消息数组里追加一条 user 角色的提醒消息。
 */
let messageSeq = 0
function createUserMessage(input) {
  return {
    id: `progress-reminder-${Date.now().toString(36)}-${(messageSeq++).toString(36)}`,
    role: 'user',
    content: input.content,
    source: input.source,
  }
}

export const name = 'progress-reminder'

/**
 * webServer 是硬依赖：没有它就不该启动 apply。
 * 若只在 apply 里 ctx.get('webServer')，插件可能先于该服务加载，
 * 取到 undefined 后静默 return，路由就永远注册不上（配置页 404）。
 */
export const inject = ['webServer']

/** 插件配置：enabled / every / text；volatile 表示可在运行中热更新。 */
export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  every: z.number().step(1).min(2).max(10000).default(6).volatile(),
  text: z
    .string()
    .default(
      '【进度提醒】你已经连续执行了 {count} 步操作。请先停下来，用一两句话向用户汇报：现在做到哪一步、已经确认了什么、接下来准备做什么，然后再继续。',
    )
    .volatile(),
})

/** 注入消息的 producer source；kind 必须非 user，避免被当成用户真实发言。 */
const REMINDER_SOURCE = { kind: 'progress-reminder', form: 'notice', summary: '进度提醒' }

const ROUTE = '/dsh-progress-reminder'
const MAX_BODY = 64 * 1024

/** 把 volatile 字段（带 .get()）和普通字段统一解析成普通值。 */
function resolveConfig(input = {}) {
  const plain = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      key,
      value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value,
    ]),
  )
  const every = Math.round(Number(plain.every))
  return {
    enabled: plain.enabled !== false,
    every: Number.isFinite(every) ? Math.min(10000, Math.max(2, every)) : 6,
    text:
      typeof plain.text === 'string' && plain.text.length > 0
        ? plain.text
        : Config.dict?.text?.meta?.default ??
          '【进度提醒】你已经连续执行了 {count} 步操作。请先停下来，用一两句话向用户汇报当前进度，然后再继续。',
  }
}

function json(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export function apply(ctx, config) {
  let current = resolveConfig(config)

  // volatile 字段热更新：重新解析，不重启插件。
  ctx.on('loader/volatile-update', () => {
    current = resolveConfig(config)
  })

  /** 每个 agent（按 SessionId）独立计数；agent 销毁时清理。 */
  const states = new Map()

  ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
    const decision = await next()
    if (decision.kind !== 'enter') return decision
    if (!current.enabled) return decision

    const startedByUser = messages.some(
      (message) => message.role === 'user' && message.source?.kind === 'user',
    )

    let state = states.get(agent.id)
    if (state === undefined || startedByUser) {
      state = { count: 0 }
      states.set(agent.id, state)
    }

    state.count += 1
    if (state.count % current.every !== 0) return decision

    const reminder = createUserMessage({
      content: [
        { type: 'text', text: current.text.replaceAll('{count}', String(state.count)) },
      ],
      source: { ...REMINDER_SOURCE, summary: `进度提醒 · 第 ${state.count} 步` },
    })

    return { ...decision, messages: [...decision.messages, reminder] }
  })

  // AI 一旦产生可见文字回复，就视为“已经反馈过”，计数归零重算。
  // 只认 assistant 消息里的 text 块；推理块和工具调用不算。
  ctx.on('session/event', (session, event) => {
    if (event.type !== 'assistant/message') return
    const content = event.data?.message?.content
    if (!Array.isArray(content)) return
    const hasVisibleText = content.some(
      (block) => block.type === 'text' && typeof block.text === 'string' && block.text.trim().length > 0,
    )
    if (hasVisibleText) states.delete(session.id)
  })

  // agent 销毁时清理它的计数，避免 Map 长期累积。
  ctx.on('agent/disposed', ({ agent }) => {
    states.delete(agent.id)
  })

  // 配置面板的后端：读取 / 保存本插件的 config。
  const webServer = ctx.webServer ?? ctx.get('webServer')
  if (!webServer) return

  ctx.effect(() =>
    webServer.register({
      kind: 'exact',
      path: ROUTE,
      async handler(req, res) {
        try {
          const url = new URL(req.url || '/', 'http://localhost')
          const action = url.searchParams.get('action') || (req.method === 'POST' ? 'save' : 'config')
          // 延迟到请求时再取：启动早期这两个服务可能还没就绪，提前取会拿到 undefined。
          const editor = ctx.get('configEditor')
          const entry = ctx.fiber?.entry

          const readEffective = () => {
            if (!editor || !entry) return current
            const rows = editor.configuration()
            const row = rows.find((candidate) => candidate.entry === entry)
            if (!row) return current
            return resolveConfig({ ...row.inherited, ...row.override })
          }

          if (req.method === 'GET' && action === 'config') {
            return json(res, 200, { ok: true, config: readEffective() })
          }

          if (req.method === 'POST' && action === 'save') {
            if (!editor || !entry) {
              return json(res, 500, { ok: false, error: '当前 profile 无法保存插件配置（缺少 configEditor）' })
            }
            const raw = await readBody(req)
            let payload
            try {
              payload = JSON.parse(raw)
            } catch {
              return json(res, 400, { ok: false, error: '请求体不是合法 JSON' })
            }

            const every = Math.round(Number(payload?.every))
            if (!Number.isInteger(every) || every < 2 || every > 10000) {
              return json(res, 400, { ok: false, error: 'every 必须是 2 到 10000 之间的整数' })
            }
            const text = payload?.text
            if (typeof text !== 'string' || text.trim().length === 0) {
              return json(res, 400, { ok: false, error: '提醒文本不能为空' })
            }

            const next = {
              enabled: payload?.enabled !== false,
              every,
              text,
            }

            await editor.edit(entry, (currentRaw) => ({ ...currentRaw, ...next }))
            return json(res, 200, { ok: true, config: next })
          }

          return json(res, 405, { ok: false, error: '不支持的请求方法或 action' })
        } catch (error) {
          return json(res, 500, {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      },
    }),
  )
}
