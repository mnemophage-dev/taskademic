/*
 * Shared floating-window manager for Modules 4, 5 and 6.
 *
 * The timer, focus-mode, test-mode and schedule windows are all
 * <section class="tool-window"> elements inside .workspace. Only one can be
 * open at a time, and opening one also closes the Module 3 side panels.
 *
 * Public API on window.taskademic.windows:
 *   register({ id, triggerId, onOpen, onClose })  // wire a header button
 *   open(id) / close(id) / toggle(id) / closeAll()
 *
 * A module's onClose hook runs whenever its window actually closes (close
 * button, header button toggle, Escape-free switch to another tool, or side
 * panel opening). Module 5 uses that hook to count leaving focus mode.
 */

(function () {
  "use strict";

  // id -> { trigger, onOpen, onClose, bound }
  const registry = new Map();

  function getWindow(id) {
    return document.getElementById(id);
  }

  // Show the subtle active outline on the header button that owns the window
  // and hide the right side handle while any tool window overlays it.
  function refreshWorkspaceState() {
    const workspace = document.getElementById("workspace");
    if (!workspace) return;
    const anyOpen = Boolean(document.querySelector(".tool-window.is-open"));
    workspace.classList.toggle("has-tool-window", anyOpen);
  }

  function setTriggerState(entry, open) {
    if (!entry || !entry.trigger) return;
    entry.trigger.classList.toggle("is-active", open);
    entry.trigger.setAttribute("aria-expanded", String(open));
  }

  /**
   * Close one tool window. `restoreFocus: false` is used when another window
   * or side panel is taking over, so focus stays on the newly clicked control.
   */
  function closeWindow(id, { restoreFocus = true } = {}) {
    const win = getWindow(id);
    if (!win) return;

    const wasOpen = win.classList.contains("is-open");
    win.classList.remove("is-open");
    win.setAttribute("aria-hidden", "true");
    win.toggleAttribute("inert", true);

    const entry = registry.get(id);
    setTriggerState(entry, false);
    refreshWorkspaceState();

    if (wasOpen && entry && typeof entry.onClose === "function") {
      entry.onClose();
    }
    if (wasOpen && restoreFocus && entry && entry.trigger) {
      entry.trigger.focus({ preventScroll: true });
    }
  }

  /**
   * Open one tool window, closing side panels and any other tool window first.
   */
  function openWindow(id) {
    const win = getWindow(id);
    if (!win) return;

    // Module 3 keeps at most one side panel open; close it without stealing focus.
    if (window.taskademic && window.taskademic.panels && window.taskademic.panels.close) {
      window.taskademic.panels.close({ restoreFocus: false });
    }

    // Close other tool windows silently (still firing their onClose hooks).
    document.querySelectorAll(".tool-window.is-open").forEach((other) => {
      if (other.id !== id) closeWindow(other.id, { restoreFocus: false });
    });

    const entry = registry.get(id);
    if (!win.classList.contains("is-open")) {
      win.classList.add("is-open");
      win.setAttribute("aria-hidden", "false");
      win.toggleAttribute("inert", false);
      setTriggerState(entry, true);
      refreshWorkspaceState();
      if (entry && typeof entry.onOpen === "function") entry.onOpen();
    }
  }

  function toggleWindow(id) {
    const win = getWindow(id);
    if (!win) return;
    if (win.classList.contains("is-open")) {
      closeWindow(id);
    } else {
      openWindow(id);
    }
  }

  function closeAll({ restoreFocus = false } = {}) {
    document.querySelectorAll(".tool-window.is-open").forEach((win) => {
      closeWindow(win.id, { restoreFocus });
    });
  }

  /**
   * Connect a header button to a tool window and store lifecycle hooks.
   * Calling register again for the same id updates the hooks/trigger without
   * adding a second click listener.
   */
  function register(config) {
    if (!config || !config.id) return null;

    const id = config.id;
    const win = getWindow(id);
    const existing = registry.get(id) || {};
    const trigger = config.triggerId
      ? document.getElementById(config.triggerId)
      : existing.trigger || null;

    const entry = {
      ...existing,
      ...config,
      trigger,
    };
    registry.set(id, entry);

    if (trigger && !entry.bound) {
      trigger.addEventListener("click", () => toggleWindow(id));
      entry.bound = true;
    }
    if (trigger && win) {
      trigger.setAttribute("aria-controls", id);
      trigger.setAttribute("aria-expanded", String(win.classList.contains("is-open")));
    }
    return entry;
  }

  function initWindows() {
    // Generic close buttons (timer, test mode, schedule). The focus window's
    // close button is wired by focus-mode.js so it can count as leaving.
    document.querySelectorAll("[data-window-close]").forEach((button) => {
      button.addEventListener("click", () => {
        const win = button.closest(".tool-window");
        if (win) closeWindow(win.id);
      });
    });
    refreshWorkspaceState();
  }

  // API is available as soon as this file runs so later modules can register
  // from their own DOMContentLoaded handlers.
  window.taskademic = window.taskademic || {};
  window.taskademic.windows = {
    register,
    open: openWindow,
    close: closeWindow,
    toggle: toggleWindow,
    closeAll,
  };

  document.addEventListener("DOMContentLoaded", initWindows);
})();
