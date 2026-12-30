/* Separate stopwatch: counts up from 00:00.
 * Clicking Stop & Save ends the session, rings the bell, and counts toward the streak.
 * Returns a controller so the Module 4 window can stop the clock when it closes.
 */

function initStopwatch() {
  const root = document.getElementById("stopwatch");
  if (!root) return null;

  let elapsedSeconds = 0;
  let intervalId = null;

  root.innerHTML = `
    <div>
      <h2 id="sw-display">${formatTime(elapsedSeconds)}</h2>
      <p id="sw-streak" data-streak>Streak: ...</p>
      <p id="sw-status">Ready.</p>
      <button id="sw-start" type="button">Start</button>
      <button id="sw-stop" type="button">Stop &amp; Save</button>
      <button id="sw-reset" type="button">Reset</button>
    </div>
  `;

  const displayEl = document.getElementById("sw-display");
  const statusEl = document.getElementById("sw-status");

  function render() {
    displayEl.textContent = formatTime(elapsedSeconds);
  }

  function stopClock() {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  document.getElementById("sw-start").addEventListener("click", () => {
    if (intervalId !== null) return;
    statusEl.textContent = "Running...";
    if (typeof setTimerRunning === "function") {
      setTimerRunning("stopwatch", true);
    }
    intervalId = setInterval(() => {
      elapsedSeconds += 1;
      render();
    }, 1000);
  });

  document.getElementById("sw-stop").addEventListener("click", () => {
    stopClock();
    if (typeof setTimerRunning === "function") {
      setTimerRunning("stopwatch", false);
    }
    if (elapsedSeconds === 0) {
      statusEl.textContent = "Start the stopwatch first.";
      return;
    }

    const minutes = Math.max(1, Math.round(elapsedSeconds / 60));
    elapsedSeconds = 0;
    playBell();
    const { session, sessions } = saveFinishedSession("Stopwatch", minutes);
    refreshStreak(sessions);
    statusEl.textContent = `Stopwatch complete (${session.done_on})! Saved to streak.`;
    render();
  });

  document.getElementById("sw-reset").addEventListener("click", () => {
    stopClock();
    if (typeof setTimerRunning === "function") {
      setTimerRunning("stopwatch", false);
    }
    elapsedSeconds = 0;
    statusEl.textContent = "Reset.";
    render();
  });

  render();
  refreshStreak();

  return { stop: stopClock };
}

document.addEventListener("DOMContentLoaded", initStopwatch);
