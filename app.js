/* Habitly: streaks, weekly chart, filters, dark mode and motion */

const STORAGE_KEY = 'habitly.habits';
const THEME_KEY = 'habitly.theme';
const EMOJI_CHOICES = ['💧', '📚', '🏃', '🧘', '✍️', '🥗', '😴', '🎯', '🚶', '💻'];
const MAX_NAME_LENGTH = 40;
const CHART_DAYS = 7;
const CHART_BAR_DELAY_MS = 60;
const THEME_FADE_MS = 300;
const QUOTE_URL = 'https://dummyjson.com/quotes/random';
const QUOTE_TIMEOUT_MS = 5000;
const DARK_QUERY = '(prefers-color-scheme: dark)';

const FILTERS = {
    ALL: 'all',
    DONE: 'done',
    PENDING: 'pending'
};

const THEMES = {
    LIGHT: 'light',
    DARK: 'dark'
};

// Used when the quote request fails
const FALLBACK_QUOTES = [
    { quote: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Aristotle' },
    { quote: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
    { quote: 'The secret of your future is hidden in your daily routine.', author: 'Mike Murdock' },
    { quote: 'Motivation gets you started. Habit keeps you going.', author: 'Jim Ryun' }
];

let habits = [];
let currentFilter = FILTERS.ALL;
let selectedEmoji = EMOJI_CHOICES[0];

// Animation bookkeeping, so motion only plays when something actually changes
let lastCompletedId = null;          // the habit that was just finished (pops once)
let chartDrawn = false;              // bars only grow on the first draw
const seenHabitIds = new Set();      // cards only fade in the first time they appear
const lastStreaks = new Map();       // per-habit streak, to detect changes

let messageTimer = null;
let themeTimer = null;

// ---------- Date helpers ----------

function dateFromDaysAgo(daysAgo) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return d;
}

function formatDateKey(date) {
    // en-CA gives YYYY-MM-DD in local time (toISOString would use UTC)
    return date.toLocaleDateString('en-CA');
}

function getDateString(daysAgo) {
    return formatDateKey(dateFromDaysAgo(daysAgo));
}

function todayKey() {
    return getDateString(0);
}

// Returns the last `count` days, oldest first, so the last item is today
function getLastDays(count) {
    return Array.from({ length: count }, (_, i) => {
        const daysAgo = count - 1 - i;
        const date = dateFromDaysAgo(daysAgo);
        return {
            key: formatDateKey(date),
            label: date.toLocaleDateString('en-US', { weekday: 'short' }),
            isToday: daysAgo === 0
        };
    });
}

// ---------- Pure logic (no DOM) ----------

// Consecutive days completed, ending today. If today is not done yet,
// the streak counts back from yesterday so it does not reset each morning.
function calculateStreak(completedDates) {
    const done = new Set(completedDates);
    let daysAgo = done.has(todayKey()) ? 0 : 1;
    let streak = 0;

    while (done.has(getDateString(daysAgo))) {
        streak++;
        daysAgo++;
    }

    return streak;
}

// Returns 0 instead of dividing by zero
function percentOf(part, whole) {
    return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

function isDoneToday(habit) {
    return habit.completedDates.includes(todayKey());
}

function filterHabits(list, filter) {
    switch (filter) {
        case FILTERS.DONE:
            return list.filter(isDoneToday);
        case FILTERS.PENDING:
            return list.filter(habit => !isDoneToday(habit));
        default:
            return list;
    }
}

function bestStreak(list) {
    return list.reduce((best, habit) => Math.max(best, calculateStreak(habit.completedDates)), 0);
}

function completionPercentOnDay(list, dateKey) {
    const doneCount = list.filter(habit => habit.completedDates.includes(dateKey)).length;
    return percentOf(doneCount, list.length);
}

function weeklyChartData(list) {
    return getLastDays(CHART_DAYS).map(day => ({
        ...day,
        percent: completionPercentOnDay(list, day.key)
    }));
}

function weeklyCompletionRate(list) {
    const days = getLastDays(CHART_DAYS);
    const possible = list.length * days.length;
    const completed = list.reduce((total, habit) => {
        return total + days.filter(day => habit.completedDates.includes(day.key)).length;
    }, 0);
    return percentOf(completed, possible);
}

// ---------- Data ----------

function createId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Checks saved data so one bad entry cannot break the whole app
function normalizeHabit(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') return null;

    return {
        id: typeof raw.id === 'string' ? raw.id : createId(),
        name: raw.name.slice(0, MAX_NAME_LENGTH),
        emoji: typeof raw.emoji === 'string' ? raw.emoji : EMOJI_CHOICES[0],
        completedDates: Array.isArray(raw.completedDates)
            ? raw.completedDates.filter(date => typeof date === 'string')
            : []
    };
}

function loadHabits() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === null) return [];
        const parsed = JSON.parse(saved);
        if (!Array.isArray(parsed)) return [];
        return parsed.map(normalizeHabit).filter(Boolean);
    } catch (error) {
        console.warn('Could not read saved habits:', error);
        return [];
    }
}

