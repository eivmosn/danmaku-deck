import type { DanmakuEvent, Status } from '@danmaku-deck/shared'
import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { useEventStream } from '@/lib/sse'
import type { LogEntry } from '@/lib/types'
import { DashboardPage } from '@/pages/dashboard'
import { DanmakuPage } from '@/pages/danmaku'
import { HelpPage } from '@/pages/help'
import { ProxyPage } from '@/pages/proxy'
import { LogsPage } from '@/pages/logs'
import { SettingsPage } from '@/pages/settings'
import { useLiveStore } from '@/stores/live'

export function App() {
  const { refresh, applyStatus, pushDanmaku, pushLog } = useLiveStore()

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEventStream<Status>('/api/events', applyStatus)
  useEventStream<DanmakuEvent>('/api/events/danmaku/stream', pushDanmaku)
  useEventStream<LogEntry>('/api/logs/stream', pushLog)

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="danmaku" element={<DanmakuPage />} />
        <Route path="proxy" element={<ProxyPage />} />
        <Route path="logs" element={<LogsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="help" element={<HelpPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
