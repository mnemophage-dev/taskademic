/*
 * Module 3: sliding side panels, uploads, generated files and the open-file view.
 *
 * Left panel  : "your files" - upload files (button or drag/drop) and click one
 *               to show it in the middle desk.
 * Right panel : "made for you" (generated files, filled through the public
 *               API below) and "assistant" (placeholder for now).
 * Middle desk : shows the open file, or the original coffee-cup empty state.
 *
 * Integration API:
 *   window.taskademic.panels.open("files" | "right")
 *   window.taskademic.panels.close()
 *   window.taskademic.panels.showTab("generated" | "assistant")
 *   window.taskademic.panels.setGeneratedFiles([{ id?, name, content }, ...])
 *   window.taskademic.panels.addGeneratedFile({ id?, name, content })
 *   window.taskademic.panels.openFile(id)
 *   window.taskademic.panels.closeFile()
 *
 * Uploaded files stay in this page's memory (not localStorage) for the demo.
 * Only text/markdown/code, images and PDFs can be previewed; other types show
 * the "still brewing" note in the middle.
 */

(function () {
  "use strict";

  // Extensions we treat as readable plain text when the browser gives no MIME.
  const TEXT_EXTENSIONS = new Set([
    "txt", "md", "markdown", "csv", "tsv", "json", "js", "mjs", "cjs",
    "jsx", "ts", "tsx", "py", "html", "htm", "css", "scss", "xml", "yaml",
    "yml", "log", "sql", "java", "c", "h", "cpp", "cs", "rb", "go", "rs",
    "sh",
  ]);

  // MIME types that behave like text even if the browser doesn't say "text/".
  const TEXT_MIME_TYPES = new Set([
    "application/json",
    "application/xml",
    "application/javascript",
  ]);

  // Small amount of UI state. Files live in memory for this page session.
  const state = {
    activePanel: null,       // null | "files" | "right"
    rightTab: "generated",   // "generated" | "assistant"
    uploadedFiles: [],       // { id, name, file, source: "upload", objectUrl? }
    generatedFiles: [],      // { id, name, content, source: "generated" }
    openTabs: [],            // ids of files open in the desk notetabs
    openFileId: null,        // id of the active file shown in the middle, or null
    uploadCounter: 0,
    generatedCounter: 0,
  };

  // Cached elements, filled in cacheElements().
  const els = {};

  // The original empty-desk HTML (icon + "open a file..."), restored on close.
  let emptyDeskMarkup = "";

  /* ------------------------------------------------------------------------
   * Setup
   * ---------------------------------------------------------------------- */

  function cacheElements() {
    els.workspace = document.getElementById("workspace");
    els.desk = document.getElementById("desk");
    els.handleFiles = document.getElementById("handle-files");
    els.handleRight = document.getElementById("handle-right");

    els.panelFiles = document.getElementById("panel-files");
    els.panelRight = document.getElementById("panel-right");

    els.filesInput = document.getElementById("files-input");
    els.filesUploadBtn = document.getElementById("files-upload-btn");
    els.filesDropzone = document.getElementById("files-dropzone");
    els.filesList = document.getElementById("files-list");
    els.filesEmpty = document.getElementById("files-empty");

    els.generatedDropzone = document.getElementById("generated-dropzone");
    els.generatedList = document.getElementById("generated-list");
    els.generatedEmpty = document.getElementById("generated-empty");

    els.rightTitle = document.getElementById("right-title");
    els.tabGenerated = document.getElementById("tab-generated");
    els.tabAssistant = document.getElementById("tab-assistant");
    els.viewGenerated = document.getElementById("view-generated");
    els.viewAssistant = document.getElementById("view-assistant");
  }

  /* ------------------------------------------------------------------------
   * Panels: opening, closing, active state and focus
   * ---------------------------------------------------------------------- */

  function panelFor(name) {
    return name === "files" ? els.panelFiles : els.panelRight;
  }

  function isNarrowScreen() {
    return window.matchMedia("(max-width: 800px)").matches;
  }

  // Apply open/closed classes and accessibility flags to one panel + handle.
  function setPanelOpen(panel, handle, open) {
    panel.classList.toggle("is-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    // inert removes closed panel controls from Tab order and clicks.
    panel.toggleAttribute("inert", !open);

    handle.classList.toggle("is-open", open);
    handle.setAttribute("aria-expanded", String(open));
  }

  // Make the DOM match state.activePanel (only one panel is open at a time).
  function syncPanels(options = {}) {
    const filesOpen = state.activePanel === "files";
    const rightOpen = state.activePanel === "right";

    setPanelOpen(els.panelFiles, els.handleFiles, filesOpen);
    setPanelOpen(els.panelRight, els.handleRight, rightOpen);

    // Narrow screens hide both edge handles while a panel covers the desk
    // (css/panels.css uses this class inside its <=800px media query).
    if (els.workspace) {
      els.workspace.classList.toggle("has-open-panel", Boolean(state.activePanel));
    }

    els.handleFiles.setAttribute(
      "aria-label",
      filesOpen ? "Close your files" : "Open your files"
    );
    els.handleRight.setAttribute(
      "aria-label",
      rightOpen ? "Close made for you and assistant" : "Open made for you and assistant"
    );

    // On narrow screens the handle hides while open, so move focus to the
    // panel's close button to keep keyboard users oriented.
    if (options.focusClose && state.activePanel && isNarrowScreen()) {
      const closeButton = panelFor(state.activePanel).querySelector(".panel-close");
      if (closeButton) closeButton.focus({ preventScroll: true });
    }
  }

  // Opening a side panel should put away any Module 4-6 tool window, just as
  // opening a tool window puts away the side panels. Focus mode's onClose hook
  // still counts this as leaving if it was active.
  function closeToolWindows() {
    if (
      window.taskademic &&
      window.taskademic.windows &&
      typeof window.taskademic.windows.closeAll === "function"
    ) {
      window.taskademic.windows.closeAll({ restoreFocus: false });
    }
  }

  function openPanel(name) {
    if (name !== "files" && name !== "right") return;
    closeToolWindows();
    state.activePanel = name;
    syncPanels({ focusClose: true });
  }

  function togglePanel(name) {
    const willOpen = state.activePanel !== name;
    if (willOpen) closeToolWindows();
    state.activePanel = willOpen ? name : null;
    syncPanels({ focusClose: willOpen });
  }

  function closeActivePanel({ restoreFocus = true } = {}) {
    const previous = state.activePanel;
    if (!previous) return;
    state.activePanel = null;
    syncPanels();
    if (restoreFocus) {
      const handle = previous === "files" ? els.handleFiles : els.handleRight;
      handle.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------------
   * Right panel tabs: "made for you" (generated files) vs "assistant"
   * ---------------------------------------------------------------------- */

  function setRightTab(tab) {
    const next = tab === "assistant" ? "assistant" : "generated";
    const isGenerated = next === "generated";
    state.rightTab = next;

    els.rightTitle.textContent = isGenerated ? "made for you" : "assistant";

    els.tabGenerated.classList.toggle("is-active", isGenerated);
    els.tabAssistant.classList.toggle("is-active", !isGenerated);
    els.tabGenerated.setAttribute("aria-selected", String(isGenerated));
    els.tabAssistant.setAttribute("aria-selected", String(!isGenerated));
    els.tabGenerated.tabIndex = isGenerated ? 0 : -1;
    els.tabAssistant.tabIndex = isGenerated ? -1 : 0;

    els.viewGenerated.hidden = !isGenerated;
    els.viewAssistant.hidden = isGenerated;
  }

  function initRightTabs() {
    els.tabGenerated.addEventListener("click", () => setRightTab("generated"));
    els.tabAssistant.addEventListener("click", () => setRightTab("assistant"));

    // Arrow keys move between tabs, as expected for role="tablist".
    const tabs = [els.tabGenerated, els.tabAssistant];
    tabs.forEach((tab, index) => {
      tab.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : -1;
        const nextTab = tabs[(index + step + tabs.length) % tabs.length];
        setRightTab(nextTab === els.tabGenerated ? "generated" : "assistant");
        nextTab.focus();
      });
    });
  }

  /* ------------------------------------------------------------------------
   * Uploaded files (left panel)
   * ---------------------------------------------------------------------- */

  function addUploadedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return [];

    const added = files.map((file) => {
      state.uploadCounter += 1;
      const item = {
        id: `upload-${state.uploadCounter}`,
        name: file.name || `untitled file ${state.uploadCounter}`,
        file,                    // original File/Blob, kept for reading later
        source: "upload",
        objectUrl: null,         // created only for image/PDF previews
        uploadedAt: new Date().toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
      };
      state.uploadedFiles.push(item);
      return item;
    });

    renderUploadedFiles();
    // Cache text for uploaded text files so they survive tab reload.
    added.forEach((item) => {
      if (detectKind(item.file) === "text") {
        item.file.text().then((txt) => {
          item.cachedText = txt;
          savePersistedState();
        }).catch(() => {});
      }
    });
    savePersistedState();
    // Notify the assistant module so uploaded study material can be processed.
    window.dispatchEvent(new CustomEvent("files:uploaded", { detail: { files: added } }));
    return added;
  }

  function initUpload() {
    // The cream button opens the hidden native file picker.
    els.filesUploadBtn.addEventListener("click", () => els.filesInput.click());

    els.filesInput.addEventListener("change", () => {
      addUploadedFiles(els.filesInput.files);
      // Reset so picking the same file again still fires "change".
      els.filesInput.value = "";
    });

    // Drag/drop onto the dashed box.
    ["dragenter", "dragover"].forEach((type) => {
      els.filesDropzone.addEventListener(type, (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        els.filesDropzone.classList.add("is-dragover");
      });
    });

    ["dragleave", "dragend", "drop"].forEach((type) => {
      els.filesDropzone.addEventListener(type, (event) => {
        // Ignore dragleave fired while moving over child elements.
        if (
          type === "dragleave" &&
          event.relatedTarget &&
          els.filesDropzone.contains(event.relatedTarget)
        ) {
          return;
        }
        els.filesDropzone.classList.remove("is-dragover");
      });
    });

    els.filesDropzone.addEventListener("drop", (event) => {
      event.preventDefault();
      if (event.dataTransfer && event.dataTransfer.files.length) {
        addUploadedFiles(event.dataTransfer.files);
      }
    });

    // A file dropped outside the dropzone should not navigate the browser away.
    window.addEventListener("dragover", (event) => {
      const types = event.dataTransfer ? Array.from(event.dataTransfer.types) : [];
      if (types.includes("Files")) event.preventDefault();
    });
    window.addEventListener("drop", (event) => {
      if (event.dataTransfer && event.dataTransfer.files.length) {
        event.preventDefault();
      }
    });
  }

  /* ------------------------------------------------------------------------
   * Generated files ("made for you") - filled through the API
   * ---------------------------------------------------------------------- */

  /**
   * Turn one plain object into the UI's file shape.
   * Accepted input: { id?, name, content } where content is text/markdown.
   */
  function makeGeneratedFile(file) {
    state.generatedCounter += 1;
    const raw = file && typeof file === "object" ? file : {};
    return {
      id: raw.id ? String(raw.id) : `generated-${state.generatedCounter}`,
      name: raw.name ? String(raw.name) : `study file ${state.generatedCounter}`,
      content: typeof raw.content === "string"
        ? raw.content
        : String(raw.content ?? ""),
      source: "generated",
    };
  }

  function setGeneratedFiles(files) {
    const list = Array.isArray(files) ? files : [];
    state.generatedFiles = list.map((file) => makeGeneratedFile(file));
    syncGeneratedFiles();
    return state.generatedFiles.slice();
  }

  function addGeneratedFile(file) {
    if (!file || typeof file !== "object") return null;
    const item = makeGeneratedFile(file);
    state.generatedFiles.push(item);
    renderGeneratedFiles();
    updateActiveFileButtons();
    savePersistedState();
    return item;
  }

  // Redraw list after a bulk replace and keep the open file consistent.
  function syncGeneratedFiles() {
    renderGeneratedFiles();

    if (!state.openFileId) {
      updateActiveFileButtons();
      return;
    }

    const opened = findFile(state.openFileId);
    if (!opened) {
      // The open generated file was removed by setGeneratedFiles([]).
      state.openFileId = null;
      showEmptyDesk();
      updateActiveFileButtons();
    } else if (opened.source === "generated") {
      // Refresh the reader if the same file came back with new content.
      openFile(opened.id);
    } else {
      updateActiveFileButtons();
    }
  }

  /* ------------------------------------------------------------------------
   * File lists and active highlighting
   * ---------------------------------------------------------------------- */

  function getExtension(name) {
    const match = /\.([^.]+)$/.exec(name || "");
    return match ? match[1].toLowerCase() : "";
  }

  function removeUploadedFile(id) {
    const idx = state.uploadedFiles.findIndex((item) => item.id === id);
    if (idx === -1) return;
    const [removed] = state.uploadedFiles.splice(idx, 1);
    if (removed && removed.objectUrl) {
      URL.revokeObjectURL(removed.objectUrl);
    }
    if (state.openTabs.includes(id)) {
      closeTab(id);
    }
    renderUploadedFiles();
    updateActiveFileButtons();
    savePersistedState();
  }

  function removeGeneratedFile(id) {
    const idx = state.generatedFiles.findIndex((item) => item.id === id);
    if (idx === -1) return;
    state.generatedFiles.splice(idx, 1);
    if (state.openTabs.includes(id)) {
      closeTab(id);
    }
    renderGeneratedFiles();
    updateActiveFileButtons();
    savePersistedState();
  }

  function makeFileButton(item) {
    const li = document.createElement("li");
    li.className = "file-row";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "file-item";
    button.dataset.fileId = item.id;

    const badge = document.createElement("span");
    badge.className = "file-badge";
    badge.textContent = (getExtension(item.name) || "file").slice(0, 4).toUpperCase();

    const meta = document.createElement("span");
    meta.className = "file-meta";

    const name = document.createElement("span");
    name.className = "file-name";
    name.textContent = item.name;
    name.title = item.name;
    meta.append(name);

    if (item.source === "upload" && item.uploadedAt) {
      const date = document.createElement("span");
      date.className = "file-date";
      date.textContent = `uploaded ${item.uploadedAt}`;
      meta.append(date);
    }

    button.append(badge, meta);

    if (state.openFileId === item.id) {
      button.classList.add("is-active");
      button.setAttribute("aria-current", "true");
    }

    button.addEventListener("click", () => openFile(item.id));
    li.append(button);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "file-delete";
    del.setAttribute("aria-label", `Delete ${item.name}`);
    del.title = `Delete ${item.name}`;
    del.textContent = "\u00d7";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      if (item.source === "upload") {
        removeUploadedFile(item.id);
      } else {
        removeGeneratedFile(item.id);
      }
    });
    li.append(del);

    return li;
  }

  function renderUploadedFiles() {
    els.filesList.replaceChildren(...state.uploadedFiles.map(makeFileButton));
    const isEmpty = state.uploadedFiles.length === 0;
    els.filesEmpty.hidden = !isEmpty;
    els.filesList.hidden = isEmpty;
  }

  function renderGeneratedFiles() {
    els.generatedList.replaceChildren(...state.generatedFiles.map(makeFileButton));
    const isEmpty = state.generatedFiles.length === 0;
    els.generatedEmpty.hidden = !isEmpty;
    els.generatedList.hidden = isEmpty;
  }

  function updateActiveFileButtons() {
    document.querySelectorAll(".file-item").forEach((button) => {
      const isActive = button.dataset.fileId === state.openFileId;
      button.classList.toggle("is-active", isActive);
      if (isActive) {
        button.setAttribute("aria-current", "true");
      } else {
        button.removeAttribute("aria-current");
      }
    });
  }

  function findFile(id) {
    return (
      state.uploadedFiles.find((item) => item.id === id) ||
      state.generatedFiles.find((item) => item.id === id) ||
      null
    );
  }

  /* ------------------------------------------------------------------------
   * Middle desk: open-file reader
   * ---------------------------------------------------------------------- */

  function detectKind(file) {
    const type = (file.type || "").toLowerCase();
    const ext = getExtension(file.name);

    if (type.startsWith("image/")) return "image";
    if (type === "application/pdf" || ext === "pdf") return "pdf";
    if (type.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac"].includes(ext)) return "audio";
    if (type.startsWith("video/") || ["mp4", "webm", "mov", "mkv"].includes(ext)) return "video";
    if (["ppt", "pptx", "docx", "xlsx"].includes(ext)) return "office";
    if (
      type.startsWith("text/") ||
      TEXT_MIME_TYPES.has(type) ||
      TEXT_EXTENSIONS.has(ext)
    ) {
      return "text";
    }
    return "binary";
  }

  function appendDownloadLink(body, item) {
    const wrap = document.createElement("p");
    wrap.className = "open-file-note";
    const link = document.createElement("a");
    link.href = getObjectUrl(item);
    link.download = item.name;
    link.className = "upload-btn";
    link.style.display = "inline-block";
    link.style.textDecoration = "none";
    link.textContent = `download ${item.name}`;
    wrap.append(link);
    body.append(wrap);
  }

  const VERCEL_MAX_BYTES = 4.5 * 1024 * 1024;

  async function extractOfficeText(item) {
    if (typeof item.extractedText === "string") return item.extractedText;
    if (item.file && item.file.size > VERCEL_MAX_BYTES) {
      return "file is over 4.5 MB (Vercel upload limit). Please upload a smaller file or compress/export it.";
    }
    const form = new FormData();
    form.append("file", item.file);
    const res = await fetch("/api/extract", { method: "POST", body: form });
    if (res.status === 413) {
      return "file is over 4.5 MB (Vercel upload limit). Please upload a smaller file or compress/export it.";
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not extract file content.");
    item.extractedText = data.text || "";
    return item.extractedText;
  }

  /** Convert slides to a PDF on the server. Returns "" when that isn't available. */
  async function convertSlidesToPdf(item) {
    if (item.convertedPdfUrl) return item.convertedPdfUrl;
    if (!item.file || item.file.size > VERCEL_MAX_BYTES) return "";
    try {
      const form = new FormData();
      form.append("file", item.file);
      const res = await fetch("/api/convert-ppt", { method: "POST", body: form });
      if (!res.ok) return "";
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/pdf")) {
        item.convertedPdfUrl = URL.createObjectURL(await res.blob());
      } else {
        const data = await res.json();
        item.convertedPdfUrl = data.pdf_url || "";
      }
      return item.convertedPdfUrl;
    } catch {
      return "";
    }
  }

  const SLIDE_RENDERER_URL = "/vendor/pptx-renderer/pptx-renderer.js";
  let slideViewer = null;

  function closeSlideViewer() {
    if (!slideViewer) return;
    slideViewer.destroy();
    slideViewer = null;
  }

  /** Draw .pptx slides in the browser. Returns false if they can't be shown. */
  async function renderSlides(body, item, id) {
    let viewer = null;
    try {
      const { PptxViewer, RECOMMENDED_ZIP_LIMITS } = await import(SLIDE_RENDERER_URL);
      const buffer = await item.file.arrayBuffer();
      if (!isStillOpen(id, body)) return false;

      const slides = document.createElement("div");
      slides.className = "open-file-slides";
      body.replaceChildren(slides);

      viewer = new PptxViewer(slides, {
        scrollContainer: body,
        zipLimits: RECOMMENDED_ZIP_LIMITS,
        lazyMedia: true,
        lazySlides: true,
        externalMedia: "block",
        pdfjs: false,
      });
      await viewer.open(buffer, { renderMode: "list", listOptions: { windowed: true } });
      if (!isStillOpen(id, body)) {
        viewer.destroy();
        return false;
      }
      slideViewer = viewer;
      return true;
    } catch (error) {
      console.warn("Could not render slides:", error);
      if (viewer) viewer.destroy();
      return false;
    }
  }

  function getObjectUrl(item) {
    if (!item.objectUrl) {
      item.objectUrl = URL.createObjectURL(item.file);
    }
    return item.objectUrl;
  }

  const FILES_STORAGE_KEY = "taskademic_files_v1";

  function savePersistedState() {
    try {
      const payload = {
        generatedFiles: state.generatedFiles.map((f) => ({
          id: f.id,
          name: f.name,
          content: f.content,
          source: "generated",
        })),
        uploadedFiles: state.uploadedFiles
          .filter((f) => typeof f.cachedText === "string")
          .map((f) => ({
            id: f.id,
            name: f.name,
            uploadedAt: f.uploadedAt,
            cachedText: f.cachedText,
            mimeType: (f.file && f.file.type) || "text/plain",
          })),
        openTabs: state.openTabs.slice(),
        openFileId: state.openFileId,
        uploadCounter: state.uploadCounter,
        generatedCounter: state.generatedCounter,
      };
      localStorage.setItem(FILES_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / storage errors.
    }
  }

  function loadPersistedState() {
    try {
      const raw = localStorage.getItem(FILES_STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;
      state.uploadCounter = Number(data.uploadCounter) || 0;
      state.generatedCounter = Number(data.generatedCounter) || 0;
      if (Array.isArray(data.generatedFiles)) {
        state.generatedFiles = data.generatedFiles.map((f) => ({
          id: String(f.id),
          name: String(f.name),
          content: String(f.content ?? ""),
          source: "generated",
        }));
      }
      if (Array.isArray(data.uploadedFiles)) {
        state.uploadedFiles = data.uploadedFiles.map((f) => ({
          id: String(f.id),
          name: String(f.name),
          file: new File([f.cachedText || ""], f.name, { type: f.mimeType || "text/plain" }),
          source: "upload",
          objectUrl: null,
          uploadedAt: f.uploadedAt || "",
          cachedText: f.cachedText || "",
        }));
      }
      if (Array.isArray(data.openTabs)) {
        state.openTabs = data.openTabs.filter((id) => Boolean(findFile(id)));
      }
      if (data.openFileId && findFile(data.openFileId)) {
        state.openFileId = data.openFileId;
      }
    } catch {
      // Ignore malformed saved state.
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatInlineMd(line) {
    return escapeHtml(line)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  }

  function renderMarkdown(body, text) {
    const container = document.createElement("div");
    container.className = "open-file-md";
    const src = String(text ?? "")
      .replace(/\r\n/g, "\n")
      .replace(/([^\n])\s+([•*-]\s+)/g, "$1\n$2")
      .replace(/([^\n])\s+(\d+\.\s+)/g, "$1\n$2");
    const blocks = src.split(/(```[\s\S]*?```)/g);

    blocks.forEach((block) => {
      if (block.startsWith("```") && block.endsWith("```")) {
        const code = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, "");
        const pre = document.createElement("pre");
        const codeEl = document.createElement("code");
        codeEl.textContent = code;
        pre.append(codeEl);
        container.append(pre);
        return;
      }

      const lines = block.split("\n");
      let listEl = null;
      lines.forEach((rawLine) => {
        const line = rawLine.trim();
        if (!line) {
          listEl = null;
          return;
        }
        const heading = /^(#{1,3})\s+(.*)$/.exec(line);
        if (heading) {
          listEl = null;
          const h = document.createElement(`h${heading[1].length}`);
          h.innerHTML = formatInlineMd(heading[2]);
          container.append(h);
          return;
        }
        const bullet = /^[-*•]\s+(.*)$/.exec(line);
        if (bullet) {
          if (!listEl || listEl.tagName !== "UL") {
            listEl = document.createElement("ul");
            container.append(listEl);
          }
          const li = document.createElement("li");
          li.innerHTML = formatInlineMd(bullet[1]);
          listEl.append(li);
          return;
        }
        const ordered = /^\d+\.\s+(.*)$/.exec(line);
        if (ordered) {
          if (!listEl || listEl.tagName !== "OL") {
            listEl = document.createElement("ol");
            container.append(listEl);
          }
          const li = document.createElement("li");
          li.innerHTML = formatInlineMd(ordered[1]);
          listEl.append(li);
          return;
        }
        listEl = null;
        const p = document.createElement("p");
        p.innerHTML = formatInlineMd(line);
        container.append(p);
      });
    });

    body.append(container);
  }

  function isMarkdownName(name) {
    const ext = getExtension(name);
    return ext === "md" || ext === "markdown";
  }

  function appendText(body, text, name = "") {
    if (isMarkdownName(name)) {
      renderMarkdown(body, text);
      return;
    }
    const pre = document.createElement("pre");
    pre.className = "open-file-text";
    const value = typeof text === "string" ? text : String(text ?? "");
    pre.textContent = value.length ? value : "(this file is empty)";
    body.append(pre);
  }

  function appendNote(body, message) {
    const note = document.createElement("p");
    note.className = "open-file-note";
    note.textContent = message;
    body.append(note);
  }

  function isStillOpen(id, body) {
    return state.openFileId === id && body.isConnected;
  }

  function showEmptyDesk() {
    closeSlideViewer();
    els.desk.classList.remove("has-file");
    els.desk.innerHTML = emptyDeskMarkup;
  }

  /**
   * Build the reader shell (header + close button + empty body) for a file.
   * Names are set with textContent, never innerHTML, so file names are safe.
   */
  function buildReader(item) {
    const article = document.createElement("article");
    article.className = "open-file";
    article.dataset.fileId = item.id;

    const head = document.createElement("header");
    head.className = "open-file-head";

    const info = document.createElement("div");
    const source = document.createElement("p");
    source.className = "open-file-source";
    source.textContent = item.source === "generated" ? "made for you" : "your files";

    const title = document.createElement("h2");
    title.className = "open-file-title";
    title.textContent = item.name;

    info.append(source, title);

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "open-file-close";
    closeButton.setAttribute("aria-label", "Close open file");
    closeButton.textContent = "\u00d7";
    closeButton.addEventListener("click", closeOpenFile);

    head.append(info, closeButton);

    const body = document.createElement("div");
    body.className = "open-file-body";

    article.append(head, body);
    return { article, body, closeButton };
  }

  /**
   * Show one uploaded or generated file in the middle desk.
   * Async only for uploaded text files (File.text()); generated content is
   * already a string. A stale read is ignored if another file was clicked.
   */
  async function openFile(id) {
    const item = findFile(id);
    if (!item) return;

    // A panel would cover the file on a phone (and part of it on desktop),
    // so slide it away when a file is chosen. Focus moves to the reader's
    // close button below so keyboard users stay in the new view.
    const cameFromPanel = Boolean(state.activePanel);
    if (cameFromPanel) closeActivePanel({ restoreFocus: false });

    state.openFileId = id;
    if (!state.openTabs.includes(id)) {
      state.openTabs.push(id);
    }
    updateActiveFileButtons();
    window.dispatchEvent(new CustomEvent("file:opened", { detail: { file: item } }));

    closeSlideViewer();
    const { article, body, closeButton } = buildReader(item);
    els.desk.classList.add("has-file");
    els.desk.replaceChildren(article, buildNotetabs());
    if (cameFromPanel) closeButton.focus({ preventScroll: true });

    // Generated files are always plain text/markdown content.
    if (item.source === "generated") {
      appendText(body, item.content, item.name);
      savePersistedState();
      return;
    }

    try {
      const kind = detectKind(item.file);

      if (kind === "text") {
        const text = await item.file.text();
        item.cachedText = text;
        if (!isStillOpen(id, body)) return;
        appendText(body, text, item.name);
        savePersistedState();
      } else if (kind === "office") {
        const ext = getExtension(item.name);
        const isPpt = ext === "ppt" || ext === "pptx";

        if (isPpt) {
          appendNote(body, "opening slides...");
          const pdfUrl = await convertSlidesToPdf(item);
          if (!isStillOpen(id, body)) return;
          if (pdfUrl) {
            body.replaceChildren();
            const frame = document.createElement("iframe");
            frame.className = "open-file-frame";
            frame.title = item.name;
            frame.src = pdfUrl;
            body.append(frame);
            appendDownloadLink(body, item);
            return;
          }
          if (ext === "pptx") {
            const shown = await renderSlides(body, item, id);
            if (!isStillOpen(id, body)) return;
            if (shown) {
              appendDownloadLink(body, item);
              return;
            }
          }
        }

        body.replaceChildren();
        appendNote(body, "extracting content...");
        const text = await extractOfficeText(item);
        if (!isStillOpen(id, body)) return;
        body.replaceChildren();
        appendText(body, text);
        appendDownloadLink(body, item);
      } else if (kind === "image") {
        const image = document.createElement("img");
        image.className = "open-file-image";
        image.alt = item.name;
        image.src = getObjectUrl(item);
        body.append(image);
      } else if (kind === "pdf") {
        const frame = document.createElement("iframe");
        frame.className = "open-file-frame";
        frame.title = item.name;
        frame.src = getObjectUrl(item);
        body.append(frame);
      } else if (kind === "audio") {
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.style.width = "100%";
        audio.src = getObjectUrl(item);
        body.append(audio);
      } else if (kind === "video") {
        const video = document.createElement("video");
        video.controls = true;
        video.style.width = "100%";
        video.style.borderRadius = "12px";
        video.src = getObjectUrl(item);
        body.append(video);
      } else {
        appendNote(body, "this file type cannot be previewed directly in the browser.");
        appendDownloadLink(body, item);
      }
    } catch {
      if (isStillOpen(id, body)) {
        appendNote(body, "this file could not be opened . . . check back soon");
      }
    }
  }

  function buildNotetabs() {
    const nav = document.createElement("nav");
    nav.className = "desk-notetabs";
    nav.setAttribute("aria-label", "Open file tabs");

    state.openTabs.forEach((tabId) => {
      const item = findFile(tabId);
      if (!item) return;

      const tab = document.createElement("div");
      tab.className = "desk-notetab" + (tabId === state.openFileId ? " is-active" : "");
      tab.title = item.name;
      tab.setAttribute("role", "button");
      tab.setAttribute("tabindex", "0");

      const name = document.createElement("span");
      name.className = "desk-notetab-name";
      name.textContent = item.name;

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "desk-notetab-close";
      closeBtn.setAttribute("aria-label", `Close ${item.name}`);
      closeBtn.textContent = "\u00d7";
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeTab(tabId);
      });

      tab.addEventListener("click", () => openFile(tabId));
      tab.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openFile(tabId);
        }
      });

      tab.append(name, closeBtn);
      nav.append(tab);
    });

    return nav;
  }

  function closeTab(id) {
    const idx = state.openTabs.indexOf(id);
    if (idx === -1) return;
    state.openTabs.splice(idx, 1);

    if (state.openFileId === id) {
      const nextId = state.openTabs[idx] || state.openTabs[idx - 1] || null;
      if (nextId) {
        openFile(nextId);
      } else {
        state.openFileId = null;
        updateActiveFileButtons();
        showEmptyDesk();
      }
    } else if (state.openFileId) {
      const existing = els.desk.querySelector(".desk-notetabs");
      if (existing) existing.replaceWith(buildNotetabs());
    }
  }

  function closeOpenFile() {
    if (state.openFileId) {
      closeTab(state.openFileId);
    } else {
      state.openFileId = null;
      state.openTabs = [];
      updateActiveFileButtons();
      showEmptyDesk();
    }
  }

  async function getActiveContext() {
    const opened = state.openFileId ? findFile(state.openFileId) : null;
    if (opened) {
      if (opened.source === "generated") {
        return { name: opened.name, text: opened.content || "" };
      }
      if (detectKind(opened.file) === "text") {
        return { name: opened.name, text: await opened.file.text() };
      }
      if (detectKind(opened.file) === "office") {
        try {
          return { name: opened.name, text: await extractOfficeText(opened) };
        } catch {
          return { name: opened.name, text: "" };
        }
      }
      if (detectKind(opened.file) === "pdf") {
        try {
          return { name: opened.name, text: await extractOfficeText(opened) };
        } catch {
          return { name: opened.name, text: "" };
        }
      }
      if (detectKind(opened.file) === "image") {
        return { name: opened.name, text: "" };
      }
    }
    for (let i = state.uploadedFiles.length - 1; i >= 0; i -= 1) {
      const item = state.uploadedFiles[i];
      const kind = detectKind(item.file);
      if (kind === "text") {
        return { name: item.name, text: await item.file.text() };
      }
      if (kind === "office" || kind === "pdf") {
        try {
          return { name: item.name, text: await extractOfficeText(item) };
        } catch {
          continue;
        }
      }
      if (kind === "image") {
        return { name: item.name, text: "" };
      }
    }
    if (state.generatedFiles.length) {
      const last = state.generatedFiles[state.generatedFiles.length - 1];
      return { name: last.name, text: last.content || "" };
    }
    return { name: "", text: "" };
  }

  /* ------------------------------------------------------------------------
   * Public integration API + startup
   * ---------------------------------------------------------------------- */

  function initPanels() {
    cacheElements();

    // This page needs the desk and both panels to exist before wiring up.
    if (!els.desk || !els.panelFiles || !els.panelRight) return;

    // Remember the original empty state before any file is opened.
    emptyDeskMarkup = els.desk.innerHTML;

    // Handles toggle their own panel; opening one closes the other.
    els.handleFiles.addEventListener("click", () => togglePanel("files"));
    els.handleRight.addEventListener("click", () => togglePanel("right"));

    // Close buttons (visible on narrow screens) and Escape close the panel.
    document.querySelectorAll(".panel-close").forEach((button) => {
      button.addEventListener("click", () => closeActivePanel());
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.activePanel) {
        closeActivePanel();
      }
    });

    initUpload();
    initRightTabs();

    // Restore saved files and open tabs from localStorage.
    loadPersistedState();
    renderUploadedFiles();
    renderGeneratedFiles();
    setRightTab("generated");
    syncPanels();
    if (state.openFileId && findFile(state.openFileId)) {
      openFile(state.openFileId);
    }

    // Small integration surface for the right panel and generated files.
    window.taskademic = window.taskademic || {};
    window.taskademic.panels = {
      open: openPanel,
      close: closeActivePanel,
      showTab: setRightTab,
      setGeneratedFiles,
      addGeneratedFile,
      openFile,
      closeFile: closeOpenFile,
      getUploadedFiles: () => state.uploadedFiles.slice(),
      getGeneratedFiles: () => state.generatedFiles.slice(),
      getActiveContext,
      isTextFile: (file) => Boolean(file) && detectKind(file) === "text",
      isReadableFile: (file) => Boolean(file) && ["text", "office", "pdf", "image"].includes(detectKind(file)),
      extractFileText: extractOfficeText,
    };
  }

  document.addEventListener("DOMContentLoaded", initPanels);
})();
