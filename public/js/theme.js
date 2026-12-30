/*
 * Site-wide dark / light wood theme toggle, persisted in localStorage.
 */

(function () {
  "use strict";

  const THEME_KEY = "taskademic_theme";

  function applyTheme(theme) {
    const next = theme === "light" ? "light" : "dark";
    if (next === "light") {
      document.documentElement.setAttribute("data-theme", "light");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const btn = document.getElementById("btn-theme");
    if (btn) {
      btn.setAttribute("aria-pressed", String(next === "light"));
      btn.setAttribute("title", next === "light" ? "Switch to dark mode" : "Switch to light mode");
    }
  }

  // Apply saved theme immediately if available.
  try {
    applyTheme(localStorage.getItem(THEME_KEY));
  } catch {
    // Ignore storage errors.
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      applyTheme(localStorage.getItem(THEME_KEY));
    } catch {
      applyTheme("dark");
    }

    const btn = document.getElementById("btn-theme");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      const next = isLight ? "dark" : "light";
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors.
      }
    });
  });
})();
