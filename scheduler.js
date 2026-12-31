import {
  listenToAuth,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
  loadCloudState,
  saveCloudState
} from "./firebase.js";
import { renderProgressChartsHTML } from "./charts.js";

const STORAGE_KEY = "finals_scheduler_v2";

const DEFAULT_DAYS = [
  { date: "2026-12-25", label: "Fri, Dec 25", tag: "DL Focus + KRR/PCA", slots: [
    { index: 0, name: "Block 1", time: "2:00 – 4:30 PM" },
    { index: 1, name: "Block 2", time: "6:00 – 8:30 PM" },
    { index: 2, name: "Block 3", time: "10:00 PM – 12:30 AM" }
  ]},
  { date: "2026-12-26", label: "Sat, Dec 26", tag: "DL Final Prep", slots: [
    { index: 3, name: "Block 1", time: "2:00 – 4:30 PM" },
    { index: 4, name: "Block 2", time: "6:00 – 8:30 PM" },
    { index: 5, name: "Block 3", time: "9:30 – 11:00 PM (Sleep Early)" }
  ]},
  { date: "2026-12-27", label: "Sun, Dec 27", tag: "DL EXAM DAY", examCourse: "DL", slots: [
    { index: 6, name: "Block 3", time: "10:00 PM – 12:00 AM" }
  ]},
  { date: "2026-12-28", label: "Mon, Dec 28", tag: "KRR Final Prep + PCA", slots: [
    { index: 7, name: "Block 1", time: "2:00 – 4:30 PM" },
    { index: 8, name: "Block 2", time: "6:00 – 8:30 PM" },
    { index: 9, name: "Block 3", time: "9:30 – 11:00 PM (Sleep Early)" }
  ]},
  { date: "2026-12-29", label: "Tue, Dec 29", tag: "KRR EXAM DAY", examCourse: "KRR", slots: [
    { index: 10, name: "Block 3", time: "10:00 PM – 12:00 AM" }
  ]},
  { date: "2026-12-30", label: "Wed, Dec 30", tag: "PCA Final Prep", slots: [
    { index: 11, name: "Block 1", time: "2:00 – 4:30 PM" },
    { index: 12, name: "Block 2", time: "6:00 – 8:30 PM" },
    { index: 13, name: "Block 3", time: "9:30 – 11:00 PM (Sleep Early)" }
  ]},
  { date: "2026-12-31", label: "Thu, Dec 31", tag: "PCA EXAM DAY", examCourse: "PCA", slots: [] }
];

function createDefaultState() {
  return {
    courses: [
      { code: "DL", name: "Deep Learning", examDate: "2026-12-27" },
      { code: "KRR", name: "Knowledge Rep. & Reasoning", examDate: "2026-12-29" },
      { code: "PCA", name: "Parallel Computer Arch.", examDate: "2026-12-31" }
    ],
    chapters: [
      { id: "c1", num: "10", title: "Autoencoders & Generative Models", course: "DL", type: "new", slotIndex: 2, done: false },
      { id: "c2", num: "1–3", title: "Foundations & Backpropagation", course: "DL", type: "revision", slotIndex: 3, done: false },
      { id: "c3", num: "4–6", title: "Loss Functions, Activation & Training", course: "DL", type: "revision", slotIndex: 4, done: false },
      { id: "c4", num: "", title: "Past Papers & Weak Spots Recap", course: "DL", type: "practice", slotIndex: 5, done: false },
      { id: "c5", num: "1–3", title: "Intro, Propositional & FOL", course: "KRR", type: "revision", slotIndex: 7, done: false },
      { id: "c6", num: "4–5", title: "Resolution, Unification & DL", course: "KRR", type: "revision", slotIndex: 8, done: false },
      { id: "c7", num: "", title: "Drills: Proofs, ANFIS & Sit. Calc.", course: "KRR", type: "practice", slotIndex: 9, done: false },
      { id: "c8", num: "2–3", title: "Multi-Core & Parallel Intro", course: "PCA", type: "revision", slotIndex: 10, done: false },
      { id: "c9", num: "5–6", title: "Pthreads & OpenMP", course: "PCA", type: "revision", slotIndex: 11, done: false },
      { id: "c10", num: "", title: "Heavy Drills: OpenMP & Amdahl's Law", course: "PCA", type: "practice", slotIndex: 12, done: false }
    ],
    missedSlots: [],
    finishedExams: [],
    lastCourse: "DL"
  };
}

