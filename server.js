// server.js
// express API that sits between the React frontend and the python data pipeline
// run this alongside `npm run dev` in a second terminal

import 'dotenv/config'
import express from 'express'
import { readFileSync, existsSync } from 'fs'
import { execSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app  = express()
const PORT = 3001

const SUMMARY_FILE  = path.join(__dirname, 'aggregated_summary.json')
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY

app.use(express.json())

// serves the aggregated emotion data to the React dashboard
app.get('/api/emotion-data', (req, res) => {
    if (!existsSync(SUMMARY_FILE)) {
        try {
            console.log('[server] summary missing, running aggregate_fixed.py...')
            execSync('python aggregate_fixed.py', { stdio: 'inherit' })
        } catch {
            return res.status(500).json({ error: 'run aggregate_fixed.py first' })
        }
    }
    try {
        const data = JSON.parse(readFileSync(SUMMARY_FILE, 'utf-8'))
        res.json(data)
    } catch {
        res.status(500).json({ error: 'could not read aggregated_summary.json' })
    }
})

// calls Claude with the aggregated data, returns 3 coaching tips
app.post('/api/insights', async (req, res) => {
    if (!ANTHROPIC_KEY) {
        return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in .env' })
    }

    const data       = req.body
    const dist       = data.overall?.distribution ?? {}
    const distrRate  = data.overall?.distraction_rate ?? 0
    const total      = data.overall?.total_samples ?? 0
    const timeline   = data.timeline ?? []

    const timelineText = timeline
        .map(b => `${b.start_str}-${b.end_str}: dominant=${b.dominant_emotion}, distracted=${b.distracted_count}/${b.count}`)
        .join('\n')

    const prompt = `You are a presentation coach giving feedback to a professor.

Here is audience emotion data from their lecture:

Overall emotion distribution: ${JSON.stringify(dist)}
Distraction rate: ${Math.round(distrRate * 100)}%
Total samples: ${total}

Timeline (30-second buckets):
${timelineText}

Give exactly 3 coaching tips. Reference specific time ranges where relevant.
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
        if (!response.ok) {
            console.error('[server] anthropic error:', json)
            return res.status(500).json({ error: json.error?.message ?? 'anthropic request failed' })
        }

        res.json({ insights: json.content?.[0]?.text ?? 'no response' })
    } catch (e) {
        console.error('[server] fetch error:', e)
        res.status(500).json({ error: 'could not reach anthropic api' })
    }
})

app.listen(PORT, () => {
    console.log(`[server] running at http://localhost:${PORT}`)
    console.log(`[server] ANTHROPIC_API_KEY ${ANTHROPIC_KEY ? 'found' : 'MISSING -- add to .env'}`)
})
