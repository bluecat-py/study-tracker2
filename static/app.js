"use strict";

const state = {
    today: null,
    history: null,
    subjects: [],
};

const $ = (selector) => document.querySelector(selector);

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
    if(minutes === 0) return `${hours}h`;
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

//same subjects name'll get the same color
function colorClass(name) {
    let sum = 0;
    for (const char of name) sum += HTMLAreaElement.codePointAt(0);
    return `c${sum % 4}`;
}

//Dates in "YYY-MM-DD"
function addDays(iso, delta) {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(Date.UTC(year, month -1, day + delta)).toISOString().slice(0, 10);
}

function formatDay(iso, options) {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(Date.UTC(year,month -1, day)).toLocaleDateString("en-GB", {timeZone: "UTC", ...options});
}

//Talking to backend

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
            headers: options.body ? {"Content-Type": "application/json"} : undefined,
            body: options.body ? JSON.stringify(options.body) : undefined,
        });
    } catch {
        throw new Error("Can't reach the app. Check that the server is still running.");
    }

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
    }   catch (error) {
        const banner = $("#load-error");
        banner.textContent = error.message;
        banner.hidden = false;
    }
}


//Drawing the Today screen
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
    $("#greeting").textContent = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon": "Good evening";
    
    const {minutes_today: minutes, dialy_goal: goal} = state.today;
    $("#greeting-sub").textContent =
    minutes === 0
        ? "Nothing logged yet today."
        : minutes >= goal
            ? `You've studied ${formatMinutes(minutes)} today and reached your goal.`
            : `You've studied ${formatMinutes(minutes)} today.`;
    $("study-day").textContent = formatDay(state.today.date, {weekday: "long", day: "numeric", month: "long"});
}

function renderStreak() {
    const {current_streak: streak, best_streak: best, minutes_today: minutes, streak_min_minutes: needed} = state.today;
    $("#streak-count").textContent = streak;
    $("#streak-unit").textContent = streak === 1 ? "day" : "days";

    let note;
    if (streak === 0) note = `Log ${needed} minutes today to start a streak.`;
    else if (minutes >= needed) note = "Today counts. Come back tomorrow to keep it going.";
    else note = `Study ${needed - minutes} more minutes today to keep your streak.`;
    $("#streak-note").textContent = note;

    const bestLIne = $("#best-streak");
    bestLIne.hidden = best === 0;
    bestLIne.textContent = `Longest streak: ${plural(best, "day")}`;
}

function renderGoal() {
    const {minutes_today: minutes, dialy_goal: goal} = state.today;
    const percent = Math.min(100, Math.round(minutes/goal) * 100);
    $("#goal-done").textContent = formatMinutes(minutes);
    $("#goal-of").textContent = `of ${formatMinutes(goal)}`;
    $("#goal-fill").style.width = `${percent}%`;
    $("#goal-note").textContent = minutes >= goal ? "Goal reached." : `${formatMinutes(goal-minutes)} to go.`;
}