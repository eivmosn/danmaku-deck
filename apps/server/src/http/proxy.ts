import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { LogService } from '@/logger'
import type { MihomoClient } from '@/network/mihomo'

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

const nodeSchema = z.object({ name: z.string().min(1) })
/** 测速目标：默认用 twitch，因为它才是真正会坏的那个 */
const twitchSchema = z.object({
  url: z.string().url().optional(),
  timeoutMs: z.coerce.number().int().min(1000).max(20000).optional(),
})
const TWITCH_GROUP = 'TWITCH'
const TWITCH_URL = 'https://www.twitch.tv/'
const configSchema = z.object({
  yaml: z.string().optional(),
  url: z.string().url().optional(),
})

export interface ProxyDeps {
  mihomo: MihomoClient
  logs: LogService
  /** mihomo 读取的配置文件路径，重载时用 */
  configPath: string
  /** 写入配置的位置，通常是挂载进 mihomo 容器的目录 */
  writePath: string
}

export function registerProxyRoutes(app: FastifyInstance, deps: ProxyDeps): void {
  app.get('/api/proxy/status', async () => {
    try {
      return { ok: true, ...(await deps.mihomo.status()) }
    } catch (error) {
      return { ok: false, error: `连不上代理服务：${reason(error)}` }
    }
  })

  app.post('/api/proxy/node', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = nodeSchema.safeParse(request.body)
    if (!parsed.success) {
      reply.code(400)
      return { ok: false, error: '缺少节点名' }
    }
    try {
      const ok = await deps.mihomo.selectNode(parsed.data.name)
      deps.logs.write(
        ok ? 'info' : 'error',
        '代理',
        ok ? `已切换节点：${parsed.data.name}` : '切换节点失败',
      )
      if (!ok) {
        reply.code(502)
        return { ok: false, error: '切换失败' }
      }
      return { ok: true }
    } catch (error) {
      deps.logs.write('error', '代理', '切换节点时连不上 mihomo')
      reply.code(502)
      return { ok: false, error: `连不上代理服务：${reason(error)}` }
    }
  })

  /**
   * Twitch 专用组的体检 + 全量测速。
   * 开播前在设置里点一下就知道能不能通，不用等 PS5 推上去才发现打不开。
   */
  app.post('/api/proxy/twitch/test', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = twitchSchema.safeParse(request.body ?? {})
    if (!parsed.success) {
      reply.code(400)
      return { ok: false, error: '参数不正确' }
    }
    const url = parsed.data.url ?? TWITCH_URL
    const timeoutMs = parsed.data.timeoutMs ?? 6000

    try {
      const group = await deps.mihomo.nodes(TWITCH_GROUP)
      const delays = await deps.mihomo.groupDelay(TWITCH_GROUP, url, timeoutMs)
      const usable = delays.filter((item) => item.delay !== null)
      const current = delays.find((item) => item.name === group.node)

      return {
        ok: true,
        group: TWITCH_GROUP,
        testedUrl: url,
        testedAt: new Date().toISOString(),
        /** 当前选中的节点能不能通 */
        current: { name: group.node, delay: current?.delay ?? null },
        total: delays.length,
        usable: usable.length,
        nodes: delays,
      }
    } catch (error) {
      reply.code(502)
      return { ok: false, error: `连不上代理服务：${reason(error)}` }
    }
  })

  /** 手动指定 Twitch 走哪个节点；传 TWITCH_AUTO 表示交回自动挑选 */
  app.post('/api/proxy/twitch/select', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = nodeSchema.safeParse(request.body)
    if (!parsed.success) {
      reply.code(400)
      return { ok: false, error: '缺少节点名' }
    }
    try {
      const ok = await deps.mihomo.selectNode(parsed.data.name, TWITCH_GROUP)
      deps.logs.write(
        ok ? 'info' : 'error',
        '代理',
        ok ? `Twitch 节点已切换为：${parsed.data.name}` : 'Twitch 节点切换失败',
      )
      if (!ok) {
        reply.code(502)
        return { ok: false, error: '切换失败' }
      }
      return { ok: true }
    } catch (error) {
      reply.code(502)
      return { ok: false, error: `连不上代理服务：${reason(error)}` }
    }
  })

  app.post('/api/proxy/config', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = configSchema.safeParse(request.body)
    if (!parsed.success) {
      reply.code(400)
      return { ok: false, error: '参数不正确' }
    }

    let yaml = (parsed.data.yaml ?? '').trim()
    if (!yaml && parsed.data.url) {
      const response = await fetch(parsed.data.url)
      yaml = (await response.text()).trim()
    }
    if (!yaml.includes('proxies:')) {
      reply.code(400)
      return { ok: false, error: '内容不是 Clash 配置（缺少 proxies:）' }
    }

    mkdirSync(dirname(deps.writePath), { recursive: true })
    writeFileSync(deps.writePath, yaml, { mode: 0o644 })
    try {
      const ok = await deps.mihomo.reload(deps.configPath)
      deps.logs.write(ok ? 'info' : 'error', '代理', ok ? '代理配置已重载' : '代理配置重载失败')
      if (!ok) {
        reply.code(502)
        return { ok: false, error: '重载失败' }
      }
      return { ok: true }
    } catch (error) {
      deps.logs.write('error', '代理', '重载时连不上 mihomo')
      reply.code(502)
      return { ok: false, error: `连不上代理服务：${reason(error)}` }
    }
  })
}
