/*
 * Test mode: start a timed test from the popup; questions display right inside
 * the main desk while focus mode automatically runs and awards streak credit.
 */

(function () {
  "use strict";

  const state = {
    active: false,
    minutes: 15,
    remainingSeconds: 15 * 60,
    timerId: null,
  };

  function stopClock() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function notifyBlocker(running, durationMs) {
    if (typeof setTimerRunning === "function") {
      setTimerRunning("test", running, durationMs);
    }
  }

  function finishTest() {
    stopClock();
    state.active = false;
    notifyBlocker(false);
    if (typeof playBell === "function") playBell();
    const { session, sessions } = saveFinishedSession("Test mode", state.minutes);
    if (typeof refreshStreak === "function") refreshStreak(sessions);

    const desk = document.getElementById("desk");
    if (!desk) return;
    desk.classList.add("has-file");
    desk.innerHTML = `
      <div class="focus-result">
        <div class="focus-result-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 12l4 4 10-10"/></svg>
        </div>
        <h3 class="focus-result-title">test complete</h3>
        <p class="focus-result-msg">You finished ${state.minutes} min of focused test practice (${session.done_on}). Added to your streak!</p>
        <div class="focus-result-actions">
          <button class="focus-result-btn is-primary" type="button" id="test-close-desk">done</button>
        </div>
      </div>
    `;
    const doneBtn = document.getElementById("test-close-desk");
    if (doneBtn) {
      doneBtn.addEventListener("click", () => {
        if (window.taskademic && window.taskademic.panels) {
          window.taskademic.panels.closeFile();
        }
      });
    }
  }

  function startTest(minutes) {
    state.minutes = Math.max(1, Math.min(180, parseInt(minutes, 10) || 15));
    state.remainingSeconds = state.minutes * 60;
    state.active = true;

    const windows = window.taskademic && window.taskademic.windows;
    if (windows) windows.close("test-window");

    const desk = document.getElementById("desk");
    if (!desk) return;
    desk.classList.add("has-file");
    desk.innerHTML = `
      <article class="open-file" aria-label="Test mode">
        <header class="open-file-head">
          <div>
            <p class="open-file-source">test mode &middot; focus active</p>
            <h2 class="open-file-title">practice session</h2>
          </div>
          <span class="focus-elapsed" id="test-desk-timer" style="font-size: clamp(18px, 2vw, 24px);">${formatTime(state.remainingSeconds)}</span>
        </header>
        <div class="open-file-body">
          <p class="open-file-text">Focus mode is running automatically for this test. Open your generated lessons or use the prompt below to quiz yourself, then click Finish to earn your streak.</p>
          <div style="margin-top: 20px; display: flex; gap: 10px; flex-wrap: wrap;">
            <button class="focus-start" type="button" id="test-finish-btn">finish test &amp; save streak</button>
            <button class="focus-leave" type="button" id="test-cancel-btn">cancel</button>
          </div>
        </div>
      </article>
    `;

    stopClock();
    notifyBlocker(true, state.remainingSeconds * 1000);
    state.timerId = setInterval(() => {
      state.remainingSeconds -= 1;
      const timerEl = document.getElementById("test-desk-timer");
      if (timerEl) timerEl.textContent = formatTime(Math.max(0, state.remainingSeconds));
      if (state.remainingSeconds <= 0) {
        finishTest();
      }
    }, 1000);

    const finishBtn = document.getElementById("test-finish-btn");
    const cancelBtn = document.getElementById("test-cancel-btn");
    if (finishBtn) finishBtn.addEventListener("click", finishTest);
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        stopClock();
        state.active = false;
        notifyBlocker(false);
        if (window.taskademic && window.taskademic.panels) {
          window.taskademic.panels.closeFile();
        }
      });
    }
  }

  function initTestMode() {
    const startBtn = document.getElementById("test-start-btn");
    const minsInput = document.getElementById("test-minutes");
    if (!startBtn) return;
    startBtn.addEventListener("click", () => {
      startTest(minsInput ? minsInput.value : 15);
    });
  }

  document.addEventListener("DOMContentLoaded", initTestMode);
})();
