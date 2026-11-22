import { useCallback, useEffect, useState } from 'react'
import { Gauge, RefreshCw, RotateCcw, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface NodeResult {
  name: string
  delay: number | null
}

interface TestResult {
  ok: boolean
  error?: string
  testedUrl?: string
  testedAt?: string
  current?: { name: string; delay: number | null }
  total?: number
  usable?: number
  nodes?: NodeResult[]
}

const AUTO = 'TWITCH_AUTO'

/** 延迟分级：快 / 一般 / 慢，颜色用来一眼扫过去 */
function toneOf(delay: number | null): string {
  if (delay === null) return 'text-[var(--muted-foreground)]'
  if (delay < 800) return 'text-emerald-500'
  if (delay < 2500) return 'text-amber-500'
  return 'text-[var(--destructive,#ef4444)]'
}

function labelOf(delay: number | null): string {
  return delay === null ? '不可用' : `${delay} ms`
}

export function ProxyPage() {
  const [result, setResult] = useState<TestResult | null>(null)
  const [testing, setTesting] = useState(false)
  const [switching, setSwitching] = useState('')
  const [error, setError] = useState('')

  const runTest = useCallback(async () => {
    setTesting(true)
    setError('')
    try {
      const response = await fetch('/api/proxy/twitch/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const payload = (await response.json()) as TestResult
      setResult(payload)
      if (!payload.ok) setError(payload.error ?? '测速失败')
    } catch {
      setError('网络错误，测速没发出去')
    } finally {
      setTesting(false)
    }
  }, [])

  const select = useCallback(
    async (name: string) => {
      setSwitching(name)
      setError('')
      try {
        const response = await fetch('/api/proxy/twitch/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        })
        const payload = (await response.json()) as { ok: boolean; error?: string }
        if (!payload.ok) {
          setError(payload.error ?? '切换失败')
          return
        }
        await runTest()
      } catch {
        setError('网络错误，切换没发出去')
      } finally {
        setSwitching('')
      }
    },
    [runTest],
  )

  // 进来先测一次，省得还要自己点
  useEffect(() => {
    void runTest()
  }, [runTest])

  const usable = result?.usable ?? 0
  const total = result?.total ?? 0
  const current = result?.current

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">代理</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            Twitch 走独立分流：默认自动挑「到 twitch 最快」的节点，也可以手动钉一个
          </p>
        </div>
        <Button variant="secondary" disabled={testing} onClick={() => void runTest()}>
          <RefreshCw className={testing ? 'animate-spin' : undefined} />
          {testing ? '测速中…' : '重新测速'}
        </Button>
      </header>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Twitch 通路</CardTitle>
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {result?.testedAt
              ? `测于 ${new Date(result.testedAt).toLocaleTimeString('zh-CN')}`
              : '还没测过'}
          </span>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-[var(--muted-foreground)]">当前</span>
            <span className="font-mono text-sm text-[var(--foreground)]">
              {current?.name || '未知'}
            </span>
            <Badge variant={current?.delay ? 'success' : 'error'}>
              {testing ? '检测中' : labelOf(current?.delay ?? null)}
            </Badge>
            {current?.name === AUTO ? (
              <Badge variant="secondary">自动挑选</Badge>
            ) : current?.name ? (
              <Badge variant="secondary">手动指定</Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)]">
            <span>
              可通 <strong className="text-[var(--foreground)]">{usable}</strong> / {total} 个节点
            </span>
            <span>测速目标 {result?.testedUrl ?? 'https://www.twitch.tv/'}</span>
          </div>

          {current?.name && current.name !== AUTO ? (
            <Button
              variant="secondary"
              className="self-start"
              disabled={switching !== ''}
              onClick={() => void select(AUTO)}
            >
              <RotateCcw />
              恢复自动挑选
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">节点</CardTitle>
          <span className="text-[11px] text-[var(--muted-foreground)]">
            按延迟排序，点「选用」把 Twitch 钉在这个节点上
          </span>
        </CardHeader>
        <CardContent>
          {result?.nodes && result.nodes.length > 0 ? (
            <ul className="flex flex-col">
              {result.nodes.map((node) => {
                const active = node.name === current?.name
                return (
                  <li
                    key={node.name}
                    className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-[var(--accent)]"
                  >
                    <span className="w-20 shrink-0 font-mono text-xs">
                      <span className={toneOf(node.delay)}>{labelOf(node.delay)}</span>
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-[var(--foreground)]">
                      {node.name}
                    </span>
                    {active ? (
                      <Badge variant="secondary">
                        <Sparkles className="size-3" />
                        在用
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={node.delay === null || switching !== ''}
                        onClick={() => void select(node.name)}
                      >
                        {switching === node.name ? '切换中…' : '选用'}
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="flex items-center gap-2 py-6 text-sm text-[var(--muted-foreground)]">
              <Gauge className="size-4" />
              {testing ? '正在测速…' : '还没有结果，点右上角「重新测速」'}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
