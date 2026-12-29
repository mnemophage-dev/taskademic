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

function initFocusTimer() {
  const root = document.getElementById("focus-timer");
  if (!root) return;

  // Classic Pomodoro defaults; users can change any of these.
  const config = {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    roundsBeforeLongBreak: 4,
  };

  let phase = "focus"; // "focus" | "short-break" | "long-break"
  let completedRounds = 0;
  let remainingSeconds = config.focusMinutes * 60;
  let currentMinutes = config.focusMinutes;
  let intervalId = null;

  // Uses the uploaded chime file served from public/bell.wav.
  const bellSound = new Audio("/bell.wav");
  bellSound.preload = "auto";

  function playBell() {
    bellSound.currentTime = 0;
    bellSound.play().catch(() => {
      // Ignore browser autoplay blocks if the tab wasn't interacted with.
    });
  }

  root.innerHTML = `
    <div>
      <p id="timer-phase">Focus (Round 1 of ${config.roundsBeforeLongBreak})</p>
      <h2 id="timer-display">${formatTime(remainingSeconds)}</h2>
      <p id="timer-status">Ready.</p>
      <button id="timer-start" type="button">Start</button>
      <button id="timer-reset" type="button">Reset</button>
    </div>
    <div>
      <label>Focus (min) <input id="cfg-focus" type="number" min="1" value="${config.focusMinutes}" /></label>
      <label>Short break (min) <input id="cfg-short" type="number" min="1" value="${config.shortBreakMinutes}" /></label>
      <label>Long break (min) <input id="cfg-long" type="number" min="1" value="${config.longBreakMinutes}" /></label>
      <label>Rounds before long break <input id="cfg-rounds" type="number" min="1" value="${config.roundsBeforeLongBreak}" /></label>
    </div>
  `;

  const phaseEl = document.getElementById("timer-phase");
  const displayEl = document.getElementById("timer-display");
  const statusEl = document.getElementById("timer-status");

  const inputs = {
    focusMinutes: document.getElementById("cfg-focus"),
    shortBreakMinutes: document.getElementById("cfg-short"),
    longBreakMinutes: document.getElementById("cfg-long"),
    roundsBeforeLongBreak: document.getElementById("cfg-rounds"),
  };

  function getPhaseSeconds() {
    if (phase === "short-break") return config.shortBreakMinutes * 60;
    if (phase === "long-break") return config.longBreakMinutes * 60;
    return config.focusMinutes * 60;
  }

  function getPhaseLabel() {
    if (phase === "short-break") return "Short break";
    if (phase === "long-break") return "Long break";
    const nextRound = (completedRounds % config.roundsBeforeLongBreak) + 1;
    return `Focus (Round ${nextRound} of ${config.roundsBeforeLongBreak})`;
  }

  function render() {
    phaseEl.textContent = getPhaseLabel();
    displayEl.textContent = formatTime(remainingSeconds);
  }

  function stopTimer() {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function handlePhaseComplete() {
    stopTimer();
    playBell();

    let nextStatus = "Running...";

    if (phase === "focus") {
      const doneOn = getLocalToday();
      completedRounds += 1;

      // Notify the rest of the app using the agreed session fields.
      window.dispatchEvent(
        new CustomEvent("focus:complete", {
          detail: {
            done: true,
            done_on: doneOn,
            minutes: currentMinutes,
          },
        })
      );

      if (completedRounds % config.roundsBeforeLongBreak === 0) {
        phase = "long-break";
        nextStatus = `Round ${completedRounds} complete (${doneOn}). Long break started!`;
      } else {
        phase = "short-break";
        nextStatus = `Focus complete (${doneOn}). Short break started!`;
      }
    } else {
      phase = "focus";
      nextStatus = "Break complete. Next focus session started!";
    }

    startCountdown(getPhaseSeconds(), nextStatus);
  }

  function startCountdown(seconds, statusText = "Running...") {
    stopTimer();
    remainingSeconds = seconds;
    currentMinutes = Math.round(seconds / 60);
    statusEl.textContent = statusText;
    render();

    intervalId = setInterval(() => {
      remainingSeconds -= 1;
      render();
      if (remainingSeconds <= 0) {
        handlePhaseComplete();
      }
    }, 1000);
  }

  document.getElementById("timer-start").addEventListener("click", () => {
    startCountdown(getPhaseSeconds());
  });

  document.getElementById("timer-reset").addEventListener("click", () => {
    stopTimer();
    remainingSeconds = getPhaseSeconds();
    statusEl.textContent = "Reset.";
    render();
  });

  Object.entries(inputs).forEach(([key, input]) => {
    input.addEventListener("change", () => {
      const value = Math.max(1, parseInt(input.value, 10) || 1);
      input.value = String(value);
      config[key] = value;

      if (intervalId === null) {
        remainingSeconds = getPhaseSeconds();
      }
      render();
    });
  });

  render();
}

document.addEventListener("DOMContentLoaded", initFocusTimer);
