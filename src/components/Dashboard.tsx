import { useState, useEffect } from 'react'
import {
  LineChart, Line, XAxis, YAxis, Tooltip,
  Legend, ResponsiveContainer, BarChart, Bar, Cell
} from 'recharts'

// types for what aggregate_fixed.py actually outputs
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
  overall: {
    total_samples: number
    distribution: Record<string, number>
    distraction_rate: number
  }
  timeline: Bucket[]
}

// emotion -> color
const COLORS: Record<string, string> = {
  happy:     '#22c55e',
  neutral:   '#94a3b8',
  confused:  '#f59e0b',
  sad:       '#3b82f6',
  angry:     '#ef4444',
  fear:      '#a855f7',
  surprised: '#06b6d4',
  surprised_: '#06b6d4', // fer sometimes outputs 'surprised'
}
const getColor = (e: string) => COLORS[e] ?? '#888'

// engagement score: how much of the session was positive and attentive
// formula: (happy + neutral) * (1 - distraction_rate)
function engagementScore(data: SummaryData): number {
  const d = data.overall.distribution
  const pos = (d.happy ?? 0) + (d.neutral ?? 0)
  return Math.round(pos * (1 - data.overall.distraction_rate) * 100)
}

// find buckets where confusion or distraction spiked
function flaggedBuckets(timeline: Bucket[]): Bucket[] {
  return timeline.filter(b => {
    const confRate = (b.distribution.confused ?? 0) / b.count
    const distRate = b.distracted_count / b.count
    return confRate > 0.35 || distRate > 0.3
  })
}

// top emotion from distribution map
function topEmotion(dist: Record<string, number>): string {
  return Object.entries(dist).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'n/a'
}

