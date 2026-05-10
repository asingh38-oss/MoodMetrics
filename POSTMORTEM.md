# MoodMetrics — Post-Mortem

This was my first hackathon. The project worked in demos but the codebase was a mess underneath. Coming back to it later, here's an honest breakdown of what we got wrong and what I fixed.

---

## What the project was supposed to do

Audience members run a Python webcam client during a presentation. Each client detects facial emotions and head pose, logs timestamped data, and syncs it to a shared GitHub repo. After the presentation, the host aggregates everyone's logs and the React dashboard displays engagement over time, emotion breakdowns, and AI-generated coaching tips via Gemini.

Simple enough pipeline: **capture → log → aggregate → serve → display.**

We shipped all five pieces. None of them connected to each other.

---

## What actually broke

### 1. The logger and aggregator never agreed on a format

`emotion_logger.py` wrote files here:
```
user_data/emotion_data_{USER_ID}.json
```

With this schema:
```json
{"timestamp": "2026-02-21 14:01:37.662", "top_emotions": [{"emotion": "neutral", "score": 0.41}]}
```

`aggregate.py` read files from here:
```
client_data/*.jsonl
```

And expected this schema:
```json
{"timestamp": 1740149297000, "emotion": "neutral"}
```

Different directory, different file format (JSON array vs JSONL), different timestamp format (string vs ms int), different emotion field (nested array vs flat string). These two scripts were written independently and never tested together. We assumed they matched because both said "emotion data."

**Fix:** Unified the logger to write JSONL to `client_data/`, ms-int timestamps, and added a flat `"emotion"` field alongside `top_emotions` so the aggregator doesn't have to dig into nested arrays.

---

### 2. Two separate aggregation scripts doing different things

`aggregate.py` produced `aggregated_summary.json` from JSONL files.  
`Host.py` pulled from GitHub and merged JSON files from `user_data/` into `master_emotion_data.json`.

Two teammates built these in parallel. Neither script's output fed the frontend. `master_emotion_data.json` ended up in the repo as a dead artifact.

**Fix:** Deleted `Host.py`. Fixed `aggregate.py` to be the single source of truth. The GitHub sync stays in the logger where it belongs.

---

### 3. The frontend always used mock data

`App.tsx` fetched `/api/emotion-data` to get real aggregated data. No server existed to handle this request. It silently fell back to generated mock data every single time. We never noticed during the demo because mock data looks the same as real data on a chart.

```ts
// this was always failing silently
const response = await fetch('/api/emotion-data');
```

**Fix:** Added `server.js`, a minimal Express server that serves `aggregated_summary.json` at `/api/emotion-data`. Added a Vite proxy so the dev server forwards `/api` calls to Express. The frontend now loads real data.

---

### 4. `app.py` was a stub

There was a Flask backend (`app.py`) for video file analysis with Whisper transcription and FER emotion detection. The actual emotion processing functions were replaced with comments:

```python
# ... (rest of your emotion detection code remains the same) ...
```

They were never the same. This file never ran. We kept it in the repo because it looked complete.

**Fix:** Not restoring this for now. The live webcam pipeline covers the core use case. If video file analysis is added later it should be a separate service.

---

## Root causes

**We split the work without defining contracts.** Each person built their piece in isolation. I wrote the logger, someone else wrote the aggregator, someone else wrote the frontend. We never sat down and said "here is exactly what the logger outputs and here is exactly what the aggregator reads." We assumed alignment that didn't exist.

**We tested each piece in isolation, not end-to-end.** The logger worked. The aggregator worked on mock data. The frontend loaded mock data fine. The demo used mock data. So everything looked fine. The actual pipeline from webcam to dashboard never ran.

**We didn't version the data schema.** When one script changed its output format, nothing downstream broke visibly because nothing downstream was actually consuming it.

---

## What I'd do differently

Define the data schema first, in a shared file, before writing any of the capture or aggregation code. Something like `schema.py` or a documented JSON spec that both the logger and aggregator import. Any mismatch fails loudly at startup rather than silently producing empty dashboards.

Run an end-to-end smoke test early, even with fake data. One terminal running the logger, one running the aggregator, one running the frontend. If the chart shows data, the pipeline works. We never did this until the demo.

Don't keep stub files in the repo. `app.py` with comment placeholders made the codebase look more complete than it was.

---

## Fixed pipeline

```
emotion_logger_fixed.py  →  client_data/emotion_{USER_ID}.jsonl
                                        ↓
                            aggregate_fixed.py
                                        ↓
                            aggregated_summary.json
                                        ↓
                            server.js  (/api/emotion-data)
                                        ↓
                            React dashboard (App.tsx)
```

To run locally:

```bash
# terminal 1: start emotion capture (needs webcam)
python emotion_logger_fixed.py

# or generate mock data for testing
python generate_mock_fixed.py

# terminal 2: aggregate
python aggregate_fixed.py

# terminal 3: start API server
node server.js

# terminal 4: start frontend
npm run dev
```
