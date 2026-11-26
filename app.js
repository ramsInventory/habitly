/* Habitly – Week 2: habits array, render, add/complete/delete, localStorage, daily quote */

const STORAGE_KEY = 'habitly.habits';
const EMOJI_CHOICES = ['💧', '📚', '🏃', '🧘', '✍️', '🥗', '😴', '🎯', '🚶', '💻'];
const MAX_NAME_LENGTH = 40;
const QUOTE_URL = 'https://dummyjson.com/quotes/random';
const QUOTE_TIMEOUT_MS = 5000;

// Used when the quote request fails
const FALLBACK_QUOTES = [
    { quote: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Aristotle' },
    { quote: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
    { quote: 'The secret of your future is hidden in your daily routine.', author: 'Mike Murdock' },
    { quote: 'Motivation gets you started. Habit keeps you going.', author: 'Jim Ryun' }
];

// ---------- Data ----------

let habits = loadHabits();

function loadHabits() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === null) return [];
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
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

function todayKey() {
    // en-CA gives YYYY-MM-DD in local time (toISOString would use UTC)
    return new Date().toLocaleDateString('en-CA');
}

function isDoneToday(habit) {
    return habit.completedDates.includes(todayKey());
}

// ---------- Actions (change data, then render) ----------

function addHabit(name, emoji) {
    const trimmed = name.trim();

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
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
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
    } else {
        habit.completedDates.splice(index, 1);
    }

    saveHabits();
    render();
}

function deleteHabit(id) {
    const habit = habits.find(h => h.id === id);
    if (!habit) return;

    if (!window.confirm(`Delete "${habit.name}"? This cannot be undone.`)) return;

    habits = habits.filter(h => h.id !== id);
    saveHabits();
    render();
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

function createHabitCard(habit) {
    const done = isDoneToday(habit);
    const name = escapeHtml(habit.name);
    const days = habit.completedDates.length;

    return `
        <article class="habit-card">
            <h3>${escapeHtml(habit.emoji)} ${name}</h3>
            <p class="habit-meta">Done on ${days} ${days === 1 ? 'day' : 'days'}</p>
            <div class="card-actions">
                <button type="button" class="btn-done" data-action="toggle" data-id="${habit.id}"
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
    const done = habits.filter(isDoneToday).length;
    document.getElementById('done-today').textContent = `${done}/${total}`;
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

    grid.innerHTML = habits.map(createHabitCard).join('');
}

function render() {
    renderHabits();
    renderSummary();
}

// ---------- Messages ----------

let messageTimer = null;

function showMessage(text, isSuccess) {
    const el = document.getElementById('form-message');
    el.textContent = text;
    el.classList.toggle('is-success', isSuccess);

    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => {
        el.textContent = '';
    }, 4000);
}

// ---------- Emoji picker ----------

let selectedEmoji = EMOJI_CHOICES[0];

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
    document.getElementById('today-date').textContent = new Date().toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
    });

    renderEmojiPicker();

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

    render();
    loadQuote();
}

init();