function saveHabits() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(habits));
    } catch (error) {
        console.warn('Could not save habits:', error);
        showMessage('Your changes could not be saved on this browser.', false);
    }
}

// ---------- Actions (change data, then render) ----------

function addHabit(name, emoji) {
    const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);

    if (trimmed === '') {
        showMessage('Please enter a habit name.', false);
        return false;
    }

    const isDuplicate = habits.some(h => h.name.toLowerCase() === trimmed.toLowerCase());
    if (isDuplicate) {
        showMessage(`"${trimmed}" is already in your list.`, false);
        return false;
    }

    habits.push({
        id: createId(),
        name: trimmed,
        emoji,
        completedDates: []
    });

    saveHabits();
    render();
    showMessage(`Added "${trimmed}".`, true);
    return true;
}

function toggleToday(id) {
    const habit = habits.find(h => h.id === id);
    if (!habit) return;

    const today = todayKey();
    const index = habit.completedDates.indexOf(today);

    if (index === -1) {
        habit.completedDates.push(today);
        lastCompletedId = id;
    } else {
        habit.completedDates.splice(index, 1);
    }

    saveHabits();
    render();
    lastCompletedId = null;
}

function deleteHabit(id) {
    const habit = habits.find(h => h.id === id);
    if (!habit) return;

    if (!window.confirm(`Delete "${habit.name}"? This cannot be undone.`)) return;

    habits = habits.filter(h => h.id !== id);
    saveHabits();
    render();
}

// ---------- Animation helpers ----------

// Restarts a CSS animation by removing the class, forcing a reflow, and adding it back
function bump(element) {
    element.classList.remove('is-bumping');
    void element.offsetWidth;
    element.classList.add('is-bumping');
}

// Sets a stat's text and bumps it only when the value changed (not on first draw)
function setStatText(element, text) {
    const previous = element.dataset.value;
    element.dataset.value = text;
    element.textContent = text;

    if (previous !== undefined && previous !== text) {
        bump(element);
    }
}

// True when a habit's streak differs from the last time it was drawn
function streakChanged(id, streak) {
    const previous = lastStreaks.get(id);
    lastStreaks.set(id, streak);
    return previous !== undefined && previous !== streak;
}

// ---------- Rendering ----------

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function pluralDays(count) {
    return count === 1 ? 'day' : 'days';
}

function createHabitCard(habit, isEntering) {
    const done = isDoneToday(habit);
    const name = escapeHtml(habit.name);
    const streak = calculateStreak(habit.completedDates);
    const total = habit.completedDates.length;

    const cardClass = isEntering ? 'habit-card is-entering' : 'habit-card';
    const doneClass = habit.id === lastCompletedId ? 'btn-done is-popping' : 'btn-done';
    const streakClass = streakChanged(habit.id, streak) ? 'streak-count is-bumping' : 'streak-count';

    return `
        <article class="${cardClass}">
            <h3>${escapeHtml(habit.emoji)} ${name}</h3>
            <p class="habit-meta">Streak: <span class="${streakClass}">${streak}</span> ${pluralDays(streak)} · Total: ${total}</p>
            <div class="card-actions">
                <button type="button" class="${doneClass}" data-action="toggle" data-id="${habit.id}"
                        aria-pressed="${done}">
                    ${done ? '✓ Done today' : 'Complete'}
                </button>
                <button type="button" class="btn-delete" data-action="delete" data-id="${habit.id}"
                        aria-label="Delete ${name}">
                    Delete
                </button>
            </div>
        </article>
    `;
}

function renderSummary() {
    const total = habits.length;
    const doneCount = habits.filter(isDoneToday).length;

    setStatText(document.getElementById('done-today'), `${doneCount}/${total}`);
    setStatText(document.getElementById('best-streak'), String(bestStreak(habits)));
    setStatText(document.getElementById('week-rate'), `${weeklyCompletionRate(habits)}%`);
}

function renderChart() {
    const container = document.getElementById('weekly-chart');
    const data = weeklyChartData(habits);

    const summary = data.map(day => `${day.label} ${day.percent}%`).join(', ');
    container.setAttribute('aria-label', `Habits completed over the last 7 days: ${summary}`);

    // Bars grow up only on the first draw, not on every change
    container.classList.toggle('grow-in', !chartDrawn);
    chartDrawn = true;

    container.innerHTML = data.map((day, index) => `
        <div class="chart-col${day.isToday ? ' is-today' : ''}">
            <span class="chart-value">${day.percent}%</span>
            <div class="chart-track">
                <div class="chart-bar" style="--pct: ${day.percent}; --delay: ${index * CHART_BAR_DELAY_MS}ms"></div>
            </div>
            <span class="chart-label">${day.label}</span>
        </div>
    `).join('');
}

function renderFilters() {
    document.querySelectorAll('.filter-btn').forEach(button => {
        const active = button.dataset.filter === currentFilter;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
    });
}

