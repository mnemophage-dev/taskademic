/*
 * Connects the right-panel "assistant" tab, the "made for you" generated files
 * tab, and the left-panel file uploads to /api/lessons and /api/assistant.
 */

(function () {
  "use strict";

  const els = {};
  let busy = false;

  // Earlier questions and answers, sent along so the assistant can follow the chat.
  const MAX_HISTORY = 10;
  let chatHistory = [];

  function cacheElements() {
    els.messages = document.getElementById("assistant-messages");
    els.empty = document.getElementById("assistant-empty");
    els.form = document.getElementById("assistant-form");
    els.input = document.getElementById("assistant-input");
    els.send = document.getElementById("assistant-send");
    els.contextName = document.getElementById("assistant-context-name");
    els.generateBtn = document.getElementById("assistant-generate-btn");
  }

  function addMessage(text, kind = "bot") {
    if (!els.messages) return null;
    if (els.empty) els.empty.hidden = true;
    els.messages.hidden = false;

    const div = document.createElement("div");
    div.className = `assistant-msg is-${kind}`;
    div.textContent = text;
    els.messages.append(div);
    els.messages.scrollTop = els.messages.scrollHeight;
    return div;
  }

  function setBusy(nextBusy) {
    busy = nextBusy;
    if (els.send) els.send.disabled = nextBusy;
    if (els.input) els.input.disabled = nextBusy;
    if (els.generateBtn) els.generateBtn.disabled = nextBusy;
  }

  async function refreshContextLabel() {
    if (!els.contextName || !window.taskademic || !window.taskademic.panels) return;
    const ctx = await window.taskademic.panels.getActiveContext();
    els.contextName.textContent = ctx.name ? ctx.name : "no file selected";
    els.contextName.title = ctx.name || "";
  }

  async function generateLessonsFromNotes(notes, sourceName) {
    const panels = window.taskademic && window.taskademic.panels;
    if (!panels) return;

    const status = addMessage(`generating lessons from ${sourceName || "your notes"}...`, "status");
    setBusy(true);

    try {
      const res = await fetch("/api/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not generate lessons.");
      }

      const lessons = Array.isArray(data.lessons) ? data.lessons : [];
      if (!lessons.length) {
        throw new Error("No lessons were returned for these notes.");
      }

      lessons.forEach((lesson) => {
        const title = lesson.title || `Lesson ${lesson.id || ""}`.trim();
        const meta = `${lesson.minutes || 15} min · ${lesson.difficulty || "easy"}`;
        const content = `${title}\n${meta}\n\n${lesson.content || ""}`;
        panels.addGeneratedFile({
          name: `${title}.md`,
          content,
        });
      });

      if (status) status.textContent = `added ${lessons.length} study file${lessons.length === 1 ? "" : "s"} to "made for you"`;
      panels.open("right");
      panels.showTab("generated");
    } catch (err) {
      if (status) status.remove();
      addMessage(err.message || "Could not generate lessons right now.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function askAssistant(question) {
    const panels = window.taskademic && window.taskademic.panels;
    if (!panels) return;

    const ctx = await panels.getActiveContext();

    addMessage(question, "user");
    const thinking = addMessage("thinking...", "status");
    setBusy(true);

    try {
      const ctx = await panels.getActiveContext();
      const uploaded = panels.getUploadedFiles ? panels.getUploadedFiles() : [];
      const isVisualFile = (name) => /\.(pdf|png|jpe?g|webp|gif)$/i.test(name || "");
      const activeVisual = uploaded.find((item) => item && item.name === ctx.name && isVisualFile(item.name));

      let res;
      if (activeVisual) {
        const form = new FormData();
        form.append("file", activeVisual.file);
        form.append("question", question);
        form.append("history", JSON.stringify(chatHistory));
        res = await fetch("/api/assistant-file", { method: "POST", body: form });
      } else {
        res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lesson_text: ctx.text,
            question,
            history: chatHistory,
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not reach the assistant.");
      }
      if (thinking) thinking.remove();
      addMessage(data.answer || "I didn't get an answer back.", "bot");
      if (data.answer) {
        chatHistory.push({ role: "user", text: question }, { role: "bot", text: data.answer });
        chatHistory = chatHistory.slice(-MAX_HISTORY);
      }
    } catch (err) {
      if (thinking) thinking.remove();
      addMessage(err.message || "Something went wrong.", "error");
    } finally {
      setBusy(false);
      if (els.input) els.input.focus({ preventScroll: true });
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    if (busy || !els.input) return;
    const prompt = els.input.value.trim();
    if (!prompt) return;
    els.input.value = "";
    askAssistant(prompt);
  }

  async function handleGenerateClick() {
    if (busy || !window.taskademic || !window.taskademic.panels) return;
    const panels = window.taskademic.panels;
    const ctx = await panels.getActiveContext();
    const uploaded = panels.getUploadedFiles ? panels.getUploadedFiles() : [];
    const activeUpload = uploaded.find((item) => item && item.name === ctx.name) || uploaded[uploaded.length - 1];

    if (activeUpload && /\.(pdf|png|jpe?g|webp|gif)$/i.test(activeUpload.name)) {
      const status = addMessage(`visually analyzing ${activeUpload.name} to make lessons...`, "status");
      setBusy(true);
      try {
        const form = new FormData();
        form.append("file", activeUpload.file);
        const res = await fetch("/api/lessons-file", { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not generate lessons from this file.");
        const lessons = Array.isArray(data.lessons) ? data.lessons : [];
        if (!lessons.length) throw new Error("No lessons were returned for this file.");
        lessons.forEach((lesson) => {
          const title = lesson.title || `Lesson ${lesson.id || ""}`.trim();
          const meta = `${lesson.minutes || 15} min · ${lesson.difficulty || "easy"}`;
          panels.addGeneratedFile({ name: `${title}.md`, content: `${title}\n${meta}\n\n${lesson.content || ""}` });
        });
        if (status) status.textContent = `added ${lessons.length} study file${lessons.length === 1 ? "" : "s"} to "made for you"`;
        panels.open("right");
        panels.showTab("generated");
      } catch (err) {
        if (status) status.remove();
        addMessage(err.message || "Could not generate lessons right now.", "error");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!ctx.text || !ctx.text.trim()) {
      addMessage("Upload or open any file first so I can turn it into study lessons.", "error");
      return;
    }
    await generateLessonsFromNotes(ctx.text, ctx.name);
  }

  async function handleFilesUploaded(event) {
    const panels = window.taskademic && window.taskademic.panels;
    if (!panels) return;
    const files = (event.detail && event.detail.files) || [];
    await refreshContextLabel();

    const firstReadable = files.find((item) =>
      item && (panels.isReadableFile ? panels.isReadableFile(item.file) : panels.isTextFile(item.file))
    );
    if (!firstReadable) return;

    try {
      if (/\.(pdf|png|jpe?g|webp|gif)$/i.test(firstReadable.name || "")) {
        addMessage(`Ready to visually analyze ${firstReadable.name} — ask me anything or click "make lessons"!`, "status");
        return;
      }
      const text = panels.isTextFile(firstReadable.file)
        ? await firstReadable.file.text()
        : await panels.extractFileText(firstReadable);
      if (text && text.trim()) {
        await generateLessonsFromNotes(text, firstReadable.name);
      }
    } catch {
      addMessage(`Uploaded ${firstReadable.name}. You can still open it in the desk.`, "status");
    }
  }

  function initAssistant() {
    cacheElements();
    if (!els.form || !els.messages) return;

    els.form.addEventListener("submit", handleFormSubmit);
    if (els.generateBtn) {
      els.generateBtn.addEventListener("click", handleGenerateClick);
    }

    window.addEventListener("files:uploaded", handleFilesUploaded);
    window.addEventListener("file:opened", refreshContextLabel);
    refreshContextLabel();
  }

  document.addEventListener("DOMContentLoaded", initAssistant);
})();
