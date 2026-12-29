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

document.addEventListener("DOMContentLoaded", () => {
  renderStreak();
  window.addEventListener("focus:complete", () => renderStreak());
  window.addEventListener("storage", (event) => {
    if (
      event.key === STORAGE_KEY ||
      event.key === FOCUS_EVENTS_KEY ||
      event.key === null
    ) {
      renderStreak();
    }
  });
});
