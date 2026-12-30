// Relays blocker state from the Taskademic website to background.js.
window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== "taskademic-site") return;

  if (data.type === "SYNC_BLOCKER") {
    chrome.runtime
      .sendMessage({
        type: "SYNC_BLOCKER",
        payload: data.payload,
      })
      .then((res) => {
        window.postMessage(
          {
            source: "taskademic-ext",
            type: "SYNC_ACK",
            active: Boolean(res && res.active),
          },
          window.location.origin
        );
      })
      .catch(() => {
        // Ignore if the extension service worker is restarting.
      });
  }
});
