import random
import time
import json
import os

# generates mock data that matches emotion_logger_fixed.py output
# useful for testing the pipeline without a webcam

os.makedirs("client_data", exist_ok=True)

emotions = ["happy", "neutral", "sad", "angry", "fear", "surprised"]
start_ms = int(time.time() * 1000)

with open("client_data/client_mock.jsonl", "w") as f:
    for i in range(100):
        ts = start_ms + i * 2000  # one sample every 2 seconds
        top_emotion = random.choice(emotions)
        entry = {
            "timestamp": ts,
            "user": "mock",
            "distracted": random.random() < 0.15,  # 15% distraction rate
            "pitch": round(random.uniform(-25, 10), 2),
            "emotion": top_emotion,
            "top_emotions": [
                {"emotion": top_emotion, "score": round(random.uniform(0.4, 0.8), 4)},
                {"emotion": random.choice(emotions), "score": round(random.uniform(0.1, 0.3), 4)},
                {"emotion": random.choice(emotions), "score": round(random.uniform(0.05, 0.15), 4)},
            ],
        }
        f.write(json.dumps(entry) + "\n")

print("Mock data written to client_data/client_mock.jsonl")
print("Run aggregate_fixed.py next to generate aggregated_summary.json")
