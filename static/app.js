"use strict";

const state = {
  today: null,     // response of GET /api/today
  history: null,   // response of GET /api/history
  subjects: [],
};

const $ = (selector) => document.querySelector(selector);

/* ---------- small helpers ---------- */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function formatMinutes(total) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

function formatClock(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours === 0) return `${minutes}:${ss}`;
  return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// The same subject name always gets the same colour
function colorClass(name) {
  let sum = 0;
  for (const char of name) sum += char.codePointAt(0);
  return `c${sum % 4}`;
}


function addDays(iso, delta) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + delta)).toISOString().slice(0, 10);
}

function formatDay(iso, options) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
}

/* ---------- talking to the backend ---------- */

function describeError(data, status) {
  const detail = data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) return detail.map((item) => item.msg).join(" ");
  return `Something went wrong (error ${status}).`;
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the app. Check that the server is still running.");
  }
  // A 204 reply has no body, so reading JSON fails and we get null.
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(describeError(data, response.status));
  return data;
}

async function load() {
  const [today, history, subjects] = await Promise.all([
    api("/api/today"),
    api("/api/history"),
    api("/api/subjects"),
  ]);
  state.today = today;
  state.history = history;
  state.subjects = subjects;
  $("#load-error").hidden = true;
  render();
}

// Same as load(), but never throws: a failure is shown in the banner instead.
async function loadOrShowError() {
  try {
    await load();
  } catch (error) {
    const banner = $("#load-error");
    banner.textContent = error.message;
    banner.hidden = false;
  }
}

/* ---------- drawing the Today screen ---------- */

function render() {
  renderGreeting();
  renderStreak();
  renderGoal();
  renderWeek();
  renderSubjects();
  setTimer(state.today.timer); // remember the server's timer, then draw it
  renderPickers();
  renderTodayList();
  renderHistory();
}

function renderGreeting() {
  const hour = new Date().getHours();
  $("#greeting").textContent = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const { minutes_today: minutes, daily_goal: goal } = state.today;
  $("#greeting-sub").textContent =
    minutes === 0
      ? "Nothing logged yet today."
      : minutes >= goal
        ? `You've studied ${formatMinutes(minutes)} today and reached your goal.`
        : `You've studied ${formatMinutes(minutes)} today.`;

  $("#study-day").textContent = formatDay(state.today.date, { weekday: "long", day: "numeric", month: "long" });
}

function renderStreak() {
  const { current_streak: streak, best_streak: best, minutes_today: minutes, streak_min_minutes: needed } = state.today;
  $("#streak-count").textContent = streak;
  $("#streak-unit").textContent = streak === 1 ? "day" : "days";

  let note;
  if (streak === 0) note = `Log ${needed} minutes today to start a streak.`;
  else if (minutes >= needed) note = "Today counts. Come back tomorrow to keep it going.";
  else note = `Study ${needed - minutes} more minutes today to keep your streak.`;
  $("#streak-note").textContent = note;

  const bestLine = $("#best-streak");
  bestLine.hidden = best === 0;
  bestLine.textContent = `Longest streak: ${plural(best, "day")}`;
}

function renderGoal() {
  const { minutes_today: minutes, daily_goal: goal } = state.today;
  const percent = Math.min(100, Math.round((minutes / goal) * 100));
  $("#goal-done").textContent = formatMinutes(minutes);
  $("#goal-of").textContent = `of ${formatMinutes(goal)}`;
  $("#goal-bar").setAttribute("aria-valuenow", percent);
  $("#goal-fill").style.width = `${percent}%`;
  $("#goal-note").textContent = minutes >= goal ? "Goal reached." : `${formatMinutes(goal - minutes)} to go.`;
}

function renderWeek() {
  const days = state.today.week;
  const most = Math.max(...days.map((day) => day.minutes), 1);

  const columns = [];
  const nodes = days.map((day, index) => {
    const isToday = index === days.length - 1;
    const column = el("div", { class: `week-col${isToday ? " is-today" : ""}` });
    columns.push([column, Math.max(6, Math.round((day.minutes / most) * 80))]);
    return el(
      "div",
      { class: "week-day", title: `${formatDay(day.date, { weekday: "short", day: "numeric", month: "short" })}: ${formatMinutes(day.minutes)}` },
      column,
      el("span", { class: `week-label${isToday ? " is-today" : ""}`, text: formatDay(day.date, { weekday: "narrow" }) }),
    );
  });

  const container = $("#week-bars");
  container.replaceChildren(...nodes);
  container.setAttribute(
    "aria-label",
    "Minutes studied per day: " + days.map((day) => `${formatDay(day.date, { weekday: "short" })} ${formatMinutes(day.minutes)}`).join(", "),
  );
  // Set the heights one frame later so the bars grow into place.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const [column, height] of columns) column.style.height = `${height}px`;
  }));

  const total = state.today.week_minutes;
  $("#week-total").textContent = total === 0 ? "No study logged this week yet." : `${formatMinutes(total)} in the last 7 days.`;
}

