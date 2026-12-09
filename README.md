# Habitly

A simple daily habit tracker that keeps your streaks, weekly progress and a daily quote in one place. Works in any browser, with light and dark themes.

![Habitly in dark mode](docs/screenshot-dark.png)

**Live site:** https://YOUR-USERNAME.github.io/habitly/

## Features

- Add habits with an emoji, mark them done each day, and delete them
- Current streak and total count for every habit, plus your best streak
- Today's progress, this week's completion rate, and a 7-day chart
- Filter habits by All, Done today, or Pending
- Light and dark themes, following your system setting until you choose one
- Smooth theme fade, card fade-in, a pop when you complete a habit, and growing chart bars
- Respects reduced-motion settings: all animation switches off
- Responsive from 360px phones up to desktop
- Keyboard-friendly, with labelled icon buttons and visible focus outlines
- Data saved in your browser's localStorage, so nothing leaves your device
- Daily motivational quote, with a built-in fallback if the quote service is offline

## Tech

- HTML5 and semantic markup
- CSS custom properties for theming, with CSS transitions and keyframe animations
- Vanilla JavaScript (no frameworks or build step)
- localStorage for saving habits and the theme choice
- `prefers-color-scheme` and `prefers-reduced-motion` media queries
- Inter font from Google Fonts
- Deployed on GitHub Pages

## Run it locally

No install needed. Open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

## Project structure

```
index.html   Page structure and the theme set-up script
style.css    Design tokens, light and dark values, layout and motion
app.js       Habit logic, rendering, theme toggle and quote loading
docs/        Screenshots for this README
```

## Built with

Built during the CodGen Frontend Development Internship (Habitly project).
