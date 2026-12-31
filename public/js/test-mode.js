/*
 * Test mode tool window (#test-window).
 * The popover asks what kind of test to generate (multiple choice, short
 * answer, long answer + question count + study material). Once generated,
 * the test itself is shown in the main desk (#desk).
 * Uses the same AI backend as the rest of taskademic via POST /api/test.
 */

(function () {
  "use strict";

  const MODE_META = {
    mcq: {
      label: "multiple choice",
      hint: "4 options per question with strictly 1 correct answer.",
    },
    short: {
      label: "short answer",
      hint: "Concise questions answerable in a term, phrase, or 1 short sentence.",
    },
    long: {
      label: "long answer",
      hint: "Detailed questions requiring explanation, analysis, or step-by-step reasoning.",
    },
  };

  const state = {
    mode: "mcq",
    count: 5,
    notes: "",
    sourceName: "",
    activeFile: null,
    questions: [],
    inDesk: false,
    selectedMcq: {}, // qId -> optionIndex
    checkedMcq: false,
    textAnswers: {}, // qId -> student typed string
    graded: null, // { results, total_score, max_score, percentage }
    grading: false,
    revealedText: {}, // qId -> boolean
    busy: false,
    error: "",
  };

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  function resetTestState() {
    state.questions = [];
    state.inDesk = false;
    state.selectedMcq = {};
    state.checkedMcq = false;
    state.textAnswers = {};
    state.graded = null;
    state.grading = false;
    state.revealedText = {};
    state.error = "";
  }

  function closeTestInDesk() {
    resetTestState();
    const panels = window.taskademic && window.taskademic.panels;
    if (panels && typeof panels.closeFile === "function") {
      panels.closeFile();
    }
  }

  async function loadActiveContextNotes() {
    if (!window.taskademic || !window.taskademic.panels) return;
    try {
      const panels = window.taskademic.panels;
      const ctx = await panels.getActiveContext();
      if (ctx) {
        state.sourceName = ctx.name || "";
        const extracted = ctx.text || "";
        if (extracted.trim()) {
          state.notes = extracted;
        }
        const uploaded =
          typeof panels.getUploadedFiles === "function"
            ? panels.getUploadedFiles()
            : [];
        const match =
          uploaded.find((f) => f && f.name === ctx.name) ||
          (uploaded.length ? uploaded[uploaded.length - 1] : null);
        state.activeFile = match && match.file ? match.file : match || null;
      }
    } catch {}
  }

  function renderSetup(body) {
    if (!body) return;
    const meta = MODE_META[state.mode];
    body.innerHTML = `
      <div class="test-wrap">
        <div class="test-card">
          <div class="test-mode-grid" role="tablist" aria-label="Test mode">
            ${Object.entries(MODE_META)
              .map(
                ([key, info]) => `
                  <button class="test-mode-btn${state.mode === key ? " is-active" : ""}"
                          type="button" data-test-mode="${key}" role="tab"
                          aria-selected="${state.mode === key}">${info.label}</button>
                `
              )
              .join("")}
          </div>
          <p class="test-hint">${meta.hint}</p>

          <div class="test-field">
            <label for="test-count">number of questions</label>
            <select id="test-count">
              <option value="3"${state.count === 3 ? " selected" : ""}>3 questions</option>
              <option value="5"${state.count === 5 ? " selected" : ""}>5 questions</option>
              <option value="8"${state.count === 8 ? " selected" : ""}>8 questions</option>
            </select>
          </div>

          <div class="test-field">
            <div class="test-context-row">
              <label for="test-notes">study material</label>
              <span>${state.sourceName ? escapeHtml(state.sourceName) : "paste notes below"}</span>
            </div>
            ${
              state.activeFile
                ? `<div class="test-file-chip">
                    <span class="test-file-chip-name">${escapeHtml(state.sourceName || state.activeFile.name)}</span>
                    <span class="test-file-chip-tag">ready for AI</span>
                  </div>`
                : ""
            }
            <textarea id="test-notes" rows="${state.activeFile ? 3 : 6}" placeholder="${state.activeFile ? "optional: add extra instructions or notes..." : "paste your notes or open a file from the left/right panel..."}">${escapeHtml(state.notes)}</textarea>
          </div>

          ${state.error ? `<p class="test-error" role="alert">${escapeHtml(state.error)}</p>` : ""}
          ${state.busy ? `<p class="test-status">generating ${meta.label} questions...</p>` : ""}

          <button class="test-primary-btn" type="button" id="test-generate-btn"${state.busy ? " disabled" : ""}>
            ${state.busy ? "generating..." : `generate ${meta.label} test`}
          </button>
        </div>
      </div>
    `;

    body.querySelectorAll("[data-test-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.testMode;
        state.error = "";
        renderSetup(body);
      });
    });

    const countEl = body.querySelector("#test-count");
    if (countEl) {
      countEl.addEventListener("change", () => {
        state.count = Number(countEl.value) || 5;
      });
    }

    const notesEl = body.querySelector("#test-notes");
    if (notesEl) {
      notesEl.addEventListener("input", () => {
        state.notes = notesEl.value;
      });
    }

    const genBtn = body.querySelector("#test-generate-btn");
    if (genBtn) {
      genBtn.addEventListener("click", () => generateTest(body));
    }
  }

  function buildDeskShell() {
    const desk = document.getElementById("desk");
    if (!desk) return null;
    const meta = MODE_META[state.mode];
    desk.classList.add("has-file");
    desk.innerHTML = `
      <article class="open-file" aria-label="Test mode">
        <header class="open-file-head">
          <div>
            <p class="open-file-source">test mode &middot; ${meta.label}</p>
            <h2 class="open-file-title">practice test</h2>
          </div>
          <button class="open-file-close" type="button" id="test-close-desk" aria-label="Close test">&times;</button>
        </header>
        <div class="open-file-body">
          <div class="test-wrap" id="test-desk-content"></div>
        </div>
      </article>
    `;
    const closeBtn = desk.querySelector("#test-close-desk");
    if (closeBtn) {
      closeBtn.addEventListener("click", closeTestInDesk);
    }
    return desk.querySelector("#test-desk-content");
  }

  function renderQuestions(body) {
    if (!body) return;
    const meta = MODE_META[state.mode];
    const isMcq = state.mode === "mcq";

    let scoreText = "";
    if (isMcq && state.checkedMcq) {
      const correct = state.questions.filter(
        (q) => state.selectedMcq[q.id] === q.correct_index
      ).length;
      const pct = Math.round((correct / state.questions.length) * 100);
      scoreText = `<p class="test-score">score: ${correct} / ${state.questions.length} (${pct}%)</p>`;
    } else if (!isMcq && state.graded) {
      scoreText = `<p class="test-score">score: ${state.graded.total_score} / ${state.graded.max_score} (${state.graded.percentage}%)</p>`;
    }

    const cards = state.questions
      .map((q) => {
        if (isMcq) {
          const picked = state.selectedMcq[q.id];
          const optionsHtml = q.options
            .map((opt, idx) => {
              const classes = ["test-option"];
              if (!state.checkedMcq && picked === idx) classes.push("is-selected");
              if (state.checkedMcq) {
                if (idx === q.correct_index) classes.push("is-correct");
                else if (picked === idx) classes.push("is-wrong");
              }
              return `
                <button class="${classes.join(" ")}" type="button"
                        data-mcq-q="${q.id}" data-mcq-opt="${idx}"
                        ${state.checkedMcq ? "disabled" : ""}>
                  <strong>${String.fromCharCode(65 + idx)}.</strong> ${escapeHtml(opt)}
                </button>
              `;
            })
            .join("");

          const explanation = state.checkedMcq
            ? `<div class="test-feedback"><strong>answer: ${String.fromCharCode(65 + q.correct_index)}</strong> — ${escapeHtml(q.explanation || "")}</div>`
            : "";

          return `
            <article class="test-q-card">
              <p class="test-q-text">${q.id}. ${escapeHtml(q.question)}</p>
              <div class="test-options">${optionsHtml}</div>
              ${explanation}
            </article>
          `;
        }

        const revealed = Boolean(state.revealedText[q.id]);
        const rows = state.mode === "short" ? 2 : 5;
        const placeholder =
          state.mode === "short"
            ? "write a short answer (term, phrase, or 1 sentence)..."
            : "write a detailed long answer...";
        const points = Array.isArray(q.key_points) && q.key_points.length
          ? `<ul class="test-keypoints">${q.key_points.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`
          : "";
        const gradeItem =
          state.graded && Array.isArray(state.graded.results)
            ? state.graded.results.find((r) => Number(r.id) === Number(q.id))
            : null;
        const answerVal = state.textAnswers[q.id] || "";

        const gradeFeedback = gradeItem
          ? `<div class="test-feedback">
              <strong>${gradeItem.is_correct ? "correct" : "needs work"} · ${gradeItem.score}/10</strong> — ${escapeHtml(gradeItem.feedback || "")}
              ${!gradeItem.is_correct && gradeItem.correct_answer ? `<div style="margin-top:6px;"><strong>right answer:</strong> ${escapeHtml(gradeItem.correct_answer)}</div>` : ""}
            </div>`
          : "";

        return `
          <article class="test-q-card">
            <p class="test-q-text">${q.id}. ${escapeHtml(q.question)}</p>
            <textarea class="test-answer-box" rows="${rows}" data-text-q="${q.id}" placeholder="${placeholder}" ${state.graded ? "disabled" : ""}>${escapeHtml(answerVal)}</textarea>
            ${gradeFeedback}
            ${
              state.graded
                ? `<div>
                    <button class="test-secondary-btn" type="button" data-toggle-answer="${q.id}">
                      ${revealed ? "hide sample answer" : "show sample answer"}
                    </button>
                  </div>`
                : ""
            }
            ${
              state.graded && revealed
                ? `<div class="test-feedback"><strong>sample answer:</strong> ${escapeHtml(q.sample_answer || "")}${points}</div>`
                : ""
            }
          </article>
        `;
      })
      .join("");

    body.innerHTML = `
      <div class="test-results-head">
        <span class="test-mode-badge">${meta.label}</span>
        <button class="test-secondary-btn" type="button" id="test-back-btn">new test</button>
      </div>
      ${scoreText}
      ${state.error ? `<p class="test-error" role="alert">${escapeHtml(state.error)}</p>` : ""}
      ${state.grading ? `<p class="test-status">analyzing your answers...</p>` : ""}
      <div class="test-question-list">${cards}</div>
      ${
        isMcq && !state.checkedMcq
          ? `<button class="test-primary-btn" type="button" id="test-check-btn">check answers</button>`
          : !isMcq && !state.graded
            ? `<button class="test-primary-btn" type="button" id="test-grade-btn"${state.grading ? " disabled" : ""}>${state.grading ? "grading..." : "submit & grade test"}</button>`
            : ""
      }
    `;

    const backBtn = body.querySelector("#test-back-btn");
    if (backBtn) {
      backBtn.addEventListener("click", () => openSetupInPopover());
    }

    body.querySelectorAll("[data-text-q]").forEach((ta) => {
      ta.addEventListener("input", () => {
        state.textAnswers[Number(ta.dataset.textQ)] = ta.value;
      });
    });

    const gradeBtn = body.querySelector("#test-grade-btn");
    if (gradeBtn) {
      gradeBtn.addEventListener("click", () => gradeCurrentTest(body));
    }

    body.querySelectorAll("[data-mcq-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qId = Number(btn.dataset.mcqQ);
        const optIdx = Number(btn.dataset.mcqOpt);
        state.selectedMcq[qId] = optIdx;
        renderQuestions(body);
      });
    });

    const checkBtn = body.querySelector("#test-check-btn");
    if (checkBtn) {
      checkBtn.addEventListener("click", () => {
        state.checkedMcq = true;
        renderQuestions(body);
      });
    }

    body.querySelectorAll("[data-toggle-answer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qId = Number(btn.dataset.toggleAnswer);
        state.revealedText[qId] = !state.revealedText[qId];
        renderQuestions(body);
      });
    });
  }

  async function gradeCurrentTest(body) {
    // Remember which test this is, so a late grade can't land on a newer test.
    const gradedQuestions = state.questions;
    const isOldTest = () => state.questions !== gradedQuestions;

    state.grading = true;
    state.error = "";
    renderQuestions(body);

    const items = state.questions.map((q) => ({
      id: q.id,
      question: q.question,
      sample_answer: q.sample_answer || "",
      key_points: q.key_points || [],
      student_answer: state.textAnswers[q.id] || "",
    }));

    try {
      const res = await fetch("/api/test/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: state.mode, items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not grade test.");
      }
      if (isOldTest()) return;
      state.graded = data;
    } catch (err) {
      if (isOldTest()) return;
      state.error = err.message || "Failed to grade test.";
    } finally {
      if (isOldTest()) return;
      state.grading = false;
      renderQuestions(body);
    }
  }

  function openSetupInPopover() {
    resetTestState();
    state.error = "";
    const windows = window.taskademic && window.taskademic.windows;
    const desk = document.getElementById("desk");
    if (desk) {
      const panels = window.taskademic && window.taskademic.panels;
      if (panels && typeof panels.closeFile === "function") {
        panels.closeFile();
      }
    }
    if (windows) {
      windows.open("test-window");
    }
  }

  async function generateTest(body) {
    const notes = state.notes.trim();
    if (!notes && !state.activeFile) {
      state.error = "Paste your study notes or open a file first.";
      renderSetup(body);
      return;
    }

    state.busy = true;
    state.error = "";
    renderSetup(body);

    try {
      let res;
      if (!notes && state.activeFile) {
        const formData = new FormData();
        formData.append("file", state.activeFile);
        formData.append("mode", state.mode);
        formData.append("count", String(state.count));
        res = await fetch("/api/test-file", {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch("/api/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            notes,
            mode: state.mode,
            count: state.count,
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not generate test.");
      }
      const questions = Array.isArray(data.questions) ? data.questions : [];
      if (!questions.length) {
        throw new Error("No questions were returned. Try again.");
      }
      state.questions = questions;
      state.selectedMcq = {};
      state.checkedMcq = false;
      state.revealedText = {};
      state.busy = false;

      // Show the test itself in the main desk and tuck the popover away.
      const windows = window.taskademic && window.taskademic.windows;
      if (windows) windows.close("test-window");
      const deskBody = buildDeskShell();
      state.inDesk = Boolean(deskBody);
      renderQuestions(deskBody);
    } catch (err) {
      state.error = err.message || "Failed to generate test.";
      state.busy = false;
      renderSetup(body);
    }
  }

  function initTestWindow() {
    const windows = window.taskademic && window.taskademic.windows;
    const body = document.getElementById("test-window-body");
    if (!windows || !body) return;

    windows.register({
      id: "test-window",
      triggerId: "btn-test",
      onOpen: async () => {
        await loadActiveContextNotes();
        renderSetup(body);
      },
    });
  }

  document.addEventListener("DOMContentLoaded", initTestWindow);
})();
