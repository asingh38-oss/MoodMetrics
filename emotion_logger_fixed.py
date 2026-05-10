import os
import cv2
import time
import json
import subprocess
import numpy as np
import threading
import argparse
from datetime import datetime
from dotenv import load_dotenv
from fer.fer import FER
import mediapipe as mp

load_dotenv()
TOKEN = os.getenv("GITHUB_TOKEN")
USER  = os.getenv("GITHUB_USER")
REPO  = os.getenv("GITHUB_REPO")

# pull name + session from CLI args (audience_gui.py passes these in)
parser = argparse.ArgumentParser()
parser.add_argument("--name",    required=True)
parser.add_argument("--session", required=True)
args = parser.parse_args()

USER_ID    = args.name
SESSION_ID = args.session

# write to sessions/{session}/{name}.jsonl so each presentation stays separate
DATA_FOLDER = os.path.join("sessions", SESSION_ID)
os.makedirs(DATA_FOLDER, exist_ok=True)
JSON_FILE = os.path.join(DATA_FOLDER, f"emotion_{USER_ID}.jsonl")

def submit_to_github():
    def upload():
        if not all([TOKEN, USER, REPO]):
            print("[git] missing .env credentials, skipping push")
            return
        remote_url = f"https://{TOKEN}@github.com/{USER}/{REPO}.git"
        try:
            subprocess.run(["git", "remote", "set-url", "origin", remote_url], check=True)
            subprocess.run(["git", "add", "sessions/"], check=True)
            msg = f"{USER_ID} / {SESSION_ID} / {datetime.now().strftime('%Y-%m-%d %H:%M')}"
            subprocess.run(["git", "commit", "-m", msg], check=True)
            subprocess.run(["git", "pull", "--rebase", "origin", "main"], check=True)
            subprocess.run(["git", "push", "origin", "main"], check=True)
            print(f"[git] pushed data for {USER_ID} ({SESSION_ID})")
        except Exception as e:
            print(f"[git] push failed: {e}")
    threading.Thread(target=upload, daemon=True).start()

camera_matrix = np.array([[617.0, 0., 327.4], [0., 616.4, 245.7], [0., 0., 1.]], dtype="double")
dist_coeffs   = np.zeros((4, 1))
MODEL_POINTS  = np.array([
    [0.0, 0.0, 0.0], [0.0, -330.0, -65.0], [-225.0, 170.0, -135.0],
    [225.0, 170.0, -135.0], [-150.0, -150.0, -125.0], [150.0, -150.0, -125.0]
], dtype=np.float32)
LANDMARK_IDS = [1, 152, 263, 33, 287, 57]

def get_image_points(landmarks, w, h):
    return np.array(
        [(int(landmarks.landmark[idx].x * w), int(landmarks.landmark[idx].y * h))
         for idx in LANDMARK_IDS], dtype=np.float32)

mp_face_mesh = mp.solutions.face_mesh
detector     = FER(mtcnn=False)
cap          = cv2.VideoCapture(0)

last_update = time.time()
interval    = 1
collected   = []

print(f"[logger] {USER_ID} | session: {SESSION_ID} | writing to {JSON_FILE}")
print("[logger] press q to stop")

with mp_face_mesh.FaceMesh(max_num_faces=1, refine_landmarks=True) as face_mesh:
    while cap.isOpened():
        ok, frame = cap.read()
        if not ok:
            break

        h, w, _ = frame.shape
        now     = time.time()

        results = detector.detect_emotions(frame)
        if results:
            collected.append(results[0]["emotions"])
            (ex, ey, ew, eh) = results[0]["box"]
            cv2.rectangle(frame, (ex, ey), (ex + ew, ey + eh), (0, 255, 0), 2)

        rgb          = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mesh_results = face_mesh.process(rgb)
        pitch_val    = 0.0
        distracted   = False

        if mesh_results.multi_face_landmarks:
            lm  = mesh_results.multi_face_landmarks[0]
            pts = get_image_points(lm, w, h)
            ok2, rot_vec, _ = cv2.solvePnP(MODEL_POINTS, pts, camera_matrix, dist_coeffs)
            if ok2:
                rot_mat, _ = cv2.Rodrigues(rot_vec)
                _, _, _, _, _, _, euler = cv2.decomposeProjectionMatrix(
                    np.hstack((rot_mat, np.zeros((3, 1)))))
                pitch_val  = -euler.flatten()[0]
                distracted = pitch_val < -20.0

        if now - last_update >= interval and collected:
            avg = {k: float(np.mean([f[k] for f in collected])) for k in collected[0].keys()}
            top = sorted(avg.items(), key=lambda x: x[1], reverse=True)[:3]
            entry = {
                "timestamp":  int(time.time() * 1000),
                "session":    SESSION_ID,
                "user":       USER_ID,
                "distracted": distracted,
                "pitch":      round(pitch_val, 2),
                "emotion":    top[0][0] if top else "neutral",
                "top_emotions": [{"emotion": e, "score": round(s, 4)} for e, s in top],
            }
            with open(JSON_FILE, "a") as f:
                f.write(json.dumps(entry) + "\n")
            collected   = []
            last_update = now

        label = "DISTRACTED" if distracted else "Focused"
        color = (0, 0, 255) if distracted else (0, 255, 0)
        cv2.putText(frame, f"{USER_ID} | {SESSION_ID} | {label}",
                    (12, 36), cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 2)
        cv2.imshow("MoodMetrics", frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break

cap.release()
cv2.destroyAllWindows()
submit_to_github()
time.sleep(3)
