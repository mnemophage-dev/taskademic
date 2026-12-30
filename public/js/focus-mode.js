/*
 * Focus mode: starts a countdown for a set number of minutes and records a
 * finished session toward the user's streak when complete.
 */

(function () {
  "use strict";

  const DEFAULT_MINUTES = 25;

  const state = {
    active: false,
    minutes: DEFAULT_MINUTES,
    remainingSeconds: DEFAULT_MINUTES * 60,
    timerId: null,
  };

  const els = {};

  function stopClock() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function notifyBlocker(running, durationMs) {
    if (typeof setTimerRunning === "function") {
      setTimerRunning("focus", running, durationMs);
    }
  }

  function getSites() {
    return typeof getBlockedSites === "function" ? getBlockedSites() : [];
  }

  // blocker.js sets extConnected to true once the Chrome extension replies.
  function isExtensionMissing() {
    return typeof extConnected === "undefined" || !extConnected;
  }

  function updateExtensionWarning() {
    const warning = document.getElementById("focus-ext-warning");
    if (warning) warning.hidden = !isExtensionMissing();
  }

  function renderBlockListMarkup() {
    const sites = getSites();
    if (!sites.length) {
      return `<p class="focus-block-empty">no sites added yet.</p>`;
    }
    return `
      <ul class="focus-block-list">
        ${sites
          .map(
            (site) => `
              <li class="focus-block-item">
                <span>${site}</span>
                <button class="focus-block-remove" type="button" data-focus-remove-site="${site}" aria-label="Remove ${site}">&times;</button>
              </li>
            `
          )
          .join("")}
      </ul>
    `;
  }

  function renderSetup() {
    state.active = false;
    stopClock();
    els.window.classList.remove("is-focusing");
    els.title.textContent = "focus mode";

    els.body.innerHTML = `
      <div class="focus-setup">
        <p class="focus-warning">Set how long you want to focus. Finish the timer to add to your streak.</p>
        <label class="focus-duration">
          <span>minutes</span>
          <input id="focus-minutes" type="number" min="1" max="240" value="${state.minutes}">
        </label>
        <div class="focus-blocker">
          <label class="focus-block-label" for="focus-block-input">websites to block during focus</label>
          <div class="focus-block-row">
            <input id="focus-block-input" type="text" placeholder="e.g. instagram.com, youtube.com" autocomplete="off">
            <button class="focus-block-add" type="button" data-focus-action="add-site">add</button>
          </div>
          <p class="focus-block-error" id="focus-block-error" role="alert"></p>
          <div id="focus-block-list-wrap">${renderBlockListMarkup()}</div>
        </div>
        <div id="focus-ext-warning" role="alert" ${isExtensionMissing() ? "" : "hidden"}>
          <p class="focus-block-error">Install the extension first. Without it, no websites are blocked.</p>
          <p class="focus-block-empty">In Chrome, open chrome://extensions, turn on Developer mode, click Load unpacked, choose the project's extension folder, then refresh this page.</p>
        </div>
        <button class="focus-start" type="button" data-focus-action="start">start focus</button>
      </div>
    `;

    const blockInput = document.getElementById("focus-block-input");
    if (blockInput) {
      blockInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addBlockedSiteFromFocus();
        }
      });
    }
  }

  function addBlockedSiteFromFocus() {
    const input = document.getElementById("focus-block-input");
    const errorEl = document.getElementById("focus-block-error");
    const wrap = document.getElementById("focus-block-list-wrap");
    if (!input || !errorEl || !wrap) return;

    const raw = input.value.trim();
    if (!raw) {
      errorEl.textContent = "Enter a website domain.";
      return;
    }

    const result =
      typeof normalizeDomain === "function"
        ? normalizeDomain(raw)
        : { domain: raw.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").split("/")[0] };

    if (result.error) {
      errorEl.textContent = result.error;
      return;
    }

    const sites = getSites();
    if (sites.includes(result.domain)) {
      errorEl.textContent = `${result.domain} is already blocked.`;
      return;
    }

    sites.push(result.domain);
    if (typeof saveBlockedSites === "function") saveBlockedSites(sites);
    if (typeof syncBlocker === "function") syncBlocker();

    errorEl.textContent = "";
    input.value = "";
    wrap.innerHTML = renderBlockListMarkup();
  }

  function removeBlockedSiteFromFocus(domain) {
    const sites = getSites().filter((s) => s !== domain);
    if (typeof saveBlockedSites === "function") saveBlockedSites(sites);
    if (typeof syncBlocker === "function") syncBlocker();
    const wrap = document.getElementById("focus-block-list-wrap");
    if (wrap) wrap.innerHTML = renderBlockListMarkup();
  }

  function renderActive() {
    els.window.classList.add("is-focusing");
    els.title.textContent = "focus mode";

    els.body.innerHTML = `
      <div class="focus-active">
        <div class="focus-orbit" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
        </div>
        <h3 class="focus-active-title">stay focused</h3>
        <p class="focus-elapsed" id="focus-elapsed">${formatTime(state.remainingSeconds)}</p>
        <p class="focus-active-hint">${state.minutes} min session. Finish to earn your streak.</p>
      </div>
    `;
  }

  function renderComplete(session) {
    state.active = false;
    stopClock();
    notifyBlocker(false);
    els.window.classList.remove("is-focusing");
    els.title.textContent = "focus mode";

    els.body.innerHTML = `
      <div class="focus-result">
        <div class="focus-result-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 12l4 4 10-10"/></svg>
        </div>
        <h3 class="focus-result-title">session complete</h3>
        <p class="focus-result-msg">You finished ${state.minutes} min of focus (${session.done_on}). Added to your streak!</p>
        <div class="focus-result-actions">
          <button class="focus-result-btn is-primary" type="button" data-focus-action="setup">start another</button>
          <button class="focus-result-btn" type="button" data-focus-action="close">close</button>
        </div>
      </div>
    `;
  }

  function startFocus() {
    const input = document.getElementById("focus-minutes");
    const parsed = input ? parseInt(input.value, 10) : state.minutes;
    state.minutes = Math.max(1, Math.min(240, parsed || DEFAULT_MINUTES));
    state.remainingSeconds = state.minutes * 60;
    state.active = true;

    stopClock();
    notifyBlocker(true, state.remainingSeconds * 1000);
    renderActive();

    state.timerId = setInterval(() => {
      state.remainingSeconds -= 1;
      const elapsedEl = document.getElementById("focus-elapsed");
      if (elapsedEl) elapsedEl.textContent = formatTime(Math.max(0, state.remainingSeconds));

      if (state.remainingSeconds <= 0) {
        stopClock();
        if (typeof playBell === "function") playBell();
        const { session, sessions } = saveFinishedSession("Focus mode", state.minutes);
        if (typeof refreshStreak === "function") refreshStreak(sessions);
        renderComplete(session);
      }
    }, 1000);
  }

  function cancelFocus() {
    state.active = false;
    stopClock();
    notifyBlocker(false);
    renderSetup();
  }

  function onFocusBodyClick(event) {
    const removeBtn = event.target.closest("[data-focus-remove-site]");
    if (removeBtn) {
      removeBlockedSiteFromFocus(removeBtn.dataset.focusRemoveSite);
      return;
    }

    const button = event.target.closest("[data-focus-action]");
    if (!button) return;

    const action = button.dataset.focusAction;
    const windows = window.taskademic && window.taskademic.windows;

    if (action === "add-site") {
      addBlockedSiteFromFocus();
    } else if (action === "start") {
      startFocus();
    } else if (action === "cancel" || action === "setup") {
      cancelFocus();
    } else if (action === "close" && windows) {
      windows.close("focus-window");
    }
  }

  function initFocusMode() {
    els.window = document.getElementById("focus-window");
    els.body = document.getElementById("focus-window-body");
    els.title = document.getElementById("focus-window-title");
    els.close = document.getElementById("focus-close");
    if (!els.window || !els.body || !els.title || !els.close) return;

    const windows = window.taskademic && window.taskademic.windows;
    if (!windows) return;

    els.close.addEventListener("click", () => {
      windows.close("focus-window");
    });
    els.body.addEventListener("click", onFocusBodyClick);

    // Hide the install warning if the extension replies while the window is open.
    window.addEventListener("message", (event) => {
      if (event.source !== window) return;
      const data = event.data;
      if (data && data.source === "taskademic-ext" && data.type === "SYNC_ACK") {
        updateExtensionWarning();
      }
    });

    windows.register({
      id: "focus-window",
      triggerId: "btn-focus",
      onOpen: () => {
        if (!state.active) renderSetup();
      },
      onClose: () => {
        if (!state.active) {
          stopClock();
          els.window.classList.remove("is-focusing");
        }
      },
    });

    window.taskademic = window.taskademic || {};
    window.taskademic.focus = {
      open: () => windows.open("focus-window"),
      isActive: () => state.active,
    };
  }

  document.addEventListener("DOMContentLoaded", initFocusMode);
})();
