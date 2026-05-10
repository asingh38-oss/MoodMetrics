import tkinter as tk
from tkinter import font as tkfont
import subprocess
import threading
import sys
import os
import time

# colors
BG      = "#18181b"   # zinc-900
CARD    = "#27272a"   # zinc-800
BORDER  = "#3f3f46"   # zinc-700
TEXT    = "#fafafa"   # zinc-50
MUTED   = "#a1a1aa"   # zinc-400
ACCENT  = "#f43f5e"   # rose-500
GREEN   = "#22c55e"
INPUT   = "#3f3f46"

class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("MoodMetrics")
        self.geometry("420x480")
        self.resizable(False, False)
        self.configure(bg=BG)

        self.logger_proc = None
        self.sample_count = 0
        self.counting = False

        self._build_ui()

    def _build_ui(self):
        # header
        header = tk.Frame(self, bg=BG, pady=24)
        header.pack(fill="x")

        tk.Label(header, text="MoodMetrics", font=("Segoe UI", 22, "bold"),
                 fg=TEXT, bg=BG).pack()
        tk.Label(header, text="Audience Tracker", font=("Segoe UI", 11),
                 fg=MUTED, bg=BG).pack()

        # card
        card = tk.Frame(self, bg=CARD, bd=0, padx=28, pady=28)
        card.pack(fill="both", padx=24, expand=True)

        # name field
        tk.Label(card, text="Your Name", font=("Segoe UI", 10, "bold"),
                 fg=MUTED, bg=CARD, anchor="w").pack(fill="x", pady=(0, 4))
        self.name_var = tk.StringVar()
        self.name_entry = tk.Entry(card, textvariable=self.name_var,
                                   font=("Segoe UI", 13), bg=INPUT, fg=TEXT,
                                   insertbackground=TEXT, relief="flat",
                                   bd=0, highlightthickness=1,
                                   highlightbackground=BORDER,
                                   highlightcolor=ACCENT)
        self.name_entry.pack(fill="x", ipady=8, pady=(0, 18))

        # session code field
        tk.Label(card, text="Session Code", font=("Segoe UI", 10, "bold"),
                 fg=MUTED, bg=CARD, anchor="w").pack(fill="x", pady=(0, 4))
        tk.Label(card, text="shown on screen by the presenter",
                 font=("Segoe UI", 9), fg=MUTED, bg=CARD, anchor="w").pack(fill="x", pady=(0, 4))
        self.session_var = tk.StringVar()
        self.session_entry = tk.Entry(card, textvariable=self.session_var,
                                      font=("Segoe UI", 13), bg=INPUT, fg=TEXT,
                                      insertbackground=TEXT, relief="flat",
                                      bd=0, highlightthickness=1,
                                      highlightbackground=BORDER,
                                      highlightcolor=ACCENT)
        self.session_entry.pack(fill="x", ipady=8, pady=(0, 24))

        # status label
        self.status_var = tk.StringVar(value="Ready")
        self.status_label = tk.Label(card, textvariable=self.status_var,
                                     font=("Segoe UI", 10), fg=MUTED, bg=CARD)
        self.status_label.pack(pady=(0, 12))

        # sample counter (hidden until recording)
        self.counter_var = tk.StringVar(value="")
        self.counter_label = tk.Label(card, textvariable=self.counter_var,
                                      font=("Segoe UI", 11, "bold"), fg=GREEN, bg=CARD)
        self.counter_label.pack(pady=(0, 16))

        # main button
        self.btn = tk.Button(card, text="Start Recording",
                             font=("Segoe UI", 13, "bold"),
                             bg=ACCENT, fg=TEXT, activebackground="#e11d48",
                             activeforeground=TEXT, relief="flat", cursor="hand2",
                             command=self._toggle, padx=20, pady=10)
        self.btn.pack(fill="x")

    def _toggle(self):
        if self.logger_proc is None:
            self._start()
        else:
            self._stop()

    def _start(self):
        name    = self.name_var.get().strip().replace(" ", "_")
        session = self.session_var.get().strip().replace(" ", "-")

        if not name:
            self._set_status("Enter your name first.", ACCENT)
            return
        if not session:
            self._set_status("Enter the session code.", ACCENT)
            return

        # lock the fields while recording
        self.name_entry.config(state="disabled")
        self.session_entry.config(state="disabled")

        self._set_status(f"Recording  {session}", GREEN)
        self.btn.config(text="Stop & Submit", bg="#3f3f46")

        # launch the logger as a subprocess
        self.logger_proc = subprocess.Popen(
            [sys.executable, "emotion_logger_fixed.py",
             "--name", name, "--session", session],
            cwd=os.path.dirname(os.path.abspath(__file__))
        )

        # start sample counter thread
        self.counting = True
        self.sample_count = 0
        threading.Thread(target=self._count_samples,
                         args=(session, name), daemon=True).start()

    def _count_samples(self, session, name):
        # reads the JSONL line count to show live sample progress
        jsonl = os.path.join("sessions", session, f"emotion_{name}.jsonl")
        while self.counting:
            try:
                if os.path.exists(jsonl):
                    with open(jsonl) as f:
                        count = sum(1 for _ in f)
                    self.counter_var.set(f"{count} samples captured")
            except Exception:
                pass
            time.sleep(2)

    def _stop(self):
        self.counting = False

        if self.logger_proc:
            self.logger_proc.terminate()
            self.logger_proc = None

        self._set_status("Submitting data...", MUTED)
        self.btn.config(state="disabled")

        # push to github in background so the UI doesn't freeze
        threading.Thread(target=self._push, daemon=True).start()

    def _push(self):
        try:
            import subprocess as sp
            sp.run(["git", "add", "sessions/"], check=True)
            sp.run(["git", "commit", "-m", "audience data update"], check=True)
            sp.run(["git", "pull", "--rebase", "origin", "main"], check=True)
            sp.run(["git", "push", "origin", "main"], check=True)
            self._set_status("Submitted! You can close this window.", GREEN)
            self.counter_var.set("")
        except Exception as e:
            self._set_status(f"Push failed: {e}", ACCENT)
            self.btn.config(state="normal", text="Retry Submit", bg=ACCENT)

    def _set_status(self, text, color=None):
        self.status_var.set(text)
        if color:
            self.status_label.config(fg=color)

if __name__ == "__main__":
    app = App()
    app.mainloop()