function renderHabits() {
    const grid = document.getElementById('habits-grid');

    if (habits.length === 0) {
        grid.innerHTML = `
            <div class="empty-state">
                <h3>No habits yet</h3>
                <p>Add your first habit above and start your streak today.</p>
            </div>
        `;
        return;
    }

    const visible = filterHabits(habits, currentFilter);

    if (visible.length === 0) {
        grid.innerHTML = `
            <div class="empty-state">
                <h3>Nothing here</h3>
                <p>No habits match this filter.</p>
            </div>
        `;
        return;
    }

    grid.innerHTML = visible
        .map(habit => createHabitCard(habit, !seenHabitIds.has(habit.id)))
        .join('');

    visible.forEach(habit => seenHabitIds.add(habit.id));
}

function render() {
    renderSummary();
    renderChart();
    renderFilters();
    renderHabits();
}

// ---------- Messages ----------

function showMessage(text, isSuccess) {
    const el = document.getElementById('form-message');
    el.textContent = text;
    el.classList.toggle('is-success', isSuccess);

    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => {
        el.textContent = '';
    }, 4000);
}

// ---------- Theme ----------

function savedTheme() {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        return saved === THEMES.LIGHT || saved === THEMES.DARK ? saved : null;
    } catch (error) {
        return null;
    }
}

function currentTheme() {
    return document.documentElement.dataset.theme === THEMES.DARK ? THEMES.DARK : THEMES.LIGHT;
}

// Switches the theme with a short colour fade. The fade class is removed
// afterwards so nothing else on the page keeps transitioning.
function applyTheme(theme) {
    const root = document.documentElement;

    root.classList.add('theme-changing');
    root.dataset.theme = theme;
    updateThemeToggle(theme);

    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove('theme-changing'), THEME_FADE_MS + 50);
}

function updateThemeToggle(theme) {
    const switchingToDark = theme !== THEMES.DARK;
    document.getElementById('theme-icon').textContent = switchingToDark ? '🌙' : '☀️';
    document.getElementById('theme-toggle').setAttribute(
        'aria-label',
        switchingToDark ? 'Switch to dark theme' : 'Switch to light theme'
    );
}

function initTheme() {
    updateThemeToggle(currentTheme());

    document.getElementById('theme-toggle').addEventListener('click', () => {
        const next = currentTheme() === THEMES.DARK ? THEMES.LIGHT : THEMES.DARK;
        applyTheme(next);

        try {
            localStorage.setItem(THEME_KEY, next);
        } catch (error) {
            console.warn('Could not save theme choice:', error);
        }
    });

    // Follow the system setting live, but only until the visitor picks a theme themselves
    window.matchMedia(DARK_QUERY).addEventListener('change', event => {
        if (savedTheme() === null) {
            applyTheme(event.matches ? THEMES.DARK : THEMES.LIGHT);
        }
    });
}

// ---------- Emoji picker ----------

function renderEmojiPicker() {
    const picker = document.querySelector('.emoji-picker');

    EMOJI_CHOICES.forEach(emoji => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'emoji-option';
        button.textContent = emoji;
        button.setAttribute('aria-label', `Use ${emoji}`);
        button.setAttribute('aria-pressed', String(emoji === selectedEmoji));
        button.dataset.emoji = emoji;
        picker.appendChild(button);
    });

    picker.addEventListener('click', event => {
        const button = event.target.closest('.emoji-option');
        if (!button) return;

        selectedEmoji = button.dataset.emoji;
        picker.querySelectorAll('.emoji-option').forEach(btn => {
            btn.setAttribute('aria-pressed', String(btn === button));
        });
    });
}

// ---------- Daily quote ----------

async function loadQuote() {
    const quoteEl = document.getElementById('quote-text');
    const authorEl = document.getElementById('quote-author');

    quoteEl.textContent = 'Loading...';
    authorEl.textContent = '';

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), QUOTE_TIMEOUT_MS);

        const response = await fetch(QUOTE_URL, { signal: controller.signal });
        clearTimeout(timer);

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = await response.json();
        if (!data.quote || !data.author) throw new Error('Unexpected quote format');

        quoteEl.textContent = `"${data.quote}"`;
        authorEl.textContent = `— ${data.author}`;
    } catch (error) {
        console.warn('Quote request failed, using fallback:', error);
        const pick = FALLBACK_QUOTES[Math.floor(Math.random() * FALLBACK_QUOTES.length)];
        quoteEl.textContent = `"${pick.quote}"`;
        authorEl.textContent = `— ${pick.author}`;
    }
}

// ---------- Setup ----------

function init() {
    habits = loadHabits();

    document.getElementById('today-date').textContent = new Date().toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
    });

    renderEmojiPicker();
    initTheme();

    document.getElementById('add-form').addEventListener('submit', event => {
        event.preventDefault();
        const input = document.getElementById('habit-name');
        const added = addHabit(input.value, selectedEmoji);
        if (added) input.value = '';
        input.focus();
    });

    document.getElementById('habits-grid').addEventListener('click', event => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;

        const { action, id } = button.dataset;
        if (action === 'toggle') toggleToday(id);
        if (action === 'delete') deleteHabit(id);
    });

    document.querySelector('.filter-bar').addEventListener('click', event => {
        const button = event.target.closest('.filter-btn');
        if (!button) return;

        currentFilter = button.dataset.filter;
        render();
    });

    render();
    loadQuote();
}

init();
