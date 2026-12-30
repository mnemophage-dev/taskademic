/* Separate single-session timer: no breaks or auto-loop.
 * Saves done: true + done_on when it finishes so it counts toward the streak.
 * `defaultMinutes` (optional) lets the Module 4 window start at a custom value;
 * returns a controller so the host can stop the interval when it closes.
 */

function initCustomTimer(defaultMinutes = 15) {
  const root = document.getElementById("custom-timer");
  if (!root) return null;

  let minutes = Math.max(1, parseInt(defaultMinutes, 10) || 15);
  let remainingSeconds = minutes * 60;
  let intervalId = null;

  root.innerHTML = `
    <div>
      <h2 id="custom-display">${formatTime(remainingSeconds)}</h2>
      <p id="custom-streak" data-streak>Streak: ...</p>
      <p id="custom-status">Ready.</p>
      <label>Minutes <input id="custom-minutes" type="number" min="1" value="${minutes}" /></label>
      <button id="custom-start" type="button">Start</button>
      <button id="custom-reset" type="button">Reset</button>
    </div>
  `;

  const displayEl = document.getElementById("custom-display");
  const statusEl = document.getElementById("custom-status");
  const minutesInput = document.getElementById("custom-minutes");

  function render() {
    displayEl.textContent = formatTime(remainingSeconds);
  }

  function stopTimer() {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  document.getElementById("custom-start").addEventListener("click", () => {
    stopTimer();
    remainingSeconds = minutes * 60;
    const runMinutes = minutes;
    statusEl.textContent = "Running...";
    if (typeof setTimerRunning === "function") {
      setTimerRunning("timer", true, remainingSeconds * 1000);
    }
    render();

    intervalId = setInterval(() => {
      remainingSeconds -= 1;
      render();
      if (remainingSeconds <= 0) {
        stopTimer();
        playBell();
        if (typeof setTimerRunning === "function") {
          setTimerRunning("timer", false);
        }
        const { session, sessions } = saveFinishedSession("Custom timer", runMinutes);
        refreshStreak(sessions);
        remainingSeconds = minutes * 60;
        statusEl.textContent = `Timer complete (${session.done_on})! Saved to streak.`;
        render();
      }
    }, 1000);
  });

  document.getElementById("custom-reset").addEventListener("click", () => {
    stopTimer();
    if (typeof setTimerRunning === "function") {
      setTimerRunning("timer", false);
    }
    remainingSeconds = minutes * 60;
    statusEl.textContent = "Reset.";
    render();
  });

  minutesInput.addEventListener("change", () => {
    minutes = Math.max(1, parseInt(minutesInput.value, 10) || 1);
    minutesInput.value = String(minutes);
    if (intervalId === null) {
      remainingSeconds = minutes * 60;
    }
    render();
  });

  render();
  refreshStreak();

  return { stop: stopTimer };
}

document.addEventListener("DOMContentLoaded", initCustomTimer);
