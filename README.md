# Calorie Balance Tracker

A dependency-free, local-only calorie and weight tracking app. It uses plain HTML, CSS, and JavaScript only—no npm, React, Vite, Tailwind, Recharts, CDN, backend, or external packages.

## How to open the app

Open `index.html` directly in your browser:

- Double-click `index.html` from your file manager, or
- Use your browser's **File → Open File** menu and select `index.html`.

No install, build, server, or internet connection is required.

## Privacy and storage

This app has no backend and does not send data anywhere. Your profile, goals, and daily records are saved only in your current browser's `localStorage` on the device/browser profile where you use the app.

Because the data is browser-local:

- Clearing site data or browser storage can delete your records.
- Data entered in one browser or device will not automatically appear in another.
- Use CSV export if you want a backup outside the browser.

## Exporting CSV

Click the **Export CSV** button in the app header after adding at least one daily record. The app downloads `calorie-balance-records.csv` with:

- date
- calories consumed
- calories burned
- net calories
- optional body weight

## Features

- Manual daily entries for date, calories consumed, calories burned, and optional body weight.
- Profile and goal inputs for current weight, height, age, biological sex, activity level, optional body fat percentage, target weight, and target date.
- Dashboard calculations for BMI, Mifflin-St Jeor BMR, optional Katch-McArdle BMR, TDEE, weight estimates, and goal calories.
- Safety warnings for targets requiring more than a 1000 kcal/day deficit or more than 1% body weight loss per week.
- Simple inline SVG charts and a records table.
