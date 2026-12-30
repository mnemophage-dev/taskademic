/*
 * Schedule & Calendar tool window (#schedule-window).
 * - Plan assignments with reminders (stored in localStorage)
 * - Plan one-time or repeating study sessions (daily, weekdays, weekly)
 * - Show a fire watermark over calendar dates that have a recorded streak
 */

(function () {
  "use strict";

  const SCHEDULE_KEY = "taskademic.schedule.v1";
  const FIRED_KEY = "taskademic.reminders.fired.v1";
  const WEEKDAYS = ["su", "mo", "tu", "we", "th", "fr", "sa"];
  const REPEAT_LABELS = {
    once: "one-time",
    daily: "repeats daily",
    weekdays: "repeats weekdays",
    weekly: "repeats weekly",
  };

  const FIRE_SVG = `
    <svg class="schedule-fire-watermark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12.5 2.5c.6 2.8-.9 4.5-2.1 5.9C9 10 8 11.4 8 13.5a4 4 0 0 0 8 0c0-1.4-.5-2.7-1.4-3.7 2.2 1.2 3.9 3.6 3.9 6.2A6.5 6.5 0 1 1 5.5 16c0-3.2 2-5.6 3.9-7.6 1.5-1.6 2.9-3.1 3.1-5.9z"/>
    </svg>
  `;

  const LEGEND_FIRE_SVG = `
    <svg class="schedule-legend-fire" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12.5 2.5c.6 2.8-.9 4.5-2.1 5.9C9 10 8 11.4 8 13.5a4 4 0 0 0 8 0c0-1.4-.5-2.7-1.4-3.7 2.2 1.2 3.9 3.6 3.9 6.2A6.5 6.5 0 1 1 5.5 16c0-3.2 2-5.6 3.9-7.6 1.5-1.6 2.9-3.1 3.1-5.9z"/>
    </svg>
  `;

  function getToday() {
    if (typeof getLocalToday === "function") return getLocalToday();
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function formatISO(date) {
    if (typeof toLocalISO === "function") return toLocalISO(date);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function parseISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function loadSchedule() {
    try {
      const raw = JSON.parse(localStorage.getItem(SCHEDULE_KEY) || "{}");
      return {
        assignments: Array.isArray(raw.assignments) ? raw.assignments : [],
        sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
      };
    } catch {
      return { assignments: [], sessions: [] };
    }
  }

  function saveSchedule(data) {
    localStorage.setItem(SCHEDULE_KEY, JSON.stringify(data));
  }

  function getStreakDays() {
    const sessions = typeof loadSessions === "function" ? loadSessions() : [];
    if (typeof getFinishedDays === "function") {
      return getFinishedDays(sessions);
    }
    const set = new Set();
    sessions.forEach((s) => {
      if (s && s.done && s.done_on) set.add(s.done_on);
    });
    return set;
  }

  function sessionOccursOn(session, iso) {
    if (!session || !session.date) return false;
    if (iso < session.date) return false;
    if (session.repeat === "once") return iso === session.date;
    if (session.repeat === "daily") return true;

    const target = parseISO(iso);
    const dow = target.getDay();
    if (session.repeat === "weekdays") return dow >= 1 && dow <= 5;
    if (session.repeat === "weekly") {
      return dow === parseISO(session.date).getDay();
    }
    return iso === session.date;
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  function formatReadableDate(iso) {
    return parseISO(iso).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  function formatTime(timeStr) {
    if (!timeStr) return "";
    const [h, m] = timeStr.split(":").map(Number);
    const d = new Date(2000, 0, 1, h, m);
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  const todayInitial = getToday();
  const initialDate = parseISO(todayInitial);
  const state = {
    year: initialDate.getFullYear(),
    month: initialDate.getMonth(),
    selectedDate: todayInitial,
    formTab: "assignment", // "assignment" | "session"
  };

  function getItemsForDate(data, iso) {
    const assignments = data.assignments.filter((a) => a.dueDate === iso);
    const sessions = data.sessions.filter((s) => sessionOccursOn(s, iso));
    return { assignments, sessions };
  }

  function renderSchedule() {
    const body = document.getElementById("schedule-window-body");
    if (!body) return;

    const todayISO = getToday();
    const data = loadSchedule();
    const streakDays = getStreakDays();

    const firstOfMonth = new Date(state.year, state.month, 1);
    const monthLabel = firstOfMonth.toLocaleString(undefined, {
      month: "long",
      year: "numeric",
    });
    const startDay = firstOfMonth.getDay();
    const daysInMonth = new Date(state.year, state.month + 1, 0).getDate();
    const prevMonthDays = new Date(state.year, state.month, 0).getDate();

    const cells = [];

    // Trailing days from previous month
    for (let i = startDay - 1; i >= 0; i -= 1) {
      const date = new Date(state.year, state.month - 1, prevMonthDays - i);
      cells.push(buildDayCell(date, true, todayISO, data, streakDays));
    }
    // Current month days
    for (let d = 1; d <= daysInMonth; d += 1) {
      const date = new Date(state.year, state.month, d);
      cells.push(buildDayCell(date, false, todayISO, data, streakDays));
    }
    // Leading days from next month
    const trailing = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trailing; d += 1) {
      const date = new Date(state.year, state.month + 1, d);
      cells.push(buildDayCell(date, true, todayISO, data, streakDays));
    }

    const selectedStreak = streakDays.has(state.selectedDate);
    const { assignments, sessions } = getItemsForDate(data, state.selectedDate);

    const currentHHMM = getCurrentHHMM();
    const agendaItems = [];
    assignments.forEach((a) => {
      const reminder = a.reminderTime ? `reminder ${formatTime(a.reminderTime)}` : "no reminder time";
      const isDueNow = !a.done && a.dueDate === todayISO && (!a.reminderTime || a.reminderTime <= currentHHMM);
      agendaItems.push(`
        <li class="schedule-item${a.done ? " is-done" : ""}${isDueNow ? " is-due" : ""}">
          <div class="schedule-item-main">
            <input class="schedule-check" type="checkbox" data-toggle-assignment="${a.id}" ${a.done ? "checked" : ""} aria-label="Mark assignment done">
            <div class="schedule-item-text">
              <p class="schedule-item-title">${escapeHtml(a.title)}</p>
              <p class="schedule-item-meta">
                <span class="schedule-badge is-assignment">assignment</span>
                <span>${reminder}</span>
              </p>
            </div>
          </div>
          <div class="schedule-item-actions">
            ${isDueNow ? `<button class="schedule-start-btn" type="button" data-start-window="timer-window">start</button>` : ""}
            <button class="schedule-delete" type="button" data-delete-assignment="${a.id}" aria-label="Delete assignment">&times;</button>
          </div>
        </li>
      `);
    });

    sessions.forEach((s) => {
      const timeLabel = s.time ? formatTime(s.time) : "anytime";
      const durLabel = s.duration ? `${s.duration} min` : "";
      const repeatLabel = REPEAT_LABELS[s.repeat] || "one-time";
      const isDueNow = sessionOccursOn(s, todayISO) && state.selectedDate === todayISO && (!s.time || s.time <= currentHHMM);
      agendaItems.push(`
        <li class="schedule-item${isDueNow ? " is-due" : ""}">
          <div class="schedule-item-main">
            <div class="schedule-item-text">
              <p class="schedule-item-title">${escapeHtml(s.title)}</p>
              <p class="schedule-item-meta">
                <span class="schedule-badge is-session">study</span>
                <span>${repeatLabel}</span>
                <span>${timeLabel}${durLabel ? ` · ${durLabel}` : ""}</span>
              </p>
            </div>
          </div>
          <div class="schedule-item-actions">
            ${isDueNow ? `<button class="schedule-start-btn" type="button" data-start-window="focus-window" data-start-duration="${s.duration || 25}">start</button>` : ""}
            <button class="schedule-delete" type="button" data-delete-session="${s.id}" aria-label="Delete study session">&times;</button>
          </div>
        </li>
      `);
    });

    const isAssignment = state.formTab === "assignment";

    body.innerHTML = `
      <div class="schedule-wrap">
        <div class="schedule-cal-card">
          <div class="schedule-cal-nav">
            <p class="schedule-cal-month">${monthLabel}</p>
            <div class="schedule-nav-group">
              <button class="schedule-cal-btn" type="button" data-cal-action="today" title="Jump to today">today</button>
              <button class="schedule-cal-btn" type="button" data-cal-action="prev" aria-label="Previous month">&lsaquo;</button>
              <button class="schedule-cal-btn" type="button" data-cal-action="next" aria-label="Next month">&rsaquo;</button>
            </div>
          </div>
          <div class="schedule-weekdays" aria-hidden="true">
            ${WEEKDAYS.map((w) => `<span>${w}</span>`).join("")}
          </div>
          <div class="schedule-grid">${cells.join("")}</div>
          <div class="schedule-legend">
            <span class="schedule-legend-item">${LEGEND_FIRE_SVG} streak</span>
            <span class="schedule-legend-item"><span class="schedule-dot is-assignment"></span> assignment</span>
            <span class="schedule-legend-item"><span class="schedule-dot is-session"></span> study session</span>
          </div>
        </div>

        <div class="schedule-agenda">
          <div class="schedule-agenda-head">
            <h3 class="schedule-agenda-date">${formatReadableDate(state.selectedDate)}</h3>
            ${selectedStreak ? `<span class="schedule-streak-pill">${LEGEND_FIRE_SVG} streak day</span>` : ""}
          </div>
          ${agendaItems.length
            ? `<ul class="schedule-list">${agendaItems.join("")}</ul>`
            : `<p class="schedule-empty">nothing planned for this day yet.</p>`}
        </div>

        <div class="schedule-notif-bar">
          <p class="schedule-notif-status">${getNotificationStatusText()}</p>
          <div class="schedule-nav-group">
            ${canAskNotification()
              ? `<button class="schedule-cal-btn" type="button" data-notif-action="enable">allow chrome alerts</button>`
              : ""}
            <button class="schedule-cal-btn" type="button" data-notif-action="test-sound">test alert</button>
          </div>
        </div>

        <div class="schedule-form-card">
          <div class="schedule-tabs" role="tablist" aria-label="Plan type">
            <button class="schedule-tab${isAssignment ? " is-active" : ""}" type="button" data-form-tab="assignment" role="tab" aria-selected="${isAssignment}">assignment</button>
            <button class="schedule-tab${!isAssignment ? " is-active" : ""}" type="button" data-form-tab="session" role="tab" aria-selected="${!isAssignment}">study session</button>
          </div>
          ${isAssignment ? buildAssignmentForm() : buildSessionForm()}
        </div>
      </div>
    `;

    bindEvents(body);
  }

  function buildDayCell(date, isOutside, todayISO, data, streakDays) {
    const iso = formatISO(date);
    const hasStreak = streakDays.has(iso);
    const { assignments, sessions } = getItemsForDate(data, iso);
    const classes = ["schedule-day"];
    if (isOutside) classes.push("is-outside");
    if (iso === todayISO) classes.push("is-today");
    if (iso === state.selectedDate) classes.push("is-selected");

    const dots = [];
    if (assignments.length) dots.push(`<span class="schedule-dot is-assignment"></span>`);
    if (sessions.length) dots.push(`<span class="schedule-dot is-session"></span>`);

    const labelParts = [iso];
    if (hasStreak) labelParts.push("streak recorded");
    if (assignments.length) labelParts.push(`${assignments.length} assignment${assignments.length > 1 ? "s" : ""}`);
    if (sessions.length) labelParts.push(`${sessions.length} study session${sessions.length > 1 ? "s" : ""}`);

    return `
      <button class="${classes.join(" ")}" type="button" data-select-date="${iso}" title="${labelParts.join(" · ")}" aria-label="${labelParts.join(", ")}">
        ${hasStreak ? FIRE_SVG : ""}
        <span class="schedule-day-num">${date.getDate()}</span>
        <span class="schedule-dots" aria-hidden="true">${dots.join("")}</span>
      </button>
    `;
  }

  function buildAssignmentForm() {
    return `
      <form class="schedule-form" id="schedule-assignment-form">
        <div class="schedule-field">
          <label for="sched-assign-title">assignment</label>
          <input id="sched-assign-title" type="text" placeholder="e.g. physics lab report" required>
        </div>
        <div class="schedule-row">
          <div class="schedule-field">
            <label for="sched-assign-date">due date</label>
            <input id="sched-assign-date" type="date" value="${state.selectedDate}" required>
          </div>
          <div class="schedule-field">
            <label for="sched-assign-time">reminder time</label>
            <input id="sched-assign-time" type="time" value="09:00">
          </div>
        </div>
        <button class="schedule-submit" type="submit">add assignment reminder</button>
      </form>
    `;
  }

  function buildSessionForm() {
    return `
      <form class="schedule-form" id="schedule-session-form">
        <div class="schedule-field">
          <label for="sched-sess-title">study session</label>
          <input id="sched-sess-title" type="text" placeholder="e.g. calculus practice" required>
        </div>
        <div class="schedule-row">
          <div class="schedule-field">
            <label for="sched-sess-date">start date</label>
            <input id="sched-sess-date" type="date" value="${state.selectedDate}" required>
          </div>
          <div class="schedule-field">
            <label for="sched-sess-repeat">repeat</label>
            <select id="sched-sess-repeat">
              <option value="once">one-time</option>
              <option value="daily">daily</option>
              <option value="weekdays">weekdays (mo–fr)</option>
              <option value="weekly">weekly</option>
            </select>
          </div>
        </div>
        <div class="schedule-row">
          <div class="schedule-field">
            <label for="sched-sess-time">time</label>
            <input id="sched-sess-time" type="time" value="18:00">
          </div>
          <div class="schedule-field">
            <label for="sched-sess-duration">duration (min)</label>
            <input id="sched-sess-duration" type="number" min="5" max="480" step="5" value="45">
          </div>
        </div>
        <button class="schedule-submit" type="submit">plan study session</button>
      </form>
    `;
  }

  function bindEvents(body) {
    body.querySelectorAll("[data-cal-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.dataset.calAction;
        if (action === "prev") {
          state.month -= 1;
          if (state.month < 0) {
            state.month = 11;
            state.year -= 1;
          }
        } else if (action === "next") {
          state.month += 1;
          if (state.month > 11) {
            state.month = 0;
            state.year += 1;
          }
        } else if (action === "today") {
          const t = getToday();
          const d = parseISO(t);
          state.year = d.getFullYear();
          state.month = d.getMonth();
          state.selectedDate = t;
        }
        renderSchedule();
      });
    });

    body.querySelectorAll("[data-select-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const iso = btn.dataset.selectDate;
        state.selectedDate = iso;
        const d = parseISO(iso);
        state.year = d.getFullYear();
        state.month = d.getMonth();
        renderSchedule();
      });
    });

    body.querySelectorAll("[data-form-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.formTab = btn.dataset.formTab;
        renderSchedule();
      });
    });

    body.querySelectorAll("[data-toggle-assignment]").forEach((box) => {
      box.addEventListener("change", () => {
        const id = box.dataset.toggleAssignment;
        const data = loadSchedule();
        const item = data.assignments.find((a) => a.id === id);
        if (item) {
          item.done = box.checked;
          saveSchedule(data);
          renderSchedule();
        }
      });
    });

    body.querySelectorAll("[data-delete-assignment]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteAssignment;
        const data = loadSchedule();
        data.assignments = data.assignments.filter((a) => a.id !== id);
        saveSchedule(data);
        renderSchedule();
      });
    });

    body.querySelectorAll("[data-start-window]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.startWindow;
        const rawDuration = btn.dataset.startDuration;
        if (window.taskademic && window.taskademic.windows && targetId) {
          window.taskademic.windows.open(targetId);
          if (targetId === "focus-window" && rawDuration) {
            const minutes = Math.max(1, Math.min(240, parseInt(rawDuration, 10) || 25));
            const input = document.getElementById("focus-minutes");
            if (input) input.value = String(minutes);
          }
        }
      });
    });

    body.querySelectorAll("[data-delete-session]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteSession;
        const data = loadSchedule();
        data.sessions = data.sessions.filter((s) => s.id !== id);
        saveSchedule(data);
        renderSchedule();
      });
    });

    body.querySelectorAll("[data-notif-action]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const action = btn.dataset.notifAction;
        if (action === "enable" && "Notification" in window) {
          try {
            await Notification.requestPermission();
          } catch {}
          renderSchedule();
        } else if (action === "test-sound") {
          if ("Notification" in window && Notification.permission === "default") {
            try {
              await Notification.requestPermission();
            } catch {}
            renderSchedule();
          }
          playReminderSound();
          sendBrowserNotification(
            "taskademic reminder",
            "Chrome notifications and reminder sound are ready."
          );
        }
      });
    });

    const assignForm = body.querySelector("#schedule-assignment-form");
    if (assignForm) {
      assignForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = body.querySelector("#sched-assign-title").value.trim();
        const dueDate = body.querySelector("#sched-assign-date").value;
        const reminderTime = body.querySelector("#sched-assign-time").value;
        if (!title || !dueDate) return;

        const data = loadSchedule();
        data.assignments.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title,
          dueDate,
          reminderTime,
          done: false,
        });
        saveSchedule(data);
        state.selectedDate = dueDate;
        const d = parseISO(dueDate);
        state.year = d.getFullYear();
        state.month = d.getMonth();
        renderSchedule();
      });
    }

    const sessionForm = body.querySelector("#schedule-session-form");
    if (sessionForm) {
      sessionForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = body.querySelector("#sched-sess-title").value.trim();
        const date = body.querySelector("#sched-sess-date").value;
        const repeat = body.querySelector("#sched-sess-repeat").value;
        const time = body.querySelector("#sched-sess-time").value;
        const duration = Number(body.querySelector("#sched-sess-duration").value) || 45;
        if (!title || !date) return;

        const data = loadSchedule();
        data.sessions.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title,
          date,
          repeat,
          time,
          duration,
        });
        saveSchedule(data);
        state.selectedDate = date;
        const d = parseISO(date);
        state.year = d.getFullYear();
        state.month = d.getMonth();
        renderSchedule();
      });
    }
  }

  function getCurrentHHMM() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }

  function loadFiredMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(FIRED_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  }

  function markFired(key) {
    const map = loadFiredMap();
    map[key] = Date.now();
    // Prune entries older than 7 days to keep storage tidy.
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    Object.keys(map).forEach((k) => {
      if (map[k] < cutoff) delete map[k];
    });
    localStorage.setItem(FIRED_KEY, JSON.stringify(map));
  }

  function hasFired(key) {
    return Boolean(loadFiredMap()[key]);
  }

  function canAskNotification() {
    return "Notification" in window && Notification.permission === "default";
  }

  function getNotificationStatusText() {
    if (!("Notification" in window)) return "Chrome notifications unavailable";
    if (Notification.permission === "granted") return "Chrome notifications on";
    if (Notification.permission === "denied") return "Blocked in Chrome settings — allow to get alerts";
    return "Turn on Chrome notifications for reminders";
  }

  const notifyAudio = new Audio("/notify-alert.wav");
  notifyAudio.preload = "auto";
  let audioUnlocked = false;
  let activeRepeatTimer = null;

  function unlockAudio() {
    if (audioUnlocked) return;
    notifyAudio.muted = true;
    notifyAudio
      .play()
      .then(() => {
        notifyAudio.pause();
        notifyAudio.currentTime = 0;
        notifyAudio.muted = false;
        audioUnlocked = true;
      })
      .catch(() => {
        notifyAudio.muted = false;
      });
  }

  function playReminderSound() {
    notifyAudio.currentTime = 0;
    notifyAudio.play().catch(() => {
      // Autoplay may still be blocked; banner still shows.
    });
  }

  function stopReminderRepeat() {
    if (activeRepeatTimer) {
      clearInterval(activeRepeatTimer);
      activeRepeatTimer = null;
    }
  }

  function showReminderBanner(title, message, meta) {
    let banner = document.getElementById("schedule-alert-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "schedule-alert-banner";
      banner.className = "schedule-alert-banner";
      banner.setAttribute("role", "alert");
      document.body.prepend(banner);
    }
    banner.innerHTML = `
      <div class="schedule-alert-banner-text">
        <strong>${escapeHtml(title)}:</strong> ${escapeHtml(message)}${meta ? ` <span>(${escapeHtml(meta)})</span>` : ""}
      </div>
      <button class="schedule-alert-dismiss" type="button">Dismiss</button>
    `;
    banner.hidden = false;
    banner.querySelector(".schedule-alert-dismiss").addEventListener("click", () => {
      stopReminderRepeat();
      banner.hidden = true;
    });
  }

  function startReminderAlert(title, message, meta) {
    stopReminderRepeat();
    showReminderBanner(title, message, meta);
    playReminderSound();
    let plays = 1;
    activeRepeatTimer = setInterval(() => {
      if (plays >= 3) {
        stopReminderRepeat();
        return;
      }
      plays += 1;
      playReminderSound();
    }, 10000);
  }

  function ensureToastContainer() {
    let container = document.getElementById("schedule-toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "schedule-toast-container";
      container.className = "schedule-toast-container";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(title, message, meta) {
    const container = ensureToastContainer();
    const toast = document.createElement("div");
    toast.className = "schedule-toast";
    toast.innerHTML = `
      <div>
        <p class="schedule-toast-title">${escapeHtml(title)}</p>
        <p class="schedule-toast-msg">${escapeHtml(message)}</p>
        ${meta ? `<p class="schedule-toast-meta">${escapeHtml(meta)}</p>` : ""}
      </div>
      <button class="schedule-toast-close" type="button" aria-label="Dismiss reminder">&times;</button>
    `;
    toast.querySelector(".schedule-toast-close").addEventListener("click", () => {
      toast.remove();
    });
    container.appendChild(toast);
    setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 15000);
  }

  function sendBrowserNotification(title, bodyText) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      return;
    }
    try {
      const notif = new Notification(title, {
        body: bodyText,
        tag: `taskademic-${Date.now()}`,
        requireInteraction: true,
      });
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
    } catch {}
  }

  function triggerReminder(title, message, meta) {
    startReminderAlert(title, message, meta);
    sendBrowserNotification(title, meta ? `${message} (${meta})` : message);
  }

  function checkReminders() {
    const today = getToday();
    const hhmm = getCurrentHHMM();
    const data = loadSchedule();

    data.assignments.forEach((a) => {
      if (!a || a.done || a.dueDate !== today || !a.reminderTime) return;
      if (a.reminderTime !== hhmm) return;
      const key = `assignment:${a.id}:${today}:${hhmm}`;
      if (hasFired(key)) return;
      markFired(key);
      triggerReminder("assignment due", a.title, `due today · ${formatTime(hhmm)}`);
    });

    data.sessions.forEach((s) => {
      if (!s || !s.time || !sessionOccursOn(s, today)) return;
      if (s.time !== hhmm) return;
      const key = `session:${s.id}:${today}:${hhmm}`;
      if (hasFired(key)) return;
      markFired(key);
      const dur = s.duration ? `${s.duration} min` : "";
      const rep = REPEAT_LABELS[s.repeat] || "one-time";
      triggerReminder("study session", s.title, `${rep}${dur ? ` · ${dur}` : ""} · ${formatTime(hhmm)}`);
    });
  }

  function initScheduleWindow() {
    const windows = window.taskademic && window.taskademic.windows;
    if (!windows) return;

    windows.register({
      id: "schedule-window",
      triggerId: "btn-schedule",
      onOpen: () => renderSchedule(),
    });

    checkReminders();
    setInterval(checkReminders, 15000);
    document.addEventListener("click", unlockAudio, { once: true });

    window.addEventListener("focus:complete", () => {
      const win = document.getElementById("schedule-window");
      if (win && win.classList.contains("is-open")) renderSchedule();
    });
    window.addEventListener("storage", () => {
      const win = document.getElementById("schedule-window");
      if (win && win.classList.contains("is-open")) renderSchedule();
    });
  }

  document.addEventListener("DOMContentLoaded", initScheduleWindow);
})();