function renderSubjects() {
  const totals = state.today.subjects; // already ranked, top 4
  const most = totals.length ? totals[0].minutes : 1;
  $("#subject-empty").hidden = totals.length > 0;
  $("#subject-list").replaceChildren(
    ...totals.map((item) => {
      const fill = el("span");
      fill.style.width = `${Math.max(4, Math.round((item.minutes / most) * 100))}%`;
      return el(
        "li",
        { class: "subject-row" },
        el("span", { class: "subject-name", text: item.subject }),
        el("span", { class: "subject-min", text: formatMinutes(item.minutes) }),
        el("span", { class: "subject-bar" }, fill),
      );
    }),
  );
}

function sessionRow(session) {
  return el(
    "li",
    { class: "session" },
    el("span", { class: `dot ${colorClass(session.subject)}`, text: session.subject.charAt(0).toUpperCase() }),
    el(
      "div",
      {},
      el("div", { class: "session-name", text: session.subject }),
      ...(session.note ? [el("div", { class: "session-note", text: session.note })] : []),
    ),
    el("span", { class: "session-min", text: formatMinutes(session.minutes) }),
  );
}

function renderTodayList() {
  const sessions = state.today.today_sessions;
  $("#today-empty").hidden = sessions.length > 0;
  $("#today-list").replaceChildren(...sessions.map(sessionRow));
}

/* ---------- drawing the History screen ---------- */

function renderHistory() {
  const { session_count: count, total_minutes: total, days } = state.history;
  $("#history-empty").hidden = count > 0;
  $("#history-sub").textContent = count === 0 ? "" : `${plural(count, "session")}, ${formatMinutes(total)} in total.`;

  $("#history-list").replaceChildren(
    ...days.map((group) => {
      let label = formatDay(group.date, { weekday: "short", day: "numeric", month: "short" });
      if (group.date === state.today.date) label = "Today";
      else if (group.date === addDays(state.today.date, -1)) label = "Yesterday";
      return el(
        "section",
        { class: "history-day" },
        el(
          "div",
          { class: "history-head" },
          el("h2", { text: label }),
          el("span", { class: "history-total", text: formatMinutes(group.minutes) }),
        ),
        el("ul", { class: "session-list" }, ...group.sessions.map(sessionRow)),
      );
    }),
  );
}

/* ---------- subject picker ---------- */

function createPicker(root) {
  const chipsBox = root.querySelector(".chips");
  const newBox = root.querySelector(".new-subject");
  const newInput = root.querySelector(".new-name");
  const picker = { subjects: [], selectedId: null, creatingNew: false, newInput };

  function draw() {
    const chips = picker.subjects.map((subject) => {
      const chip = el("button", {
        type: "button",
        class: `chip ${colorClass(subject.name)}`,
        "aria-pressed": String(subject.id === picker.selectedId),
        title: subject.name,
        text: subject.name,
      });
      chip.addEventListener("click", () => picker.select(subject.id));
      return chip;
    });

    if (picker.subjects.length > 0) {
      const newChip = el("button", {
        type: "button",
        class: "chip chip-new",
        "aria-pressed": String(picker.creatingNew),
        text: "New subject",
      });
      newChip.addEventListener("click", () => {
        picker.selectedId = null;
        picker.creatingNew = true;
        draw();
        newInput.focus();
      });
      chips.push(newChip);
    }
    chipsBox.replaceChildren(...chips);
    newBox.hidden = !picker.creatingNew;
    newInput.placeholder = picker.subjects.length ? "New subject name" : "Name your first subject";
  }

  picker.select = (id) => {
    picker.selectedId = id;
    picker.creatingNew = false;
    draw();
  };

  // Called after every load. Keeps the current choice if it still exists;
  // otherwise falls back to `fallbackId` (the latest subject), then the first.
  picker.update = (subjects, fallbackId) => {
    picker.subjects = subjects;
    const stillThere = subjects.some((subject) => subject.id === picker.selectedId);
    if (subjects.length === 0) {
      picker.creatingNew = true;
      picker.selectedId = null;
    } else if (!stillThere && !picker.creatingNew) {
      const fallback = subjects.find((subject) => subject.id === fallbackId) ?? subjects[0];
      picker.selectedId = fallback.id;
    }
    draw();
  };

  // What did the person choose? One of:
  //   { subject }            an existing subject
  //   { newName }            a subject that still has to be created
  //   { error, field }       nothing valid chosen
  picker.choice = () => {
    if (picker.creatingNew) {
      const name = newInput.value.trim();
      if (!name) return { error: "Name the new subject.", field: newInput };
      // If the name already exists, use that subject instead of failing.
      const existing = picker.subjects.find((item) => item.name.toLowerCase() === name.toLowerCase());
      return existing ? { subject: existing } : { newName: name };
    }
    const subject = picker.subjects.find((item) => item.id === picker.selectedId);
    return subject ? { subject } : { error: "Choose a subject.", field: null };
  };

  return picker;
}

