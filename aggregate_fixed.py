import glob
import json
from collections import Counter
from datetime import datetime

def load_data(data_dir="client_data"):
    # FIX 1: schema now matches emotion_logger_fixed.py output
    # each record has: timestamp (ms int), user, distracted, pitch, top_emotions, emotion
    for filepath in glob.glob(f"{data_dir}/*.jsonl"):
        with open(filepath, "r") as f:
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
        print("No data found. Run emotion_logger_fixed.py first, or generate_mock.py for test data.")
        error_summary = {"error": "No data found"}
        with open("aggregated_summary.json", "w") as f:
            json.dump(error_summary, f, indent=2)
        return error_summary

    # overall emotion distribution using the top emotion per sample
    # FIX 2: pull from the "emotion" convenience field we added to the logger
    emotions = [r["emotion"] for r in records]
    total = len(emotions)
    emotion_counts = Counter(emotions)
    overall_dist = {e: round(count / total, 4) for e, count in emotion_counts.items()}

    # overall distraction rate
    distraction_rate = round(sum(1 for r in records if r.get("distracted", False)) / total, 4)

    # 30-second timeline buckets
    timestamps = [r["timestamp_sec"] for r in records]
    start_time = min(timestamps)
    end_time = max(timestamps)
    bucket_size = 30

    buckets = []
    current = start_time
    while current < end_time:
        bucket_end = current + bucket_size
        bucket_records = [r for r in records if current <= r["timestamp_sec"] < bucket_end]

        if bucket_records:
            bucket_emotions = [r["emotion"] for r in bucket_records]
            dominant = Counter(bucket_emotions).most_common(1)[0][0]
            dist = dict(Counter(bucket_emotions))
            # FIX 3: include per-bucket distraction and avg pitch so the frontend can use them
            distracted_count = sum(1 for r in bucket_records if r.get("distracted", False))
            avg_pitch = round(sum(r.get("pitch", 0) for r in bucket_records) / len(bucket_records), 2)
        else:
            dominant, dist, distracted_count, avg_pitch = None, {}, 0, 0.0

        buckets.append({
            "start": current,
            "end": bucket_end,
            "dominant_emotion": dominant,
            "distribution": dist,
            "count": len(bucket_records),
            "distracted_count": distracted_count,
            "avg_pitch": avg_pitch,
            "start_str": datetime.fromtimestamp(current).strftime("%H:%M:%S"),
            "end_str": datetime.fromtimestamp(bucket_end).strftime("%H:%M:%S"),
        })
        current = bucket_end

    # remove empty trailing buckets
    buckets = [b for b in buckets if b["count"] > 0]

    summary = {
        "overall": {
            "total_samples": total,
            "distribution": overall_dist,
            "distraction_rate": distraction_rate,
        },
        "timeline": buckets,
    }

    with open("aggregated_summary.json", "w") as f:
        json.dump(summary, f, indent=2)

    print(f"Done. {total} samples across {len(buckets)} buckets -> aggregated_summary.json")
    return summary

if __name__ == "__main__":
    aggregate()