export default function Dashboard() {
  const [data, setData]         = useState<SummaryData | null>(null)
  const [insights, setInsights] = useState<string | null>(null)
  const [loading, setLoading]   = useState(true)
  const [aiLoading, setAiLoading] = useState(false)
  const [error, setError]       = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/emotion-data')
      .then(r => {
        if (!r.ok) throw new Error('fetch failed')
        return r.json()
      })
      .then(setData)
      .catch(() => setError('Could not load session data. Run aggregate_fixed.py first, then start server.js.'))
      .finally(() => setLoading(false))
  }, [])

  const fetchInsights = async () => {
    if (!data) return
    setAiLoading(true)
    try {
      const res = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await res.json()
      setInsights(json.insights ?? json.error)
    } catch {
      setInsights('Request failed. Make sure ANTHROPIC_API_KEY is set and server.js is running.')
    }
    setAiLoading(false)
  }

  if (loading) return (
    <div className="flex items-center justify-center h-screen bg-zinc-50">
      <p className="text-zinc-400 text-sm">Loading session data...</p>
    </div>
  )

  if (error || !data) return (
    <div className="flex items-center justify-center h-screen bg-zinc-50">
      <p className="text-red-400 text-sm">{error ?? 'No data.'}</p>
    </div>
  )

  const score   = engagementScore(data)
  const flags   = flaggedBuckets(data.timeline)
  const top     = topEmotion(data.overall.distribution)
  const disPct  = Math.round(data.overall.distraction_rate * 100)

  const sessionStart = data.timeline[0]?.start_str ?? '—'
  const sessionEnd   = data.timeline[data.timeline.length - 1]?.end_str ?? '—'

  // normalize timeline buckets to percentages for the chart
  const chartData = data.timeline.map(b => {
    const row: Record<string, any> = { time: b.start_str }
    for (const [emotion, count] of Object.entries(b.distribution)) {
      row[emotion] = Math.round((count / b.count) * 100)
    }
    row['distracted'] = Math.round((b.distracted_count / b.count) * 100)
    return row
  })

  const allEmotions = [...new Set(data.timeline.flatMap(b => Object.keys(b.distribution)))]

  // bar chart data for overall breakdown
  const barData = Object.entries(data.overall.distribution)
    .sort((a, b) => b[1] - a[1])
    .map(([emotion, pct]) => ({ emotion, pct: Math.round(pct * 100) }))

  return (
    <div className="min-h-screen bg-zinc-50" style={{ fontFamily: 'Inter, ui-sans-serif, system-ui' }}>

      {/* top bar */}
      <div className="bg-white border-b border-zinc-200 px-8 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-zinc-900 tracking-tight">MoodMetrics</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            {sessionStart} &ndash; {sessionEnd} &nbsp;&middot;&nbsp; {data.overall.total_samples} samples
          </p>
        </div>
        <button
          onClick={fetchInsights}
          disabled={aiLoading}
          className="text-sm font-medium px-4 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-40 transition-colors"
        >
          {aiLoading ? 'Thinking...' : 'Get AI Coaching Tips'}
        </button>
      </div>

      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">

        {/* 4 metric cards */}
        <div className="grid grid-cols-4 gap-4">
          <Card label="Engagement Score" value={`${score}%`} sub={score >= 70 ? 'good' : score >= 50 ? 'fair' : 'needs work'} />
          <Card label="Distraction Rate" value={`${disPct}%`} sub="heads down / looking away" />
          <Card label="Top Emotion"      value={top}          sub="across full session" />
          <Card label="Flagged Moments"  value={String(flags.length)} sub={flags.length === 0 ? 'none' : 'see below'} />
        </div>

        {/* emotion timeline */}
        <div className="bg-white rounded-xl border border-zinc-200 p-6">
          <h2 className="text-sm font-semibold text-zinc-600 mb-4">Emotion Timeline (30-sec buckets)</h2>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData}>
              <XAxis dataKey="time" tick={{ fontSize: 10 }} />
              <YAxis unit="%" tick={{ fontSize: 10 }} domain={[0, 100]} />
              <Tooltip formatter={(v: number) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {allEmotions.map(e => (
                <Line
                  key={e}
                  type="monotone"
                  dataKey={e}
                  stroke={getColor(e)}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
              {/* distraction shown as dashed line */}
              <Line
                type="monotone"
                dataKey="distracted"
                stroke="#f43f5e"
                strokeWidth={1.5}
                strokeDasharray="4 2"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* overall breakdown + flagged side by side */}
        <div className="grid grid-cols-2 gap-4">

          {/* bar chart breakdown */}
          <div className="bg-white rounded-xl border border-zinc-200 p-6">
            <h2 className="text-sm font-semibold text-zinc-600 mb-4">Overall Breakdown</h2>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={barData} layout="vertical">
                <XAxis type="number" unit="%" tick={{ fontSize: 10 }} domain={[0, 100]} />
                <YAxis dataKey="emotion" type="category" tick={{ fontSize: 11 }} width={60} />
                <Tooltip formatter={(v: number) => `${v}%`} />
                <Bar dataKey="pct" radius={[0, 4, 4, 0]}>
                  {barData.map((entry, i) => (
                    <Cell key={i} fill={getColor(entry.emotion)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* flagged moments */}
          <div className="bg-white rounded-xl border border-zinc-200 p-6">
            <h2 className="text-sm font-semibold text-zinc-600 mb-4">Flagged Moments</h2>
            {flags.length === 0 ? (
              <p className="text-sm text-zinc-400">No notable drops detected.</p>
            ) : (
              <div className="space-y-3">
                {flags.map((b, i) => {
                  const isConf = (b.distribution.confused ?? 0) / b.count > 0.35
                  return (
                    <div key={i} className="flex gap-3 text-sm">
                      <span className="font-mono text-zinc-400 shrink-0">{b.start_str}</span>
                      <span className="text-zinc-700">
                        {isConf
                          ? 'Confusion spike. Consider slowing down or checking in.'
                          : 'Distraction spike. Audience attention dropped.'}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* ai insights panel, only shows after clicking the button */}
        {insights && (
          <div className="bg-white rounded-xl border border-zinc-200 p-6">
            <h2 className="text-sm font-semibold text-zinc-600 mb-3">
              AI Coaching Tips <span className="font-normal text-zinc-400">(Claude)</span>
            </h2>
            <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-wrap">{insights}</p>
          </div>
        )}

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
