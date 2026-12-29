/*
 * Module 4: see-through timer window.
 *
 * The alarm-clock button in the header opens #timer-window through the shared
 * window manager (js/windows.js). This file draws two views inside it:
 *
 *   1. "pick a timer" - 25/5 classic pomodoro, 50/10 deep work, 15/3 quick
 *      revision, custom timer (choose minutes first), and a stopwatch.
 *   2. A running timer - we create the container Person B's timer scripts
 *      expect (#focus-timer, #custom-timer or #stopwatch) and call B's
 *      initFocusTimer(options) / initCustomTimer(minutes) / initStopwatch().
 *
 * B's timer functions return a small controller with .stop(); we keep it so a
 * running timer is cleared whenever the window is closed or the user goes back
 * to the picker. Their markup is decorated with .timer-* classes for styling.
 */

(function () {
  "use strict";

  // Pomodoro-style presets. Focus + short break come from the mockup labels;
  // long break and rounds keep B's classic 4-round rhythm.
  const PRESETS = {
    classic: {
      title: "classic pomodoro",
      rootId: "focus-timer",
      options: {
        focusMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        roundsBeforeLongBreak: 4,
      },
    },
    deep: {
      title: "deep work",
      rootId: "focus-timer",
      options: {
        focusMinutes: 50,
        shortBreakMinutes: 10,
        longBreakMinutes: 20,
        roundsBeforeLongBreak: 4,
      },
    },
    quick: {
      title: "quick revision",
      rootId: "focus-timer",
      options: {
        focusMinutes: 15,
        shortBreakMinutes: 3,
        longBreakMinutes: 10,
        roundsBeforeLongBreak: 4,
      },
    },
    custom: {
      title: "custom timer",
      rootId: "custom-timer",
    },
    stopwatch: {
      title: "stopwatch",
      rootId: "stopwatch",
    },
  };

  // Cached window elements.
  const els = {};

  // Controller returned by B's active timer, or null when on the picker.
  let activeController = null;

  function stopActiveTimer() {
    if (activeController && typeof activeController.stop === "function") {
      activeController.stop();
    }
    activeController = null;
  }

  // Remember the controller B's timer returned so we can clear its interval.
  function adoptController(controller) {
    if (controller && typeof controller.stop === "function") {
      activeController = controller;
    }
  }

  /**
   * Add our styling hooks to the plain markup B's timer functions generate.
   * Moving the buttons into .timer-actions does not remove their click
   * listeners because the same button elements are moved, not recreated.
   */
  function decorateTimerRoot(root) {
    if (!root) return;

    root.classList.add("timer-panel");
    const main = root.children[0];
    if (main) main.classList.add("timer-main");

    // Focus timer's second block contains the focus/break/round inputs.
    if (root.id === "focus-timer" && root.children[1]) {
      root.children[1].classList.add("timer-settings");
    }

    const buttons = Array.from(root.querySelectorAll("button"));
    if (!main || !buttons.length) return;

    const actions = document.createElement("div");
    actions.className = "timer-actions";

    buttons.forEach((button) => {
      button.classList.add("timer-btn");
      const isPrimary =
        button.id.endsWith("-start") || button.id === "sw-stop";
      button.classList.add(isPrimary ? "timer-btn-primary" : "timer-btn-ghost");
      actions.append(button);
    });

    main.append(actions);
  }

  /* ------------------------------------------------------------------------
   * Picker view
   * ---------------------------------------------------------------------- */

  function renderPicker({ openCustom = false } = {}) {
    stopActiveTimer();
    els.title.textContent = "pick a timer";

    els.body.innerHTML = `
      <div class="timer-picker">
        <button class="timer-choice" type="button" data-timer="classic">
          <span class="timer-badge">25/5</span>
          <span class="timer-choice-label">classic pomodoro</span>
        </button>
        <button class="timer-choice" type="button" data-timer="deep">
          <span class="timer-badge">50/10</span>
          <span class="timer-choice-label">deep work</span>
        </button>
        <button class="timer-choice" type="button" data-timer="quick">
          <span class="timer-badge">15/3</span>
          <span class="timer-choice-label">quick revision</span>
        </button>
        <button class="timer-choice" type="button" data-timer="custom"
                aria-controls="timer-custom-form" aria-expanded="false">
          <span class="timer-badge">set</span>
          <span class="timer-choice-label">custom timer</span>
        </button>
        <form class="timer-custom-form" id="timer-custom-form" hidden>
          <label for="timer-custom-minutes">minutes</label>
          <input id="timer-custom-minutes" type="number" min="1" max="600"
                 step="1" value="15" inputmode="numeric">
          <button class="timer-custom-start" type="submit">start</button>
        </form>
        <button class="timer-choice" type="button" data-timer="stopwatch">
          <span class="timer-badge">up</span>
          <span class="timer-choice-label">stopwatch</span>
        </button>
      </div>
    `;

    const picker = els.body.querySelector(".timer-picker");
    const customForm = els.body.querySelector("#timer-custom-form");
    const customInput = els.body.querySelector("#timer-custom-minutes");
    const customChoice = picker.querySelector('[data-timer="custom"]');

    picker.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-timer]");
      if (!choice) return;

      const key = choice.dataset.timer;
      if (key === "custom") {
        // Reveal the minutes form instead of starting with a guessed value.
        const willShow = customForm.hidden;
        customForm.hidden = !willShow;
        customChoice.setAttribute("aria-expanded", String(willShow));
        if (willShow) {
          customInput.focus();
          customInput.select();
        }
        return;
      }
      startTimer(key);
    });

    customForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const minutes = Math.min(
        600,
        Math.max(1, parseInt(customInput.value, 10) || 15)
      );
      customInput.value = String(minutes);
      startTimer("custom", minutes);
    });

    if (openCustom) {
      customForm.hidden = false;
      customChoice.setAttribute("aria-expanded", "true");
      customInput.focus();
      customInput.select();
    }
  }

  /* ------------------------------------------------------------------------
   * Running view
   * ---------------------------------------------------------------------- */

  /**
   * Swap the window body to the running timer for `key` and start B's code.
   * @param {"classic"|"deep"|"quick"|"custom"|"stopwatch"} key
   * @param {number} [customMinutes] - used only for key === "custom"
   */
  function startTimer(key, customMinutes = 15) {
    const preset = PRESETS[key];
    if (!preset) return;

    stopActiveTimer();
    els.title.textContent = preset.title;

    els.body.innerHTML = `
      <div class="timer-running">
        <button class="timer-back" type="button">&larr; all timers</button>
        <div class="timer-stage" id="${preset.rootId}"></div>
      </div>
    `;

    els.body.querySelector(".timer-back").addEventListener("click", () => {
      renderPicker();
    });

    let controller = null;

    try {
      if (key === "custom") {
        controller =
          typeof initCustomTimer === "function"
            ? initCustomTimer(customMinutes)
            : null;
      } else if (key === "stopwatch") {
        controller =
          typeof initStopwatch === "function" ? initStopwatch() : null;
      } else {
        controller =
          typeof initFocusTimer === "function"
            ? initFocusTimer(preset.options)
            : null;
      }
    } catch (error) {
      // Keep the window usable even if one of B's timer scripts failed to load.
      els.body.innerHTML = `
        <div class="timer-running">
          <button class="timer-back" type="button">&larr; all timers</button>
          <p class="open-file-note">this timer is still brewing . . . check back soon</p>
        </div>
      `;
      const back = els.body.querySelector(".timer-back");
      if (back) back.addEventListener("click", () => renderPicker());
      return;
    }

    const root = document.getElementById(preset.rootId);
    if (root) decorateTimerRoot(root);
    adoptController(controller);

    if (!controller) {
      // B's function returned early (usually means the script did not load).
      if (root) {
        root.replaceChildren();
        const note = document.createElement("p");
        note.className = "open-file-note";
        note.textContent = "this timer is still brewing . . . check back soon";
        root.append(note);
      }
    }
  }

  /* ------------------------------------------------------------------------
   * Startup
   * ---------------------------------------------------------------------- */

  function initTimerWindow() {
    els.window = document.getElementById("timer-window");
    els.body = document.getElementById("timer-window-body");
    els.title = document.getElementById("timer-window-title");
    if (!els.window || !els.body || !els.title) return;

    const windows = window.taskademic && window.taskademic.windows;
    if (!windows) return;

    windows.register({
      id: "timer-window",
      triggerId: "btn-timer",
      // Always open on the picker so a closed timer never keeps running unseen.
      onOpen: () => renderPicker(),
      onClose: () => stopActiveTimer(),
    });
  }

  document.addEventListener("DOMContentLoaded", initTimerWindow);
})();
