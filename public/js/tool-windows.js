/*
 * Module 6: placeholder "test mode" and "schedule" windows.
 *
 * Their markup lives in public/index.html and already contains the shared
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

    // No custom onOpen/onClose hooks: these windows are placeholders for now.
    windows.register({ id: "test-window", triggerId: "btn-test" });
    windows.register({ id: "schedule-window", triggerId: "btn-schedule" });
  }

  document.addEventListener("DOMContentLoaded", initToolWindows);
})();
