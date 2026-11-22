/**
 * mihomo（Clash）控制接口。
 *
 * 端点来自现有桥里跑通的用法：
 *   GET  /proxies/<group>        → { now, all: string[] }
 *   PUT  /proxies/<group>        → 切节点，body { name }
 *   PUT  /configs?force=true     → 重载配置，body { path }
 */

export interface ProxyStatus {
  group: string
  node: string
  nodes: string[]
}

/** 一个节点在某个目标地址上的测速结果 */
export interface NodeDelay {
  name: string
  /** 毫秒；测不通为 null */
  delay: number | null
}

export interface MihomoOptions {
  baseUrl?: string
  /** 分组名，NAS 上用的是 AUTO */
  group?: string
  fetchImpl?: typeof fetch
}

interface ProxiesPayload {
  now?: string
  all?: string[]
  proxies?: Record<string, { now?: string; all?: string[] }>
}

export class MihomoClient {
  private readonly baseUrl: string
  private readonly group: string
  private readonly fetchImpl: typeof fetch

  constructor(options: MihomoOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'http://127.0.0.1:9090').replace(/\/$/, '')
    this.group = options.group ?? 'AUTO'
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async status(): Promise<ProxyStatus> {
    const payload = (await this.get(`/proxies/${encodeURIComponent(this.group)}`)) as ProxiesPayload
    return {
      group: this.group,
      node: payload.now ?? '',
      nodes: payload.all ?? [],
    }
  }

  /** 读某个组的成员与当前选择；不传就用构造时的默认组 */
  async nodes(group = this.group): Promise<ProxyStatus> {
    const payload = (await this.get(`/proxies/${encodeURIComponent(group)}`)) as ProxiesPayload
    return { group, node: payload.now ?? '', nodes: payload.all ?? [] }
  }

  /**
   * 组内所有节点并行测速。
   * mihomo 的 /group/<name>/delay 会同时对整组成员发请求，比逐个测快一个数量级。
   */
  async groupDelay(group: string, url: string, timeoutMs = 6000): Promise<NodeDelay[]> {
    const query = new URLSearchParams({ url, timeout: String(timeoutMs) })
    const payload = (await this.get(
      `/group/${encodeURIComponent(group)}/delay?${query.toString()}`,
    )) as Record<string, number>

    return Object.entries(payload ?? {})
      .map(([name, delay]) => ({
        name,
        delay: typeof delay === 'number' && delay > 0 ? delay : null,
      }))
      .toSorted(
        (left, right) =>
          (left.delay ?? Number.MAX_SAFE_INTEGER) - (right.delay ?? Number.MAX_SAFE_INTEGER),
      )
  }

  async selectNode(name: string, group = this.group): Promise<boolean> {
    const response = await this.fetchImpl(`${this.baseUrl}/proxies/${encodeURIComponent(group)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    return response.ok
  }

  /** 让 mihomo 重新读取配置文件 */
  async reload(configPath: string): Promise<boolean> {
    const response = await this.fetchImpl(`${this.baseUrl}/configs?force=true`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: configPath }),
    })
    return response.ok
  }

  private async get(path: string): Promise<unknown> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`)
    if (!response.ok) throw new Error(`mihomo 返回 ${response.status}`)
    return response.json()
  }
}
