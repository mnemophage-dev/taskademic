/*
 * Markup lives in public/index.html and already contains the shared
 * "still brewing . . . check back soon" dropzone. This file simply connects
 * the two header buttons to those windows through the shared window manager
 * (js/windows.js), so they behave like the timer and focus windows: one open
 * at a time, close with the x button, and opening a side panel closes them.
 */

(function () {
  "use strict";

  function initToolWindows() {
    const windows = window.taskademic && window.taskademic.windows;
    if (!windows) return;

    // Both test mode (js/test-mode.js) and schedule (js/schedule.js) register themselves.
  }

  document.addEventListener("DOMContentLoaded", initToolWindows);
})();
