/**
 * Client-side schedule data + mutations for one agent.
 *
 * The dashboard counterpart to the `manage_schedule` tool. Reads and writes
 * hit the /api/agents/$agentId/schedules* routes (which call the schedule
 * service). Anon/guest callers get 401 from the API, so the caller must gate
 * on `isAnon` before showing the editor.
 */
import { useCallback, useEffect, useState } from 'react'
import { useUserStore } from '#/lib/use-user'

export interface ScheduleInputs {
  trigger: { cadence: 'daily' | 'weekly'; timeLocal: string; weekday?: number; timezone: string }
  action: { type: string; prompt?: string; params?: Record<string, unknown> }
  model?: string
  inputs?: Record<string, unknown>
  keepHistory?: boolean
}

export interface ScheduleRowView {
  id: string
  agentId: string
  cadence: 'daily' | 'weekly'
  timeLocal: string
  weekday: number | null
  timezone: string
  inputs: Record<string, unknown> | null
  action: { type: string; prompt?: string } | null
  model: string | null
  keepHistory: boolean
  enabled: boolean
  /** Delivery channel ids (TICKET-082). */
  delivery?: string[] | null
  nextRunAt: string
  lastRunAt: string | null
  lastStatus: string | null
}

export interface ScheduleRunView {
  id: string
  scheduleId: string
  agentId: string
  scheduledFor: string
  status: string
  threadId: string | null
  creditsSpent: string | null
  error: string | null
  createdAt: string
}

export interface ScheduleApiData {
  schedules: ScheduleRowView[]
  runs: ScheduleRunView[]
  /** Daily *run* cap across all agents. */
  cap: number
  /** Max *schedules* a user may hold (enabled only). Absent on older responses. */
  scheduleCap?: number
  /** Enabled schedules across all agents — the cap is per user. */
  enabledSchedules?: number
  usedToday: number
  timezone: string
}

/** Load an agent's schedules + recent runs. Refetches after every mutation. */
export function useAgentSchedules(agentId: string) {
  const user = useUserStore((s) => s.user)
  const [data, setData] = useState<ScheduleApiData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!user || user.anon) {
      setData(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    fetch(`/api/agents/${encodeURIComponent(agentId)}/schedules`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((d) => {
        if (!cancelled) {
          setData(d as ScheduleApiData)
          setError(null)
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load schedules')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [agentId, user, version])

  const mutate = useCallback(
    async (
      method: 'POST' | 'PATCH' | 'DELETE',
      path: string,
      body?: Record<string, unknown>,
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) return { ok: false, error: data.error ?? 'Request failed' }
      refresh()
      return { ok: true }
    },
    [refresh],
  )

  return {
    data,
    loading,
    error,
    refresh,
    create: (body: ScheduleInputs) =>
      mutate('POST', `/api/agents/${encodeURIComponent(agentId)}/schedules`, body as unknown as Record<string, unknown>),
    update: (scheduleId: string, body: Partial<ScheduleInputs> & { enabled?: boolean }) =>
      mutate(
        'PATCH',
        `/api/agents/${encodeURIComponent(agentId)}/schedules/${encodeURIComponent(scheduleId)}`,
        body as unknown as Record<string, unknown>,
      ),
    del: (scheduleId: string) =>
      mutate('DELETE', `/api/agents/${encodeURIComponent(agentId)}/schedules/${encodeURIComponent(scheduleId)}`),
    /**
     * Run a schedule immediately through the cron path (POST on the row).
     * Slow by nature — a run is a full model turn — so callers show a
     * spinner and `refresh()` picks up the new ledger row afterwards.
     */
    runNow: async (scheduleId: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/schedules/${encodeURIComponent(scheduleId)}`,
        { method: 'POST' },
      )
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) return { ok: false, error: data.error ?? 'Run failed' }
      refresh()
      return { ok: true }
    },
  }
}

/**
 * All the user's schedules across every agent. Used by the /schedules page.
 * Read-only list + refresh (create/edit/delete happen via useAgentSchedules).
 */
export function useAllSchedules() {
  const user = useUserStore((s) => s.user)
  const [data, setData] = useState<ScheduleApiData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!user || user.anon) {
      setData(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    fetch('/api/schedules')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((d) => {
        if (!cancelled) {
          setData(d as ScheduleApiData)
          setError(null)
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load schedules')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user, version])

  return { data, loading, error, refresh }
}

/**
 * Edit / delete / run a generic (agent-less) schedule. Mirrors the agent-bound
 * mutators in `useAgentSchedules`, but hits the agent-free routes.
 */
export async function updateGenericSchedule(
  scheduleId: string,
  body: {
    trigger?: { cadence: 'daily' | 'weekly'; timeLocal: string; weekday?: number; timezone: string }
    prompt?: string
    model?: string
    keepHistory?: boolean
    enabled?: boolean
    /** Delivery channel ids (TICKET-082). */
    delivery?: string[]
  },
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/schedules/${encodeURIComponent(scheduleId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  return res.ok ? { ok: true } : { ok: false, error: data.error ?? 'Could not update schedule' }
}

export async function deleteGenericSchedule(
  scheduleId: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/schedules/${encodeURIComponent(scheduleId)}`, { method: 'DELETE' })
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  return res.ok ? { ok: true } : { ok: false, error: data.error ?? 'Could not delete schedule' }
}

/**
 * Run any schedule now. Generic schedules have no agent to route through, so
 * this goes to the agent-free route; agent ones keep their existing path.
 */
export async function runScheduleNow(
  scheduleId: string,
  agentId: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `/api/agents/${encodeURIComponent(agentId)}/schedules/${encodeURIComponent(scheduleId)}`,
    { method: 'POST' },
  )
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  return res.ok ? { ok: true } : { ok: false, error: data.error ?? 'Run failed' }
}

/** True when a schedule row is an agent-less prompt schedule. */
export function isGenericSchedule(schedule: { action: unknown }): boolean {
  return (schedule.action as { generic?: boolean } | null)?.generic === true
}

/**
 * Create an agent-less scheduled prompt from `/schedules`.
 *
 * Separate from `useAgentSchedules.create` because there is no agent: the
 * request goes to `/api/schedules/create` and the schedule runs in the default
 * mode with the user's own sources.
 */
export async function createGenericSchedule(input: {
  trigger: { cadence: 'daily' | 'weekly'; timeLocal: string; weekday?: number; timezone: string }
  prompt: string
  model?: string
  keepHistory?: boolean
  /** Delivery channel ids (TICKET-082). Empty = thread only. */
  delivery?: string[]
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/schedules/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) return { ok: false, error: data.error ?? 'Could not create schedule' }
  return { ok: true }
}