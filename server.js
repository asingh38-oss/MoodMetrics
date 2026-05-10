// server.js
import 'dotenv/config'
import express from 'express'
import { readFileSync, existsSync, readdirSync } from 'fs'
import { execSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname     = path.dirname(fileURLToPath(import.meta.url))
const app           = express()
const PORT          = 3001
const SESSIONS_DIR  = path.join(__dirname, 'sessions')
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY

app.use(express.json())

// list all available session folders
app.get('/api/sessions', (req, res) => {
    try {
        if (!existsSync(SESSIONS_DIR)) return res.json({ sessions: [] })
        const sessions = readdirSync(SESSIONS_DIR, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => d.name)
        res.json({ sessions })
    } catch {
        res.status(500).json({ error: 'could not list sessions' })
    }
})

// pull and aggregate data for a specific session
app.get('/api/emotion-data', (req, res) => {
    const session = req.query.session
    if (!session) return res.status(400).json({ error: 'pass ?session=ID' })

    const summaryPath = path.join(SESSIONS_DIR, session, 'summary.json')

    // run aggregation if summary doesn't exist yet
    if (!existsSync(summaryPath)) {
        try {
            // pull latest from github first
            console.log(`[server] pulling latest data for session ${session}...`)
            execSync('git pull origin main --quiet', { stdio: 'inherit' })
            execSync(`python aggregate_fixed.py --session ${session}`, { stdio: 'inherit' })
        } catch (e) {
            return res.status(500).json({
                error: `aggregation failed for session "${session}". make sure JSONL files exist in sessions/${session}/`
            })
        }
    }

    try {
        const data = JSON.parse(readFileSync(summaryPath, 'utf-8'))
        res.json(data)
    } catch {
        res.status(500).json({ error: 'could not read summary.json' })
    }
})

// force re-aggregate a session (useful after audience members push new data)
app.post('/api/refresh', (req, res) => {
    const session = req.body.session
    if (!session) return res.status(400).json({ error: 'pass { session: "ID" }' })
    try {
        execSync('git pull origin main --quiet', { stdio: 'inherit' })
        execSync(`python aggregate_fixed.py --session ${session}`, { stdio: 'inherit' })
        res.json({ ok: true, session })
    } catch (e) {
        res.status(500).json({ error: 'refresh failed: ' + e.message })
    }
})

// Claude coaching tips
app.post('/api/insights', async (req, res) => {
    if (!ANTHROPIC_KEY) {
        return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in .env' })
    }

    const data         = req.body
    const dist         = data.overall?.distribution ?? {}
    const distrRate    = data.overall?.distraction_rate ?? 0
    const total        = data.overall?.total_samples ?? 0
    const session      = data.session ?? 'unknown'
    const users        = data.users ?? []
    const timeline     = data.timeline ?? []

    const timelineText = timeline
        .map(b => `${b.start_str}-${b.end_str}: dominant=${b.dominant_emotion}, distracted=${b.distracted_count}/${b.count}`)
        .join('\n')

    const prompt = `You are a presentation coach giving feedback to a professor.

Session: ${session}
Audience members: ${users.join(', ')} (${users.length} people)
Overall emotion distribution: ${JSON.stringify(dist)}
Distraction rate: ${Math.round(distrRate * 100)}%
Total samples: ${total}

Timeline:
${timelineText}

Give exactly 3 coaching tips. Reference specific time ranges where the data shows something notable.
Under 200 words total. Number them 1, 2, 3. No intro sentence, just start with "1."`

    try {
        const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': ANTHROPIC_KEY,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model: 'claude-haiku-4-5-20251001',
                max_tokens: 350,
                messages: [{ role: 'user', content: prompt }],
            }),
        })
        const json = await response.json()
        if (!response.ok) return res.status(500).json({ error: json.error?.message })
        res.json({ insights: json.content?.[0]?.text ?? 'no response' })
    } catch (e) {
        res.status(500).json({ error: 'anthropic call failed' })
    }
})

app.listen(PORT, () => {
    console.log(`[server] running at http://localhost:${PORT}`)
    console.log(`[server] ANTHROPIC_API_KEY ${ANTHROPIC_KEY ? 'found' : 'MISSING'}`)
})