// Turns a choice() result into a real subject, creating it if needed.
async function subjectFromChoice(choice) {
  if (choice.subject) return choice.subject;
  return api("/api/subjects", { method: "POST", body: { name: choice.newName } });
}

const logPicker = createPicker($("#log-picker"));
const stopPicker = createPicker($("#stop-picker"));

function latestSubjectId() {
  return state.history.days[0]?.sessions[0]?.subject_id ?? null;
}

function renderPickers() {
  const fallback = latestSubjectId();
  logPicker.update(state.subjects, fallback);
  stopPicker.update(state.subjects, fallback);
  dayInput.max = state.today.date; // can't log a day in the future
}

/* ---------- the log form ---------- */

const form = $("#log-form");
const minutesInput = $("#minutes");
const noteInput = $("#note");
const dayInput = $("#day");
const submitButton = $("#submit");

function setFormError(message) {
  $("#form-error").textContent = message;
}

function fail(message, field) {
  setFormError(message);
  if (field) field.focus();
}

async function onSubmit(event) {
  event.preventDefault();
  setFormError("");

  const minutes = Number(minutesInput.value);
  if (minutesInput.value.trim() === "" || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    return fail("Enter whole minutes between 1 and 1440.", minutesInput);
  }
  const choice = logPicker.choice();
  if (choice.error) return fail(choice.error, choice.field);

  submitButton.disabled = true;
  try {
    const subject = await subjectFromChoice(choice);
    await api("/api/sessions", {
      method: "POST",
      body: { subject_id: subject.id, minutes, note: noteInput.value.trim() || null, date: dayInput.value || null },
    });
    logPicker.select(subject.id);
    form.reset();
    await loadOrShowError(); // refresh the screen first, then confirm
    showToast(`Logged ${formatMinutes(minutes)} of ${subject.name}.`);
  } catch (error) {
    setFormError(error.message);
    loadOrShowError(); // the subject may have been created even though the session failed
  } finally {
    submitButton.disabled = false;
  }
}


const timerCard = $("#timer-card");
const timerStart = $("#timer-start");
const timerStop = $("#timer-stop");
const timerDiscard = $("#timer-discard");

let timer = { running: false };
let timerSyncedAt = 0;      // performance.now() when `timer` was received
let discardArmed = false;
let discardTimeout = null;

function setTimer(next) {
  timer = next;
  timerSyncedAt = performance.now();
  renderTimer();
}

function timerSeconds() {
  if (!timer.running) return 0;
  return timer.elapsed_seconds + Math.floor((performance.now() - timerSyncedAt) / 1000);
}

function armDiscard(armed) {
  discardArmed = armed;
  clearTimeout(discardTimeout);
  if (armed) discardTimeout = setTimeout(() => armDiscard(false), 4000);
  timerDiscard.textContent = armed ? "Click again to discard" : "Discard";
  timerDiscard.classList.toggle("is-armed", armed);
}

function renderTimer() {
  timerCard.classList.toggle("is-running", timer.running);
  timerStart.hidden = timer.running;
  timerStop.hidden = !timer.running;
  timerDiscard.hidden = !timer.running;
  if (!timer.running) armDiscard(false);

  $("#timer-note").textContent = timer.running
    ? `Started at ${new Date(timer.started_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. It keeps counting if you close this tab.`
    : "Start it when you sit down to study.";
  tickClock();
}

function tickClock() {
  const seconds = timerSeconds();
  $("#timer-clock").textContent = formatClock(seconds);
  // Show the time in the tab title too, so you can see it from another tab.
  document.title = timer.running ? `${formatClock(seconds)} · Study Tracker` : "Study Tracker";
}

// Ask the server for the real elapsed time (fixes any drift, e.g. after the laptop slept).
async function syncTimer() {
  try {
    setTimer(await api("/api/timer"));
  } catch {
    /* keep counting with what we have; the banner shows errors on full loads */
  }
}

async function onStart() {
  timerStart.disabled = true;
  try {
    setTimer(await api("/api/timer/start", { method: "POST" }));
  } catch (error) {
    showToast(error.message);
    await loadOrShowError(); // e.g. it was already started in another tab
  } finally {
    timerStart.disabled = false;
  }
}

