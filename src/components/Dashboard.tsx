import { useState, useEffect } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, Cell } from 'recharts'

interface Bucket {
  start_str: string
  end_str: string
  dominant_emotion: string
  distribution: Record<string, number>
  count: number
  distracted_count: number
  avg_pitch: number
}

interface SummaryData {
  session: string
  users: string[]
  overall: {
    total_samples: number
    distribution: Record<string, number>
    distraction_rate: number
  }
  timeline: Bucket[]
}

const COLORS: Record<string, string> = {
  happy:     '#22c55e',
  neutral:   '#94a3b8',
  confused:  '#f59e0b',
  sad:       '#3b82f6',
  angry:     '#ef4444',
  fear:      '#a855f7',
  surprised: '#06b6d4',
}
const c = (e: string) => COLORS[e] ?? '#888'

const engagementScore = (d: SummaryData) => {
  const dist = d.overall.distribution
  const pos  = (dist.happy ?? 0) + (dist.neutral ?? 0)
  return Math.round(pos * (1 - d.overall.distraction_rate) * 100)
}

const flagged = (timeline: Bucket[]) =>
  timeline.filter(b =>
    (b.distribution.confused ?? 0) / b.count > 0.35 ||
    b.distracted_count / b.count > 0.3
  )

const topEmotion = (dist: Record<string, number>) =>
  Object.entries(dist).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'n/a'

