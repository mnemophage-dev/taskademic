/*
 * Reads saved sessions from localStorage through shared.js
 * (loadSessions, getLocalToday, STORAGE_KEY) and lights one dot for each day
 * of the current Sunday-to-Saturday week that has at least one finished
 * session (done: true with a done_on date).
 */

// Short labels shown above the dots, in calendar order (Sunday first).
const STREAK_DAY_LABELS = ["su", "mo", "tu", "we", "th", "fr", "sa"];

// Full names used for screen-reader labels and tooltips.
const STREAK_DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * Format a Date as "YYYY-MM-DD" using its local year, month and day. 
 * @param {Date} date - local date to format
 * @returns {string} local calendar date as "YYYY-MM-DD"
 */
function toLocalISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Build the seven days of the week that contains `todayISO`, starting Sunday.
 * @param {string} todayISO - today's local date as "YYYY-MM-DD"
 * @returns {Array<{label: string, dayName: string, iso: string, isToday: boolean, isFuture: boolean}>}
 */
function getStreakWeek(todayISO) {
  const [year, month, day] = todayISO.split("-").map(Number);
  const today = new Date(year, month - 1, day);
  const todayIndex = today.getDay(); // 0 = Sunday ... 6 = Saturday
  const sunday = new Date(year, month - 1, day - todayIndex);

  return STREAK_DAY_LABELS.map((label, index) => {
    const date = new Date(
      sunday.getFullYear(),
      sunday.getMonth(),
      sunday.getDate() + index
    );
    return {
      label,
      dayName: STREAK_DAY_NAMES[index],
      iso: toLocalISO(date),
      isToday: index === todayIndex,
      isFuture: index > todayIndex,
    };
  });
}

/** 
 * Collect the dates that have at least one finished session.
 * @param {Array<object>} sessions - sessions returned by loadSessions()
 * @returns {Set<string>} set of "YYYY-MM-DD" dates
 */
function getFinishedDays(sessions) {
  const days = new Set();
  sessions.forEach((session) => {
    if (session && session.done && session.done_on) {
      days.add(session.done_on);
    }
  });
  return days;
}

/**
 * Draw (or redraw) the seven streak lights into #streak
 * @param {Array<object>} [sessions] - optional sessions list; defaults to the
 *   current localStorage sessions through shared.js's loadSessions()
 */
function renderStreak(sessions = loadSessions()) {
  const root = document.getElementById("streak");
  if (!root) return;

  const week = getStreakWeek(getLocalToday());
  const finishedDays = getFinishedDays(sessions);
  const focusEvents =
    typeof loadFocusEvents === "function" ? loadFocusEvents() : [];

  root.innerHTML = week
    .map((day) => {
      const lit = finishedDays.has(day.iso);
      const classes = ["streak-day"];
      if (lit) classes.push("is-lit");
      if (day.isToday) classes.push("is-today");
      if (day.isFuture) classes.push("is-future");

      // Text equivalent for screen readers and hover tooltips.
      const state = lit
        ? "studied"
          : day.isFuture
            ? "upcoming"
            : "no session";
      const [year, month, date] = day.iso.split("-");
      const description = `${day.dayName}, ${Number(date)}/${Number(month)}/${year}: ${state}`;

      return `
        <li class="${classes.join(" ")}" aria-label="${description}" title="${description}">
          <span class="streak-label" aria-hidden="true">${day.label}</span>
          <span class="streak-dot" aria-hidden="true"></span>
        </li>
      `;
    })
    .join("");
}

