const BLOCK_LIST_KEY = "blocked_sites";
const ACTIVE_TIMERS_KEY = "active_timers";
const TIMER_GRACE_MS = 30 * 1000;
const STOPWATCH_TTL_MS = 5 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function getBlockedSites() {
  const list = readJson(BLOCK_LIST_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveBlockedSites(sites) {
  localStorage.setItem(BLOCK_LIST_KEY, JSON.stringify(sites));
}

function getOwnHost() {
  return window.location.hostname.toLowerCase().replace(/^www\./, "");
}

// Accepts "instagram.com" or full URLs like "https://www.instagram.com/reels/".
function normalizeDomain(input) {
  const raw = String(input || "").trim();
  if (!raw || /\s/.test(raw)) return { error: "Enter a valid website domain." };

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let host = "";
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { error: "Only http or https websites can be blocked." };
    }
    host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return { error: "Enter a valid URL or domain (like instagram.com)." };
  }

  if (!host.includes(".")) {
    return { error: "Include a domain extension (like instagram.com)." };
  }

  const ownHost = getOwnHost();
  if (ownHost && (host === ownHost || host.endsWith("." + ownHost))) {
    return { error: "You cannot block this website." };
  }

  return { domain: host };
}

function pruneActiveTimers() {
  const timers = readJson(ACTIVE_TIMERS_KEY, {});
  const now = Date.now();
  const next = {};
  let latestExpiry = 0;

  for (const [name, entry] of Object.entries(timers)) {
    if (entry && entry.expiresAt > now) {
      next[name] = entry;
      if (entry.expiresAt > latestExpiry) latestExpiry = entry.expiresAt;
    }
  }

  localStorage.setItem(ACTIVE_TIMERS_KEY, JSON.stringify(next));
  return { timers: next, latestExpiry };
}

// Sends the combined block state across all pages/tabs to extension/content.js.
function syncBlocker() {
  const { latestExpiry } = pruneActiveTimers();
  const active = latestExpiry > Date.now();

  window.postMessage(
    {
      source: "taskademic-site",
      type: "SYNC_BLOCKER",
      payload: {
        active,
        blockedSites: getBlockedSites(),
        expiresAt: latestExpiry,
        siteOrigin: window.location.origin,
        blockedPageUrl: `${window.location.origin}/blocked.html`,
      },
    },
    "*"
  );
}

let stopwatchRunningHere = false;
let extConnected = false;

function setBlockerStatus(text, showInstall = false) {
  const el = document.getElementById("blockStatus");
  if (el) el.textContent = text;

  const btn = document.getElementById("installExtBtn");
  if (btn) btn.hidden = !showInstall;

  const guide = document.getElementById("installExtGuide");
  if (guide && !showInstall) guide.hidden = true;
}

// Called by Pomodoro, custom timer, and stopwatch on start/reset/finish.
// Does NOT stop blocking when the user leaves the tab.
function setTimerRunning(timerName, isRunning, msRemaining) {
  const timers = readJson(ACTIVE_TIMERS_KEY, {});
  if (timerName === "stopwatch") stopwatchRunningHere = isRunning;

  if (isRunning) {
    const durationMs =
      typeof msRemaining === "number" && msRemaining > 0
        ? msRemaining + TIMER_GRACE_MS
        : STOPWATCH_TTL_MS;
    timers[timerName] = { expiresAt: Date.now() + durationMs };
  } else {
    delete timers[timerName];
  }

  localStorage.setItem(ACTIVE_TIMERS_KEY, JSON.stringify(timers));
  syncBlocker();
}

function renderSiteList() {
  const listEl = document.getElementById("siteList");
  if (!listEl) return;

  const sites = getBlockedSites();
  listEl.innerHTML = "";

  if (sites.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "No websites blocked yet.";
    listEl.appendChild(empty);
    return;
  }

  sites.forEach((domain) => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = domain + " ";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => removeSite(domain));

    item.appendChild(label);
    item.appendChild(removeBtn);
    listEl.appendChild(item);
  });
}

function showBlockerError(message) {
  const errorEl = document.getElementById("blockError");
  if (errorEl) errorEl.textContent = message || "";
}

function addSite() {
  const input = document.getElementById("blockInput");
  if (!input) return;

  const { domain, error } = normalizeDomain(input.value);
  if (error) {
    showBlockerError(error);
    return;
  }

  const sites = getBlockedSites();
  if (!sites.includes(domain)) {
    sites.push(domain);
    saveBlockedSites(sites);
  }

  input.value = "";
  showBlockerError("");
  renderSiteList();
  syncBlocker();
}

function removeSite(domain) {
  const next = getBlockedSites().filter((site) => site !== domain);
  saveBlockedSites(next);
  renderSiteList();
  syncBlocker();
}

function initBlocker() {
  const root = document.getElementById("site-blocker");
  if (root) {
    root.innerHTML = `
      <div>
        <h3>Blocked websites</h3>
        <p id="blockStatus">Checking for the Taskademic Chrome extension…</p>
        <button id="installExtBtn" type="button" hidden>Install extension</button>
        <div id="installExtGuide" hidden>
          <p><strong>Website blocking requires the Taskademic Chrome extension.</strong></p>
          <ol>
            <li>Open <code>chrome://extensions</code> in Chrome.</li>
            <li>Turn on <strong>Developer mode</strong> (top right).</li>
            <li>Click <strong>Load unpacked</strong> and select the project's <code>extension/</code> folder.</li>
            <li>Refresh this page.</li>
          </ol>
          <p><small>(During development, load the unpacked folder. Once published to the Chrome Web Store, link this button there.)</small></p>
        </div>
        <input id="blockInput" type="text" placeholder="instagram.com or full URL" />
        <button id="blockAddBtn" type="button">Block</button>
        <p id="blockError" role="alert"></p>
        <ul id="siteList"></ul>
      </div>
    `;
    document.getElementById("installExtBtn").addEventListener("click", () => {
      const guide = document.getElementById("installExtGuide");
      if (guide) guide.hidden = !guide.hidden;
    });
    document.getElementById("blockAddBtn").addEventListener("click", addSite);
    document.getElementById("blockInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") addSite();
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== "taskademic-ext" || data.type !== "SYNC_ACK") return;
    extConnected = true;
    setBlockerStatus(
      data.active
        ? "Extension connected — website blocking is ACTIVE."
        : "Extension connected — blocking starts when a timer runs with a blocked site.",
      false
    );
  });

  renderSiteList();
  syncBlocker();

  setTimeout(() => {
    if (!extConnected) {
      setBlockerStatus(
        "Website blocking requires the Taskademic Chrome extension. Blocking is not active until it is installed.",
        true
      );
    }
  }, 1000);

  // Keep other tabs on this site in sync when the block list or timers change.
  window.addEventListener("storage", (e) => {
    if (e.key === BLOCK_LIST_KEY || e.key === ACTIVE_TIMERS_KEY) {
      renderSiteList();
      syncBlocker();
    }
  });

  // Only the tab running the stopwatch refreshes its rolling expiry.
  setInterval(() => {
    if (stopwatchRunningHere) {
      setTimerRunning("stopwatch", true);
    } else {
      syncBlocker();
    }
  }, HEARTBEAT_MS);
}

window.addSite = addSite;
window.removeSite = removeSite;
window.syncBlocker = syncBlocker;
window.setTimerRunning = setTimerRunning;

document.addEventListener("DOMContentLoaded", initBlocker);
