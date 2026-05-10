import glob
import json
import argparse
from collections import Counter
from datetime import datetime

parser = argparse.ArgumentParser()
parser.add_argument("--session", required=True, help="session code to aggregate")
args = parser.parse_args()

SESSION = args.session

def load_data():
    path = f"sessions/{SESSION}/*.jsonl"
    files = glob.glob(path)
    if not files:
        print(f"no JSONL files found at {path}")
        return []
    for filepath in files:
        with open(filepath) as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                record = json.loads(line)
                record["timestamp_sec"] = record["timestamp"] / 1000.0
                yield record

def aggregate():
    records = list(load_data())
    if not records:
        print(f"no data for session '{SESSION}'")
        return None

    emotions = [r["emotion"] for r in records]
    total    = len(emotions)
    counts   = Counter(emotions)
    dist     = {e: round(c / total, 4) for e, c in counts.items()}
    distr    = round(sum(1 for r in records if r.get("distracted")) / total, 4)

    # unique users in this session
    users = sorted(set(r["user"] for r in records))

    timestamps = [r["timestamp_sec"] for r in records]
    start_time = min(timestamps)
    end_time   = max(timestamps)
    bucket_size = 30

    buckets = []
    cur = start_time
    while cur < end_time:
        end = cur + bucket_size
        bucket = [r for r in records if cur <= r["timestamp_sec"] < end]
        if bucket:
            be    = [r["emotion"] for r in bucket]
            dom   = Counter(be).most_common(1)[0][0]
            bdist = dict(Counter(be))
            dcnt  = sum(1 for r in bucket if r.get("distracted"))
            pitch = round(sum(r.get("pitch", 0) for r in bucket) / len(bucket), 2)
        else:
            dom, bdist, dcnt, pitch = None, {}, 0, 0.0

        buckets.append({
            "start":           cur,
            "end":             end,
            "dominant_emotion": dom,
            "distribution":    bdist,
            "count":           len(bucket),
            "distracted_count": dcnt,
            "avg_pitch":       pitch,
            "start_str":       datetime.fromtimestamp(cur).strftime("%H:%M:%S"),
            "end_str":         datetime.fromtimestamp(end).strftime("%H:%M:%S"),
        })
        cur = end

    buckets = [b for b in buckets if b["count"] > 0]

    summary = {
        "session": SESSION,
        "users":   users,
        "overall": {
            "total_samples":    total,
            "distribution":     dist,
            "distraction_rate": distr,
        },
        "timeline": buckets,
    }

    out_path = f"sessions/{SESSION}/summary.json"
    with open(out_path, "w") as f:
        json.dump(summary, f, indent=2)

    print(f"done: {total} samples from {len(users)} users, {len(buckets)} buckets -> {out_path}")
    return summary

if __name__ == "__main__":
    aggregate()