export default function Dashboard() {
  const [sessions, setSessions]   = useState<string[]>([])
  const [selected, setSelected]   = useState<string>('')
  const [data, setData]           = useState<SummaryData | null>(null)
  const [insights, setInsights]   = useState<string | null>(null)
  const [loading, setLoading]     = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError]         = useState<string | null>(null)

  // load session list on mount
  useEffect(() => {
    fetch('/api/sessions')
      .then(r => r.json())
      .then(j => {
        setSessions(j.sessions ?? [])
        // auto-select if only one session
        if (j.sessions?.length === 1) setSelected(j.sessions[0])
      })
      .catch(() => setError('Could not reach server. Is server.js running?'))
  }, [])

  // load data when a session is selected
  useEffect(() => {
    if (!selected) return
    setLoading(true)
    setData(null)
    setInsights(null)
    setError(null)
    fetch(`/api/emotion-data?session=${encodeURIComponent(selected)}`)
      .then(r => r.json())
      .then(j => {
        if (j.error) throw new Error(j.error)
        setData(j)
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [selected])

  const refresh = async () => {
    if (!selected) return
    setRefreshing(true)
    try {
      await fetch('/api/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: selected }),
      })
      // reload
      const res  = await fetch(`/api/emotion-data?session=${encodeURIComponent(selected)}`)
      const json = await res.json()
      setData(json)
      setInsights(null)
    } catch {
      setError('Refresh failed.')
    }
    setRefreshing(false)
  }

  const getInsights = async () => {
    if (!data) return
    setAiLoading(true)
    try {
      const res  = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await res.json()
      setInsights(json.insights ?? json.error)
    } catch {
      setInsights('Request failed. Check ANTHROPIC_API_KEY in .env')
    }
    setAiLoading(false)
  }

  // ---- render ----

  if (error && !data) return (
    <div className="flex items-center justify-center h-screen bg-zinc-50">
      <p className="text-red-400 text-sm max-w-sm text-center">{error}</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-zinc-50" style={{ fontFamily: 'Inter, ui-sans-serif' }}>

      {/* header */}
      <div className="bg-white border-b border-zinc-200 px-8 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-zinc-900 tracking-tight">MoodMetrics</h1>
          {data && (
            <p className="text-xs text-zinc-400 mt-0.5">
              {data.timeline[0]?.start_str} &ndash; {data.timeline[data.timeline.length - 1]?.end_str}
              &nbsp;&middot;&nbsp;
              {data.users.length} audience {data.users.length === 1 ? 'member' : 'members'}
              &nbsp;&middot;&nbsp;
              {data.overall.total_samples} samples
            </p>
          )}
        </div>
        <div className="flex gap-2 items-center">
          {data && (
            <>
              <button
                onClick={refresh}
                disabled={refreshing}
                className="text-xs font-medium px-3 py-2 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50 disabled:opacity-40"
              >
                {refreshing ? 'Pulling...' : 'Pull Latest'}
              </button>
              <button
                onClick={getInsights}
                disabled={aiLoading}
                className="text-sm font-medium px-4 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-40 transition-colors"
              >
                {aiLoading ? 'Thinking...' : 'Get AI Coaching Tips'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">

        {/* session picker */}
        <div className="bg-white rounded-xl border border-zinc-200 p-5">
          <p className="text-xs text-zinc-400 uppercase tracking-wide mb-3">Select Presentation</p>
          {sessions.length === 0 ? (
            <p className="text-sm text-zinc-400">No sessions found. Run the audience logger first.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {sessions.map(s => (
                <button
                  key={s}
                  onClick={() => setSelected(s)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    selected === s
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading && (
          <p className="text-sm text-zinc-400 text-center py-8">Loading session data...</p>
        )}

        {data && (() => {
          const score  = engagementScore(data)
          const flags  = flagged(data.timeline)
          const top    = topEmotion(data.overall.distribution)
          const disPct = Math.round(data.overall.distraction_rate * 100)

          const chartData = data.timeline.map(b => {
            const row: Record<string, any> = { time: b.start_str }
            for (const [e, cnt] of Object.entries(b.distribution))
              row[e] = Math.round((cnt / b.count) * 100)
            row['distracted'] = Math.round((b.distracted_count / b.count) * 100)
            return row
          })

          const allEmotions = [...new Set(data.timeline.flatMap(b => Object.keys(b.distribution)))]

          const barData = Object.entries(data.overall.distribution)
            .sort((a, b) => b[1] - a[1])
            .map(([e, p]) => ({ emotion: e, pct: Math.round(p * 100) }))

          return <>

            {/* metric cards */}
            <div className="grid grid-cols-4 gap-4">
              <Card label="Engagement Score" value={`${score}%`} sub={score >= 70 ? 'good' : score >= 50 ? 'fair' : 'needs work'} />
              <Card label="Distraction Rate" value={`${disPct}%`} sub="heads down / looking away" />
              <Card label="Top Emotion"      value={top}          sub="across full session" />
              <Card label="Flagged Moments"  value={String(flags.length)} sub={flags.length === 0 ? 'none' : 'see below'} />
            </div>

            {/* timeline chart */}
            <div className="bg-white rounded-xl border border-zinc-200 p-6">
              <h2 className="text-sm font-semibold text-zinc-600 mb-4">Emotion Timeline (30-sec buckets)</h2>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={chartData}>
                  <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                  <YAxis unit="%" tick={{ fontSize: 10 }} domain={[0, 100]} />
                  <Tooltip formatter={(v: number) => `${v}%`} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {allEmotions.map(e => (
                    <Line key={e} type="monotone" dataKey={e} stroke={c(e)} strokeWidth={2} dot={false} />
                  ))}
                  <Line type="monotone" dataKey="distracted" stroke="#f43f5e" strokeWidth={1.5} strokeDasharray="4 2" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* breakdown + flags */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-zinc-200 p-6">
                <h2 className="text-sm font-semibold text-zinc-600 mb-4">Overall Breakdown</h2>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={barData} layout="vertical">
                    <XAxis type="number" unit="%" tick={{ fontSize: 10 }} domain={[0, 100]} />
                    <YAxis dataKey="emotion" type="category" tick={{ fontSize: 11 }} width={60} />
                    <Tooltip formatter={(v: number) => `${v}%`} />
                    <Bar dataKey="pct" radius={[0, 4, 4, 0]}>
                      {barData.map((entry, i) => <Cell key={i} fill={c(entry.emotion)} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-white rounded-xl border border-zinc-200 p-6">
                <h2 className="text-sm font-semibold text-zinc-600 mb-4">Flagged Moments</h2>
                {flags.length === 0
                  ? <p className="text-sm text-zinc-400">No notable drops detected.</p>
                  : <div className="space-y-3">
                      {flags.map((b, i) => (
                        <div key={i} className="flex gap-3 text-sm">
                          <span className="font-mono text-zinc-400 shrink-0">{b.start_str}</span>
                          <span className="text-zinc-700">
                            {(b.distribution.confused ?? 0) / b.count > 0.35
                              ? 'Confusion spike. Consider slowing down here.'
                              : 'Distraction spike. Audience attention dropped.'}
                          </span>
                        </div>
                      ))}
                    </div>
                }
              </div>
            </div>

            {/* audience members */}
            <div className="bg-white rounded-xl border border-zinc-200 p-5">
              <p className="text-xs text-zinc-400 uppercase tracking-wide mb-2">Audience Members Tracked</p>
              <p className="text-sm text-zinc-700">{data.users.join(', ')}</p>
            </div>

            {/* ai insights */}
            {insights && (
              <div className="bg-white rounded-xl border border-zinc-200 p-6">
                <h2 className="text-sm font-semibold text-zinc-600 mb-3">
                  AI Coaching Tips <span className="font-normal text-zinc-400">(Claude)</span>
                </h2>
                <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-wrap">{insights}</p>
              </div>
            )}

          </>
        })()}

      </div>
    </div>
  )
}

function Card({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="bg-white rounded-xl border border-zinc-200 p-5">
      <p className="text-xs text-zinc-400 uppercase tracking-wide">{label}</p>
      <p className="text-3xl font-bold text-zinc-900 mt-1 capitalize">{value}</p>
      <p className="text-xs text-zinc-400 mt-1">{sub}</p>
    </div>
  )
}
