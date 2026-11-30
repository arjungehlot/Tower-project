import { useEffect } from 'react'
import { useDb } from '@/store/db'
import * as vs from '@/services/visitorService'

/** Visitor setting "auto-reject unanswered requests after N minutes": rejects recent pending requests nobody answered. */
export function useAutoReject() {
  useEffect(() => {
    const run = () => {
      const s = useDb.getState(), mins = s.settings[0]?.visitor.autoRejectMinutes ?? 0
      if (!s.userId || mins <= 0) return
      const now = Date.now()
      s.visitors.filter((v) => v.status === 'PENDING' && now - new Date(v.requestedAt).getTime() > mins * 60000 && now - new Date(v.requestedAt).getTime() < 24 * 3600000)
        .forEach((v) => vs.reject(v.id, `Auto-rejected — no response within ${mins} minutes`))
    }
    run(); const i = setInterval(run, 30000); return () => clearInterval(i)
  }, [])
}