function calculateCurrentStreak(finishedDays, todayISO) {
  const [y, m, d] = todayISO.split("-").map(Number);
  let cursor = new Date(y, m - 1, d);
  if (!finishedDays.has(toLocalISO(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let count = 0;
  while (finishedDays.has(toLocalISO(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

let calendarPopover = null;
let calendarYear = new Date().getFullYear();
let calendarMonth = new Date().getMonth();

function ensureCalendarPopover() {
  if (calendarPopover) return calendarPopover;
  const el = document.createElement("div");
  el.id = "streak-popover";
  el.className = "streak-popover";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Study streak calendar");
  el.hidden = true;
  document.body.append(el);
  calendarPopover = el;
  return el;
}

function renderStreakCalendar(sessions = loadSessions()) {
  const pop = ensureCalendarPopover();
  const todayISO = getLocalToday();
  const finishedDays = getFinishedDays(sessions);
  const currentStreak = calculateCurrentStreak(finishedDays, todayISO);
  const totalDays = finishedDays.size;

  const firstOfMonth = new Date(calendarYear, calendarMonth, 1);
  const monthLabel = firstOfMonth.toLocaleString(undefined, {
    month: "long",
    year: "numeric",
  });
  const startDay = firstOfMonth.getDay();
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calendarYear, calendarMonth, 0).getDate();

  const cells = [];
  for (let i = startDay - 1; i >= 0; i -= 1) {
    cells.push(`<span class="streak-cal-cell is-outside">${prevMonthDays - i}</span>`);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = toLocalISO(new Date(calendarYear, calendarMonth, day));
    const classes = ["streak-cal-cell"];
    if (finishedDays.has(iso)) classes.push("is-lit");
    if (iso === todayISO) classes.push("is-today");
    const label = `${iso}: ${finishedDays.has(iso) ? "studied" : "no session"}`;
    cells.push(`<span class="${classes.join(" ")}" title="${label}">${day}</span>`);
  }
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= trailing; i += 1) {
    cells.push(`<span class="streak-cal-cell is-outside">${i}</span>`);
  }

  pop.innerHTML = `
    <div class="streak-popover-top">
      <p class="streak-count">${currentStreak} day streak</p>
      <p class="streak-total">${totalDays} ${totalDays === 1 ? "day" : "days"} total</p>
    </div>
    <div class="streak-cal-nav">
      <button class="streak-cal-btn" type="button" data-cal-nav="-1" aria-label="Previous month">&lsaquo;</button>
      <p class="streak-cal-month">${monthLabel}</p>
      <button class="streak-cal-btn" type="button" data-cal-nav="1" aria-label="Next month">&rsaquo;</button>
    </div>
    <div class="streak-cal-weekdays" aria-hidden="true">
      ${STREAK_DAY_LABELS.map((l) => `<span>${l}</span>`).join("")}
    </div>
    <div class="streak-cal-grid">${cells.join("")}</div>
    <div class="streak-cal-footer">
      <button class="streak-today-btn" type="button" data-cal-today>today</button>
    </div>
  `;

  const todayBtn = pop.querySelector("[data-cal-today]");
  if (todayBtn) {
    todayBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const [ty, tm] = getLocalToday().split("-").map(Number);
      calendarYear = ty;
      calendarMonth = tm - 1;
      renderStreakCalendar();
    });
  }

  pop.querySelectorAll("[data-cal-nav]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const step = Number(btn.dataset.calNav);
      calendarMonth += step;
      if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear -= 1;
      } else if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear += 1;
      }
      renderStreakCalendar();
    });
  });
}

function toggleStreakCalendar() {
  const pop = ensureCalendarPopover();
  const willOpen = pop.hidden;
  if (willOpen) {
    const [y, m] = getLocalToday().split("-").map(Number);
    calendarYear = y;
    calendarMonth = m - 1;
    renderStreakCalendar();
  }
  pop.hidden = !willOpen;
}

document.addEventListener("DOMContentLoaded", () => {
  renderStreak();
  const root = document.getElementById("streak");
  if (root) {
    root.setAttribute("role", "button");
    root.setAttribute("tabindex", "0");
    root.setAttribute("title", "Click to view streak calendar");
    root.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleStreakCalendar();
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleStreakCalendar();
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (calendarPopover && !calendarPopover.hidden && !calendarPopover.contains(e.target)) {
      calendarPopover.hidden = true;
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && calendarPopover && !calendarPopover.hidden) {
      calendarPopover.hidden = true;
    }
  });

  window.addEventListener("focus:complete", () => {
    renderStreak();
    if (calendarPopover && !calendarPopover.hidden) renderStreakCalendar();
  });
  window.addEventListener("storage", (event) => {
    if (
      event.key === STORAGE_KEY ||
      event.key === null
    ) {
      renderStreak();
      if (calendarPopover && !calendarPopover.hidden) renderStreakCalendar();
    }
  });
});
