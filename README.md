# MoodMetrics

Tracks audience emotion and attention during presentations using webcam data. At the end of a session, aggregates everyone's logs and generates a dashboard with engagement metrics and Claude-powered coaching tips.

Built at a hackathon, then refactored. See [POSTMORTEM.md](POSTMORTEM.md) for what broke the first time and why.

---

## How it works

```
audience webcams
    └── emotion_logger_fixed.py (runs on each client)
            └── client_data/emotion_{USER_ID}.jsonl
                    └── aggregate_fixed.py
                            └── aggregated_summary.json
                                    └── server.js (/api/emotion-data, /api/insights)
                                            └── React dashboard
```

Each audience member runs the Python logger during the presentation. It samples face data once per second and writes JSONL. After the presentation, the presenter runs the aggregator and starts the dashboard.

---

## Setup

**Python (audience clients)**

```bash
pip install opencv-python fer numpy mediapipe python-dotenv gitpython
```

**Node (dashboard + server)**

```bash
npm install
```

**Environment**

```bash
cp .env.example .env
# fill in ANTHROPIC_API_KEY, GITHUB_TOKEN, GITHUB_USER, GITHUB_REPO
```

---

## Running it

**During the presentation (each audience member):**

```bash
python emotion_logger_fixed.py
# enter your USER_ID when prompted
# press q when the presentation ends
```

**After the presentation (presenter):**

```bash
# terminal 1: aggregate the data
python aggregate_fixed.py

# terminal 2: start the API server
npm run server

# terminal 3: start the frontend
npm run dev
# open http://localhost:3000
```

**For testing without a webcam:**

```bash
python generate_mock_fixed.py
python aggregate_fixed.py
npm run server
npm run dev
```

---

## Project structure

```
MoodMetrics/
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   └── components/
│       └── Dashboard.tsx
├── emotion_logger_fixed.py
├── aggregate_fixed.py
├── generate_mock_fixed.py
├── server.js
├── vite.config.ts
├── index.html
├── package.json
├── .env.example
├── POSTMORTEM.md
└── README.md
```

---

## What the dashboard shows

- Engagement score (positive emotions * attentiveness)
- Distraction rate (head pose tracking via MediaPipe)
- Emotion timeline chart (30-second buckets)
- Flagged moments where confusion or distraction spiked
- AI coaching tips from Claude (click the button after loading)