let state = loadLocalState();
let undoStack = [];
let currentUser = null;
let currentView = "schedule";
let archiveSubTab = "chapters";
let authMode = "signin";
let editingChapterId = null;
let selectedStudyType = "new";
let swapState = null;
let collapsedCourses = new Set();

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : createDefaultState();
  } catch {
    return createDefaultState();
  }
}

function pushUndo() {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 25) undoStack.shift();
  document.getElementById("undo-btn").disabled = undoStack.length === 0;
}

async function persistState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (currentUser) {
    setSyncStatus("saving", "Saving...");
    try {
      await saveCloudState(currentUser.uid, state);
      setSyncStatus("synced", "Account");
    } catch {
      setSyncStatus("offline", "Sync Error");
    }
  }
}

function setSyncStatus(dotClass, text) {
  const dot = document.getElementById("sync-dot");
  const label = document.getElementById("account-btn-text");
  dot.className = `sync-dot ${dotClass}`;
  label.textContent = text;
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add("hidden"), 2500);
}

function formatChapterName(ch) {
  return ch.num ? `Ch. ${ch.num}: ${ch.title}` : ch.title;
}

function formatShortExamDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function shiftIsoDate(dateStr, deltaDays) {
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function makeDynamicSlots(dateStr) {
  const base = Number(dateStr.replace(/-/g, "")) * 10;
  return [
    { index: base + 1, name: "Block 1", time: "2:00 – 4:30 PM" },
    { index: base + 2, name: "Block 2", time: "6:00 – 8:30 PM" },
    { index: base + 3, name: "Block 3", time: "10:00 PM – 12:30 AM" }
  ];
}

function getScheduleDaysWithCourses() {
  const dayMap = new Map();
  DEFAULT_DAYS.forEach(d => {
    dayMap.set(d.date, { ...d, slots: [...d.slots] });
  });

  state.courses.forEach(course => {
    if (!course.examDate) return;

    if (!dayMap.has(course.examDate)) {
      dayMap.set(course.examDate, {
        date: course.examDate,
        label: formatShortExamDate(course.examDate),
        tag: `${course.code} EXAM DAY`,
        slots: []
      });
    }

    // Generate up to 3 prep days before custom exams outside DEFAULT_DAYS
    const isDefaultExam = DEFAULT_DAYS.some(d => d.date === course.examDate);
    if (!isDefaultExam && !isExamDone(course.code)) {
      for (let offset = -3; offset <= -1; offset++) {
        const prepDate = shiftIsoDate(course.examDate, offset);
        if (!dayMap.has(prepDate)) {
          dayMap.set(prepDate, {
            date: prepDate,
            label: formatShortExamDate(prepDate),
            tag: `${course.code} Prep`,
            slots: makeDynamicSlots(prepDate)
          });
        }
      }
    }
  });

  return Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function getSlotMeta(slotIndex) {
  for (const d of getScheduleDaysWithCourses()) {
    for (const s of d.slots) {
      if (s.index === Number(slotIndex)) return { ...s, date: d.date, dayLabel: d.label };
    }
  }
  return null;
}

function isBlockDone(slotIndex) {
  const items = state.chapters.filter(c => Number(c.slotIndex) === Number(slotIndex));
  return items.length > 0 && items.every(c => c.done);
}

function getFinishedExams() {
  return Array.isArray(state.finishedExams) ? state.finishedExams : [];
}

function isExamDone(courseCode) {
  return getFinishedExams().includes(courseCode);
}

function getValidSlotsForCourse(courseCode) {
  const course = state.courses.find(c => c.code === courseCode);
  const examDate = course ? course.examDate : "2026-12-31";
  const allDays = getScheduleDaysWithCourses();
  const valid = [];

  for (const d of allDays) {
    if (d.date < examDate) {
      for (const s of d.slots) {
        if (!state.missedSlots.includes(s.index) && !isBlockDone(s.index)) {
          valid.push(s.index);
        }
      }
    }
  }

  return valid;
}

function runRebalance() {
  pushUndo();
  const typeWeight = { new: 1.5, revision: 1.1, practice: 1.2 };
  const allDays = getScheduleDaysWithCourses();
  const slotLoad = {};
  allDays.forEach(d => d.slots.forEach(s => { slotLoad[s.index] = 0; }));

  state.chapters.filter(c => c.done).forEach(c => {
    slotLoad[c.slotIndex] = (slotLoad[c.slotIndex] || 0) + (typeWeight[c.type] || 1);
  });

  const sortedCourses = [...state.courses].sort((a, b) => a.examDate.localeCompare(b.examDate));

  for (const course of sortedCourses) {
    const validSlots = getValidSlotsForCourse(course.code);
    if (!validSlots.length) continue;

    const pending = state.chapters
      .filter(c => !c.done && c.course === course.code)
      .sort((a, b) => {
        const order = { new: 0, revision: 1, practice: 2 };
        return (order[a.type] ?? 1) - (order[b.type] ?? 1);
      });

    for (const ch of pending) {
      let bestSlot = validSlots[0];
      let minLoad = Infinity;
      for (const sIdx of validSlots) {
        const load = slotLoad[sIdx] || 0;
        if (load < minLoad) {
          minLoad = load;
          bestSlot = sIdx;
        }
      }
      ch.slotIndex = bestSlot;
      slotLoad[bestSlot] = (slotLoad[bestSlot] || 0) + (typeWeight[ch.type] || 1);
    }
  }

  persistState();
  renderAll();
  showToast("Schedule rebalanced (completed blocks untouched)");
}

function renderAll() {
  renderHeaderProgress();
  renderSwapBanner();
  renderScheduleView();
  renderChecklistView();
  renderArchiveView();
}

function getCourseThemeClass(code) {
  if (code === "DL") return "subj-dl";
  if (code === "KRR") return "subj-krr";
  if (code === "PCA") return "subj-pca";
  return "subj-custom";
}

function renderHeaderProgress() {
  const total = state.chapters.length;
  const done = state.chapters.filter(c => c.done).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  document.getElementById("header-progress-text").textContent = `Progress (${pct}%)`;

  const container = document.getElementById("progress-cards");
  if (!container) return;

  container.innerHTML = state.courses.map(course => {
    const list = state.chapters.filter(c => c.course === course.code);
    const cDone = list.filter(c => c.done).length;
    const cPct = list.length ? Math.round((cDone / list.length) * 100) : 0;
    const themeClass = getCourseThemeClass(course.code);
    const examLabel = formatShortExamDate(course.examDate);

    return `
      <div class="progress-card ${themeClass}">
        <div class="progress-card-top">
          <div class="progress-card-title">
            <span class="subject-dot"></span>
            <span>${course.name}</span>
          </div>
          <span class="progress-card-pct">${cPct}%</span>
        </div>
        <div class="progress-card-meta">
          <span>${cDone}/${list.length} chapters</span>
          <span>Exam: ${examLabel}</span>
        </div>
        <div class="prog-bar"><div class="prog-fill" style="width:${cPct}%"></div></div>
      </div>`;
  }).join("");
}

function renderSwapBanner() {
  const banner = document.getElementById("swap-banner");
  const msg = document.getElementById("swap-banner-msg");
  if (!swapState) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
  if (swapState.mode === "chapter") {
    const ch = state.chapters.find(c => String(c.id) === String(swapState.id));
    msg.innerHTML = `Moving <strong>${ch ? formatChapterName(ch) : ""}</strong> — tap <strong>Swap Here</strong> on any chapter or <strong>+ Move Here</strong> on any block.`;
  } else {
    const meta = getSlotMeta(swapState.id);
    msg.innerHTML = `Swapping entire <strong>${meta ? `${meta.dayLabel} ${meta.name}` : "Block"}</strong> — tap <strong>Swap Block Here</strong> on another block.`;
  }
}

function renderScheduleView() {
  const container = document.getElementById("view-schedule");
  let html = "";

  const allDays = getScheduleDaysWithCourses();

  for (const day of allDays) {
    const visibleSlots = day.slots.filter(s => !state.missedSlots.includes(s.index) && !isBlockDone(s.index));
    const dayExams = state.courses.filter(c => c.examDate === day.date && !isExamDone(c.code));
    if (!visibleSlots.length && !dayExams.length) continue;

    html += `<div class="day-card">
      <div class="day-header">
        <span class="day-title">${day.label}</span>
        <span class="day-tag">${day.tag}</span>
      </div>
      <div class="blocks-grid">`;

    for (const c of dayExams) {
      html += `
        <div class="block-card exam-card">
          <div class="block-top"><span class="block-name">EXAM</span><span class="course-pill ${c.code}">Good Luck!</span></div>
          <div><strong>${c.name} Final</strong></div>
          <div class="block-footer" style="margin-top:auto;">
            <button class="btn btn-emerald btn-sm" onclick="markExamDone('${c.code}')">Mark Exam Done</button>
            <button class="btn btn-danger-soft btn-sm" onclick="deleteCourse('${c.code}')">Delete</button>
          </div>
        </div>`;
    }

    for (const slot of visibleSlots) {
      const items = state.chapters.filter(c => Number(c.slotIndex) === Number(slot.index));
      const isSelectedBlock = swapState && swapState.mode === "block" && Number(swapState.id) === Number(slot.index);

      let topAction = `<button class="icon-btn" title="Swap whole block" onclick="startBlockSwap(${slot.index})">⇄</button>`;
      if (swapState && swapState.mode === "chapter") {
        topAction = `<button class="btn btn-amber btn-sm" onclick="moveChapterToBlock(${slot.index})">+ Move Here</button>`;
      } else if (swapState && swapState.mode === "block") {
        topAction = isSelectedBlock
          ? `<span class="type-badge practice">Selected</span>`
          : `<button class="btn btn-amber btn-sm" onclick="completeBlockSwap(${slot.index})">Swap Block Here</button>`;
      }

      html += `
        <div class="block-card ${isSelectedBlock ? "selected-block" : ""}">
          <div class="block-top">
            <div>
              <div class="block-name">${slot.name}</div>
              <div class="block-time">${slot.time}</div>
            </div>
            <div class="block-top-actions">${topAction}</div>
          </div>

          <div class="chapter-list">
            ${items.length ? items.map(ch => renderChapterRow(ch, false)).join("") : `<div class="muted-text" style="font-size:0.8rem;">Open buffer block</div>`}
          </div>

          <div class="block-footer">
            <button class="btn btn-secondary btn-sm" onclick="markBlockDone(${slot.index})">Mark Block Done</button>
            <button class="btn btn-danger-soft btn-sm" onclick="markBlockMissed(${slot.index})">Didn't Finish</button>
          </div>
        </div>`;
    }

    html += `</div></div>`;
  }

  container.innerHTML = html || `<div class="day-card muted-text">All scheduled blocks are done! Check Finished & Missed to review.</div>`;
}

function renderChapterRow(ch, allowEditClick) {
  const isSelected = swapState && swapState.mode === "chapter" && String(swapState.id) === String(ch.id);
  let rightAction = `<button class="icon-btn" title="Swap / Move" onclick="event.stopPropagation(); startChapterSwap('${ch.id}')">⇄</button>`;
  if (swapState && swapState.mode === "chapter") {
    rightAction = isSelected
      ? `<span class="type-badge practice">Selected</span>`
      : `<button class="btn btn-amber btn-sm" onclick="event.stopPropagation(); completeChapterSwap('${ch.id}')">Swap Here</button>`;
  } else if (allowEditClick) {
    rightAction = `<button class="icon-btn" title="Edit" onclick="event.stopPropagation(); openEditModal('${ch.id}')">✎</button>` + rightAction;
  }

  return `
    <div class="chapter-item ${ch.done ? "done" : ""} ${isSelected ? "selected-ch" : ""} ${allowEditClick ? "clickable-row" : ""}"
         ${allowEditClick ? `onclick="openEditModal('${ch.id}')"` : ""}>
      <input type="checkbox" ${ch.done ? "checked" : ""} onclick="event.stopPropagation();" onchange="toggleChapterDone('${ch.id}')" />
      <div class="ch-body">
        <div class="ch-title">${formatChapterName(ch)}</div>
        <div class="ch-meta">
          <span class="type-badge ${ch.type}">${ch.type}</span>
          <span class="course-pill ${ch.course}">${ch.course}</span>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:4px;">${rightAction}</div>
    </div>`;
}

function renderChecklistView() {
  const container = document.getElementById("view-checklist");
  let html = state.courses.map(course => {
    const items = state.chapters.filter(c => c.course === course.code);
    const doneCount = items.filter(c => c.done).length;
    const isCollapsed = collapsedCourses.has(course.code);

    return `
      <div class="checklist-group">
        <h3 style="align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:${isCollapsed ? "0" : "10px"};">
          <span style="display:flex;align-items:center;gap:8px;cursor:pointer;" onclick="toggleCourseCollapse('${course.code}')">
            <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 8px;" aria-label="Toggle course">
              ${isCollapsed ? "▸" : "▾"}
            </button>
            <span>${course.name} (${course.code})</span>
            <span class="muted-text" style="font-size:0.78rem;font-weight:500;">${doneCount}/${items.length}</span>
          </span>
          <span style="display:flex;align-items:center;gap:8px;">
            <span class="muted-text" style="font-size:0.8rem;">Exam: ${formatShortExamDate(course.examDate)}</span>
            <button class="btn btn-danger-soft btn-sm" onclick="deleteCourse('${course.code}')">Delete Exam</button>
          </span>
        </h3>
        <div class="chapter-list ${isCollapsed ? "hidden" : ""}">
          ${items.length ? items.map(ch => renderChapterRow(ch, true)).join("") : `<div class="muted-text">No chapters yet.</div>`}
        </div>
      </div>`;
  }).join("");

  html += renderProgressChartsHTML(state, getScheduleDaysWithCourses());
  container.innerHTML = html;
}

function renderArchiveView() {
  const container = document.getElementById("view-archive");

  const doneChapters = state.chapters.filter(c => c.done);
  const doneSlots = [];
  getScheduleDaysWithCourses().forEach(d => d.slots.forEach(s => {
    if (isBlockDone(s.index)) doneSlots.push({ ...s, dayLabel: d.label });
  }));
  const finishedExams = getFinishedExams();

  const totalArchiveCount = doneSlots.length + state.missedSlots.length + finishedExams.length;
  document.getElementById("archive-count").textContent = totalArchiveCount;

  const subTabsHtml = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
      <button class="tab-btn ${archiveSubTab === "chapters" ? "active" : ""}" onclick="switchArchiveSubTab('chapters')">
        Finished Chapters <span class="count-pill">${doneChapters.length}</span>
      </button>
      <button class="tab-btn ${archiveSubTab === "blocks" ? "active" : ""}" onclick="switchArchiveSubTab('blocks')">
        Done Blocks <span class="count-pill">${doneSlots.length}</span>
      </button>
      <button class="tab-btn ${archiveSubTab === "missed" ? "active" : ""}" onclick="switchArchiveSubTab('missed')">
        Missed Blocks <span class="count-pill">${state.missedSlots.length}</span>
      </button>
      <button class="tab-btn ${archiveSubTab === "exams" ? "active" : ""}" onclick="switchArchiveSubTab('exams')">
        Finished Exams <span class="count-pill">${finishedExams.length}</span>
      </button>
    </div>
  `;

  let bodyHtml = "";

  if (archiveSubTab === "chapters") {
    bodyHtml = `<div class="checklist-group"><h3>Finished Chapters (${doneChapters.length})</h3>`;
    if (!doneChapters.length) {
      bodyHtml += `<div class="muted-text">No finished chapters yet.</div>`;
    } else {
      bodyHtml += `<div class="chapter-list">` + doneChapters.map(ch => `
        <div class="chapter-item done" style="justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:flex-start;gap:9px;min-width:0;">
            <input type="checkbox" checked onchange="toggleChapterDone('${ch.id}')" />
            <div class="ch-body">
              <div class="ch-title">${formatChapterName(ch)}</div>
              <div class="ch-meta">
                <span class="type-badge ${ch.type}">${ch.type}</span>
                <span class="course-pill ${ch.course}">${ch.course}</span>
              </div>
            </div>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="toggleChapterDone('${ch.id}')">Undo</button>
        </div>
      `).join("") + `</div>`;
    }
    bodyHtml += `</div>`;
  } else if (archiveSubTab === "blocks") {
    bodyHtml = `<div class="checklist-group"><h3>Done Blocks (${doneSlots.length})</h3>`;
    if (!doneSlots.length) {
      bodyHtml += `<div class="muted-text">No completed blocks yet.</div>`;
    } else {
      bodyHtml += `<div class="blocks-grid">` + doneSlots.map(s => {
        const items = state.chapters.filter(c => Number(c.slotIndex) === Number(s.index));
        return `
          <div class="block-card">
            <div class="block-top">
              <div><div class="block-name">${s.dayLabel} — ${s.name}</div><div class="block-time">${s.time}</div></div>
              <button class="btn btn-secondary btn-sm" onclick="restoreDoneBlock(${s.index})">Restore</button>
            </div>
            <div class="chapter-list">${items.map(c => `<div class="muted-text" style="font-size:0.82rem;">✓ ${formatChapterName(c)}</div>`).join("")}</div>
          </div>`;
      }).join("") + `</div>`;
    }
    bodyHtml += `</div>`;
  } else if (archiveSubTab === "missed") {
    bodyHtml = `<div class="checklist-group"><h3>Missed Blocks (${state.missedSlots.length})</h3>`;
    if (!state.missedSlots.length) {
      bodyHtml += `<div class="muted-text">No missed blocks.</div>`;
    } else {
      bodyHtml += `<div class="chapter-list">` + state.missedSlots.map(idx => {
        const meta = getSlotMeta(idx);
        return `<div class="chapter-item" style="justify-content:space-between;align-items:center;">
          <span>${meta ? `${meta.dayLabel} — ${meta.name} (${meta.time})` : `Block ${idx}`}</span>
          <button class="btn btn-secondary btn-sm" onclick="restoreMissedBlock(${idx})">Restore</button>
        </div>`;
      }).join("") + `</div>`;
    }
    bodyHtml += `</div>`;
  } else {
    bodyHtml = `<div class="checklist-group"><h3>Finished Exams (${finishedExams.length})</h3>`;
    if (!finishedExams.length) {
      bodyHtml += `<div class="muted-text">No finished exams yet. Tap "Mark Exam Done" on any exam card in Schedule View.</div>`;
    } else {
      bodyHtml += `<div class="blocks-grid">` + finishedExams.map(code => {
        const course = state.courses.find(c => c.code === code);
        const examDateLabel = course ? formatShortExamDate(course.examDate) : "";
        return `
          <div class="block-card exam-card">
            <div class="block-top">
              <div>
                <div class="block-name">✓ ${course ? course.name : code} Final</div>
                <div class="block-time">${examDateLabel}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-secondary btn-sm" onclick="restoreFinishedExam('${code}')">Restore</button>
                <button class="btn btn-danger-soft btn-sm" onclick="deleteCourse('${code}')">Delete</button>
              </div>
            </div>
            <div><span class="course-pill ${code}">${code} — Completed</span></div>
          </div>`;
      }).join("") + `</div>`;
    }
    bodyHtml += `</div>`;
  }

  container.innerHTML = subTabsHtml + bodyHtml;
}

window.switchView = (view) => {
  currentView = view;
  ["schedule", "checklist", "archive"].forEach(v => {
    document.getElementById(`view-${v}`).classList.toggle("hidden", v !== view);
    document.getElementById(`nav-${v}`).classList.toggle("active", v === view);
  });
};

window.switchArchiveSubTab = (tab) => {
  archiveSubTab = tab;
  renderArchiveView();
};

window.toggleCourseCollapse = (courseCode) => {
  if (collapsedCourses.has(courseCode)) {
    collapsedCourses.delete(courseCode);
  } else {
    collapsedCourses.add(courseCode);
  }
  renderChecklistView();
};

window.toggleProgressMenu = () => {
  const panel = document.getElementById("progress-panel");
  const chevron = document.getElementById("progress-chevron");
  if (!panel) return;
  const isNowHidden = panel.classList.toggle("hidden");
  if (chevron) chevron.classList.toggle("rotated", !isNowHidden);
};

window.toggleChapterDone = (id) => {
  pushUndo();
  const ch = state.chapters.find(c => String(c.id) === String(id));
  if (!ch) return;
  ch.done = !ch.done;
  ch.completedAt = ch.done ? new Date().toISOString().slice(0, 10) : null;
  persistState();
  renderAll();
};

window.markBlockDone = (slotIndex) => {
  pushUndo();
  const today = new Date().toISOString().slice(0, 10);
  state.chapters.filter(c => Number(c.slotIndex) === Number(slotIndex)).forEach(c => {
    c.done = true;
    c.completedAt = c.completedAt || today;
  });
  persistState();
  renderAll();
  showToast("Block marked done & moved to Finished");
};

window.markBlockMissed = (slotIndex) => {
  pushUndo();
  if (!state.missedSlots.includes(Number(slotIndex))) state.missedSlots.push(Number(slotIndex));
  runRebalance();
};

window.restoreDoneBlock = (slotIndex) => {
  pushUndo();
  state.chapters.filter(c => Number(c.slotIndex) === Number(slotIndex)).forEach(c => {
    c.done = false;
    c.completedAt = null;
  });
  persistState();
  renderAll();
};

window.restoreMissedBlock = (slotIndex) => {
  pushUndo();
  state.missedSlots = state.missedSlots.filter(i => Number(i) !== Number(slotIndex));
  persistState();
  renderAll();
};

window.markExamDone = (courseCode) => {
  pushUndo();
  if (!Array.isArray(state.finishedExams)) state.finishedExams = [];
  if (!state.finishedExams.includes(courseCode)) {
    state.finishedExams.push(courseCode);
  }
  persistState();
  renderAll();
  showToast(`${courseCode} exam moved to Finished Exams`);
};

window.restoreFinishedExam = (courseCode) => {
  pushUndo();
  state.finishedExams = getFinishedExams().filter(c => c !== courseCode);
  persistState();
  renderAll();
  showToast(`${courseCode} exam restored to Schedule View`);
};

window.deleteCourse = (courseCode) => {
  const course = state.courses.find(c => c.code === courseCode);
  const label = course ? `${course.name} (${course.code})` : courseCode;
  if (!confirm(`Delete ${label} and its chapters? You can still Undo.`)) return;

  pushUndo();
  state.courses = state.courses.filter(c => c.code !== courseCode);
  state.chapters = state.chapters.filter(c => c.course !== courseCode);
  state.finishedExams = getFinishedExams().filter(c => c !== courseCode);
  collapsedCourses.delete(courseCode);
  if (state.lastCourse === courseCode) {
    state.lastCourse = state.courses[0]?.code || "";
  }
  persistState();
  renderAll();
  showToast(`Deleted ${courseCode}`);
};

window.handleRebalance = runRebalance;

window.handleUndo = () => {
  if (!undoStack.length) return;
  state = JSON.parse(undoStack.pop());
  document.getElementById("undo-btn").disabled = undoStack.length === 0;
  persistState();
  renderAll();
  showToast("Undone");
};

window.handleResetPlan = () => {
  if (!confirm("Reset schedule to default?")) return;
  pushUndo();
  state = createDefaultState();
  persistState();
  renderAll();
};

window.startChapterSwap = (id) => { swapState = { mode: "chapter", id }; renderAll(); };
window.startBlockSwap = (slotIndex) => { swapState = { mode: "block", id: Number(slotIndex) }; renderAll(); };
window.cancelSwap = () => { swapState = null; renderAll(); };

window.completeChapterSwap = (targetId) => {
  if (!swapState || swapState.mode !== "chapter") return;
  const a = state.chapters.find(c => String(c.id) === String(swapState.id));
  const b = state.chapters.find(c => String(c.id) === String(targetId));
  if (a && b) {
    pushUndo();
    const tmp = a.slotIndex;
    a.slotIndex = b.slotIndex;
    b.slotIndex = tmp;
    persistState();
    showToast("Chapters swapped");
  }
  swapState = null;
  renderAll();
};

window.moveChapterToBlock = (targetSlot) => {
  if (!swapState || swapState.mode !== "chapter") return;
  const ch = state.chapters.find(c => String(c.id) === String(swapState.id));
  if (ch) {
    pushUndo();
    ch.slotIndex = Number(targetSlot);
    persistState();
    showToast("Chapter moved");
  }
  swapState = null;
  renderAll();
};

window.completeBlockSwap = (targetSlot) => {
  if (!swapState || swapState.mode !== "block") return;
  const sA = Number(swapState.id);
  const sB = Number(targetSlot);
  if (sA !== sB) {
    pushUndo();
    state.chapters.forEach(c => {
      if (Number(c.slotIndex) === sA) c.slotIndex = sB;
      else if (Number(c.slotIndex) === sB) c.slotIndex = sA;
    });
    persistState();
    showToast("Blocks swapped");
  }
  swapState = null;
  renderAll();
};

function populateCourseDropdown(selectedCode) {
  const sel = document.getElementById("input-ch-course");
  sel.innerHTML = state.courses.map(c =>
    `<option value="${c.code}" ${c.code === selectedCode ? "selected" : ""}>${c.name} (${c.code}) — Exam: ${c.examDate}</option>`
  ).join("");
}

window.selectStudyType = (type) => {
  selectedStudyType = type;
  document.querySelectorAll(".type-card").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.type === type);
  });
};

window.openAddModal = () => {
  editingChapterId = null;
  document.getElementById("chapter-modal-title").textContent = "Add Chapter";
  document.getElementById("chapter-submit-btn").textContent = "Auto-Place in Schedule";
  document.getElementById("delete-ch-btn").classList.add("hidden");
  document.getElementById("input-ch-num").value = "";
  document.getElementById("input-ch-title").value = "";
  populateCourseDropdown(state.lastCourse || state.courses[0]?.code);
  window.selectStudyType("new");
  document.getElementById("chapter-modal").classList.remove("hidden");
};

window.openEditModal = (id) => {
  const ch = state.chapters.find(c => String(c.id) === String(id));
  if (!ch) return;
  editingChapterId = ch.id;
  document.getElementById("chapter-modal-title").textContent = "Edit Chapter";
  document.getElementById("chapter-submit-btn").textContent = "Save Changes";
  document.getElementById("delete-ch-btn").classList.remove("hidden");
  document.getElementById("input-ch-num").value = ch.num || "";
  document.getElementById("input-ch-title").value = ch.title || "";
  populateCourseDropdown(ch.course);
  window.selectStudyType(ch.type || "new");
  document.getElementById("chapter-modal").classList.remove("hidden");
};

window.closeChapterModal = () => {
  document.getElementById("chapter-modal").classList.add("hidden");
  document.getElementById("new-course-box").classList.add("hidden");
};

window.toggleNewCourseBox = () => {
  document.getElementById("new-course-box").classList.toggle("hidden");
};

window.addNewCourse = () => {
  const code = document.getElementById("new-course-code").value.trim().toUpperCase();
  const name = document.getElementById("new-course-name").value.trim();
  const examDate = document.getElementById("new-course-exam").value;
  if (!code || !name || !examDate) return showToast("Fill code, name, and exam date");
  state.courses.push({ code, name, examDate });
  state.lastCourse = code;
  populateCourseDropdown(code);
  document.getElementById("new-course-box").classList.add("hidden");
  persistState();
  renderAll();
};

window.handleChapterSubmit = (e) => {
  e.preventDefault();
  const num = document.getElementById("input-ch-num").value.trim();
  const title = document.getElementById("input-ch-title").value.trim();
  const course = document.getElementById("input-ch-course").value;
  if (!title) return;

  pushUndo();
  state.lastCourse = course;

  if (editingChapterId) {
    const ch = state.chapters.find(c => String(c.id) === String(editingChapterId));
    if (ch) {
      ch.num = num;
      ch.title = title;
      ch.course = course;
      ch.type = selectedStudyType;
    }
  } else {
    const valid = getValidSlotsForCourse(course);
    let slotIndex;
    if (valid.length) {
      slotIndex = valid[0];
    } else {
      const cObj = state.courses.find(c => c.code === course);
      const fallbackDate = cObj && cObj.examDate ? shiftIsoDate(cObj.examDate, -1) : new Date().toISOString().slice(0, 10);
      slotIndex = Number(fallbackDate.replace(/-/g, "")) * 10 + 1;
    }
    state.chapters.push({
      id: "ch_" + Date.now(),
      num,
      title,
      course,
      type: selectedStudyType,
      slotIndex,
      done: false
    });
  }

  persistState();
  window.closeChapterModal();
  renderAll();
};

window.handleDeleteChapter = () => {
  if (!editingChapterId) return;
  pushUndo();
  state.chapters = state.chapters.filter(c => String(c.id) !== String(editingChapterId));
  persistState();
  window.closeChapterModal();
  renderAll();
  showToast("Chapter deleted");
};

window.openAuthModal = () => {
  document.getElementById("auth-error").classList.add("hidden");
  document.getElementById("auth-signed-in-view").classList.toggle("hidden", !currentUser);
  document.getElementById("auth-signed-out-view").classList.toggle("hidden", !!currentUser);
  if (currentUser) document.getElementById("auth-user-email").textContent = currentUser.email || "Google User";
  document.getElementById("auth-modal").classList.remove("hidden");
};

window.closeAuthModal = () => document.getElementById("auth-modal").classList.add("hidden");
window.continueLocally = () => window.closeAuthModal();

window.setAuthMode = (mode) => {
  authMode = mode;
  document.getElementById("tab-signin").classList.toggle("active", mode === "signin");
  document.getElementById("tab-signup").classList.toggle("active", mode === "signup");
  document.getElementById("auth-submit-btn").textContent = mode === "signin" ? "Sign In" : "Create Account";
};

function showAuthError(err) {
  const box = document.getElementById("auth-error");
  box.textContent = err.code === "auth/unauthorized-domain"
    ? "Google Sign-In only runs on your authorized domain (abdulsamad-alhassan.github.io)."
    : err.message;
  box.classList.remove("hidden");
}

window.handleGoogleSignIn = async () => {
  try {
    await signInWithGoogle();
    window.closeAuthModal();
  } catch (err) {
    showAuthError(err);
  }
};

window.handleEmailAuthSubmit = async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const pass = document.getElementById("auth-password").value;
  try {
    if (authMode === "signin") await signInWithEmail(email, pass);
    else await signUpWithEmail(email, pass);
    window.closeAuthModal();
  } catch (err) {
    showAuthError(err);
  }
};

window.handleSignOut = async () => {
  await signOutUser();
  window.closeAuthModal();
  showToast("Signed out");
};

listenToAuth(async (user) => {
  currentUser = user;
  if (user) {
    setSyncStatus("saving", "Syncing...");
    try {
      const cloud = await loadCloudState(user.uid);
      const local = loadLocalState();
      if (
        local &&
        local._migratedFromV3 &&
        (!cloud || (cloud.chapters?.length || 0) < local.chapters.length)
      ) {
        state = local;
        await saveCloudState(user.uid, state);
      } else if (cloud && cloud.chapters) {
        state = cloud;
      } else {
        await saveCloudState(user.uid, state);
      }
      setSyncStatus("synced", "Account");
    } catch {
      setSyncStatus("offline", "Sync Error");
    }
  } else {
    setSyncStatus("offline", "Sign In");
  }
  renderAll();
});

renderAll();
