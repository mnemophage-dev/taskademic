const STORAGE_KEY = "pomodoro_sessions";

// Local browser date as "YYYY-MM-DD" (never uses toISOString() or server clock).
function getLocalToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTime(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function loadSessions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveFinishedSession(lesson, minutes) {
  const doneOn = getLocalToday();
  const session = {
    id: Date.now(),
    lesson_id: null,
    lesson,
    date: doneOn,
    minutes,
    done: true,
    done_on: doneOn,
  };
  const sessions = loadSessions();
  sessions.push(session);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));

  // Notify the rest of the app using the agreed session fields.
  window.dispatchEvent(new CustomEvent("focus:complete", { detail: session }));
  return { session, sessions };
}

// Shared chime sound served from public/bell.wav.
const bellSound = typeof Audio !== "undefined" ? new Audio("/bell.wav") : null;
if (bellSound) bellSound.preload = "auto";

function playBell() {
  if (!bellSound) return;
  bellSound.currentTime = 0;
  bellSound.play().catch(() => {
    // Ignore browser autoplay blocks if the tab wasn't interacted with.
  });
}

// Sends saved sessions + browser's local date to app.py -> streak.get_streak(),
// then updates every streak label on the page.
async function refreshStreak(sessions = loadSessions()) {
  const els = document.querySelectorAll("[data-streak]");
  if (!els.length) return;

  try {
    const response = await fetch("/api/streak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessions,
        today: getLocalToday(),
      }),
    });
    if (!response.ok) throw new Error("Streak request failed");
    const data = await response.json();
    const count = data.streak;
    const text = `Streak: ${count} ${count === 1 ? "day" : "days"}`;
    els.forEach((el) => {
      el.textContent = text;
    });
  } catch {
    els.forEach((el) => {
      el.textContent = "Streak: unavailable";
    });
  }
}
