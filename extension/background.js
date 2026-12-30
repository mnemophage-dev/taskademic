const STATE_KEY = "blockerState";
const EXPIRY_ALARM = "blocker-expiry";

const DEFAULT_STATE = {
  active: false,
  blockedSites: [],
  expiresAt: 0,
  siteOrigin: "",
  blockedPageUrl: "",
};

function getHost(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isBlockingNow(state) {
  return Boolean(
    state &&
      state.active &&
      state.blockedPageUrl &&
      state.expiresAt > Date.now() &&
      Array.isArray(state.blockedSites) &&
      state.blockedSites.length > 0
  );
}

function shouldBlockUrl(url, state) {
  if (!isBlockingNow(state)) return "";
  const host = getHost(url);
  if (!host) return "";

  // Never block the user's own Taskademic website.
  const ownHost = getHost(state.siteOrigin);
  if (ownHost && (host === ownHost || host.endsWith("." + ownHost))) return "";

  // Match exact domain or any subdomain (e.g. m.instagram.com).
  const matched = state.blockedSites.some(
    (site) => host === site || host.endsWith("." + site)
  );
  return matched ? host : "";
}

function buildRedirectUrl(state, blockedHost) {
  return `${state.blockedPageUrl}?site=${encodeURIComponent(blockedHost)}`;
}

async function enforceAllTabs(state) {
  if (!isBlockingNow(state)) return;
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    const blockedHost = shouldBlockUrl(tab.url, state);
    if (blockedHost) {
      chrome.tabs.update(tab.id, { url: buildRedirectUrl(state, blockedHost) });
    }
  }
}

async function getState() {
  const result = await chrome.storage.local.get(STATE_KEY);
  return result[STATE_KEY] || { ...DEFAULT_STATE };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "SYNC_BLOCKER") return;

  const p = message.payload || {};
  const nextState = {
    active: Boolean(p.active),
    blockedSites: Array.isArray(p.blockedSites) ? p.blockedSites : [],
    expiresAt: Number(p.expiresAt) || 0,
    siteOrigin: typeof p.siteOrigin === "string" ? p.siteOrigin : "",
    blockedPageUrl: typeof p.blockedPageUrl === "string" ? p.blockedPageUrl : "",
  };

  chrome.storage.local.set({ [STATE_KEY]: nextState }).then(async () => {
    const activeNow = isBlockingNow(nextState);
    if (activeNow) {
      chrome.alarms.create(EXPIRY_ALARM, { when: nextState.expiresAt });
      await enforceAllTabs(nextState);
    } else {
      chrome.alarms.clear(EXPIRY_ALARM);
    }
    sendResponse({ ok: true, active: activeNow });
  });

  return true;
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== EXPIRY_ALARM) return;
  const state = await getState();
  if (state.active && state.expiresAt <= Date.now()) {
    await chrome.storage.local.set({ [STATE_KEY]: { ...state, active: false } });
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const url = changeInfo.url || (changeInfo.status === "loading" ? tab.url : "");
  if (!url) return;
  const state = await getState();
  const blockedHost = shouldBlockUrl(url, state);
  if (blockedHost) {
    chrome.tabs.update(tabId, { url: buildRedirectUrl(state, blockedHost) });
  }
});