async function onDiscard() {
  if (!discardArmed) return armDiscard(true);
  armDiscard(false);
  try {
    await api("/api/timer", { method: "DELETE" });
    await loadOrShowError();
    showToast("Timer discarded.");
  } catch (error) {
    showToast(error.message);
  }
}

/* ---------- the stop dialog ---------- */

const stopDialog = $("#stop-dialog");
const stopForm = $("#stop-form");
const stopMinutes = $("#stop-minutes");
const stopNote = $("#stop-note");
const stopSave = $("#stop-save");
const LONG_TIMER_MINUTES = 240; // warn when a timer ran longer than 4 hours

async function openStopDialog() {
  timerStop.disabled = true;
  const shown = timerSeconds(); // the time on screen when Stop was clicked
  try {
    await syncTimer(); // make sure it's still running and fix any drift
    if (!timer.running) {
      await loadOrShowError();
      return showToast("That timer is no longer running.");
    }
    const suggested = timer.suggested_minutes;
    $("#stop-summary").textContent =
      `You timed ${formatClock(Math.min(shown, timer.elapsed_seconds))}. Change the minutes if you took a break.`;
    const warning = $("#stop-warning");
    warning.hidden = suggested <= LONG_TIMER_MINUTES;
    warning.textContent = `This timer has been running for ${formatMinutes(suggested)}. Check the minutes before you save.`;

    stopMinutes.value = suggested;
    stopNote.value = "";
    stopPicker.newInput.value = "";
    $("#stop-error").textContent = "";
    stopDialog.showModal();
  } finally {
    timerStop.disabled = false;
  }
}

async function onStopSubmit(event) {
  event.preventDefault();
  const error = $("#stop-error");
  error.textContent = "";

  const minutes = Number(stopMinutes.value);
  if (stopMinutes.value.trim() === "" || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    error.textContent = "Enter whole minutes between 1 and 1440.";
    return stopMinutes.focus();
  }
  const choice = stopPicker.choice();
  if (choice.error) {
    error.textContent = choice.error;
    return choice.field?.focus();
  }

  stopSave.disabled = true;
  try {
    const subject = await subjectFromChoice(choice);
    await api("/api/timer/stop", {
      method: "POST",
      body: { subject_id: subject.id, minutes, note: stopNote.value.trim() || null },
    });
    stopPicker.select(subject.id);
    logPicker.select(subject.id);
    stopDialog.close();
    await syncTimer();
    await loadOrShowError();
    showToast(`Saved ${formatMinutes(minutes)} of ${subject.name}.`);
  } catch (problem) {
    error.textContent = problem.message;
    if (/no timer is running/i.test(problem.message)) {
      // Stopped in another tab: nothing left to save here.
      stopDialog.close();
      await syncTimer();
    }
    loadOrShowError();
  } finally {
    stopSave.disabled = false;
  }
}

/* ---------- toast ---------- */

let toastTimer = null;
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

/* ---------- switching screens ---------- */

function showView() {
  const name = location.hash === "#history" ? "history" : "today";
  $("#view-today").hidden = name !== "today";
  $("#view-history").hidden = name !== "history";
  document.querySelectorAll(".nav-link").forEach((link) => {
    if (link.dataset.view === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

/* ---------- theme ---------- */

// Auto follows the system. The choice is remembered in this browser only.
const THEMES = ["auto", "light", "dark"];
const themeToggle = $("#theme-toggle");

function currentTheme() {
  return document.documentElement.dataset.theme || "auto";
}

function showTheme() {
  const name = currentTheme();
  themeToggle.querySelector(".label").textContent = `Theme: ${name[0].toUpperCase()}${name.slice(1)}`;
  themeToggle.setAttribute("aria-label", `Theme: ${name}. Click to change.`);
}

themeToggle.addEventListener("click", () => {
  const next = THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length];
  if (next === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  try {
    if (next === "auto") localStorage.removeItem("theme");
    else localStorage.setItem("theme", next);
  } catch (e) {}
  showTheme();
});

/* ---------- start ---------- */

form.addEventListener("submit", onSubmit);
document.querySelectorAll(".preset").forEach((button) =>
  button.addEventListener("click", () => {
    minutesInput.value = button.dataset.minutes;
  }),
);

timerStart.addEventListener("click", onStart);
timerStop.addEventListener("click", openStopDialog);
timerDiscard.addEventListener("click", onDiscard);
stopForm.addEventListener("submit", onStopSubmit);
$("#stop-cancel").addEventListener("click", () => stopDialog.close());

window.addEventListener("hashchange", showView);
// Coming back to the tab (maybe after midnight) refreshes the numbers.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadOrShowError();
});

setInterval(tickClock, 500);
// While a timer runs, re-check with the server every 30 seconds.
setInterval(() => { if (timer.running) syncTimer(); }, 30000);

showTheme();
showView();
loadOrShowError();
