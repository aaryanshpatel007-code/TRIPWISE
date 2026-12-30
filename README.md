# TRIPWISE
TripWise is a responsive single-page travel planner built with HTML, CSS, and JavaScript. Search destinations, view live weather and 7-day forecasts, convert currencies, build day-wise itineraries with budget tracking, and save trips in LocalStorage using the Open-Meteo and Frankfurter APIs.
# TripWise — Smart Travel Planner

## Project Description
TripWise is a responsive, single-page travel planning web application built with HTML, CSS, and vanilla JavaScript. It combines real-time external API data with user-created itinerary and budget data stored locally in the browser, allowing users to plan and manage trips without full-page refreshes[cite: 1, 2].

## Problem Statement
Travelers often jump between separate apps to check destination weather, convert currencies, and organize daily activities. TripWise brings all of these into one lightweight dashboard so users can research a city, convert their budget, build a day-wise itinerary, and save multiple trips in one place[cite: 1, 2].

## Features
- **Destination Search (Debounced & Race-Safe):** Search for cities worldwide with a 300ms debounce and `AbortController` request cancellation to prevent older responses from overwriting newer ones[cite: 1].
- **Live Weather & 7-Day Forecast:** Displays current temperature, weather condition, humidity, wind speed, and a 7-day forecast with rain probability[cite: 1].
- **Currency Converter:** Converts amounts between currencies (e.g., INR, USD, EUR, GBP) with input validation, timeout handling, fallback endpoints, and exchange-rate display[cite: 1, 2].
- **Day-Wise Itinerary Builder:** Add, edit, and delete activities grouped by date and sorted by start time, with category and date filtering support[cite: 1].
- **Overlapping Activity Detection:** Warns users when two activities on the same date have conflicting time slots[cite: 1].
- **Budget Tracking:** Automatically calculates daily and total estimated costs across activities[cite: 1].
- **Destination Comparison:** Compare two cities side-by-side (current weather, daily high/low, and timezone)[cite: 1].
- **Saved Trips & Persistence:** Save, load, and delete complete trips using `localStorage` with corrupted-data protection[cite: 1].
- **Dark Mode Support:** Theme preference is saved in `localStorage`[cite: 1, 3].
- **Loading, Error & Empty States:** Provides feedback and retry buttons for failed API requests, plus toast notifications for user actions[cite: 1].

## APIs Used
- **Open-Meteo Geocoding API:** City search, coordinates, country, and timezone lookup (`https://geocoding-api.open-meteo.com/v1/search`)[cite: 1]
- **Open-Meteo Weather API:** Current weather and 7-day forecast (`https://api.open-meteo.com/v1/forecast`)[cite: 1]
- **Frankfurter Currency API:** Live exchange rates and currency conversion (`https://api.frankfurter.dev/v1/latest` with fallback to `https://api.frankfurter.app/latest`)[cite: 1]

## How to Run the Project
1. Clone or download this repository.
2. Open `index.html` in any modern web browser (no build tools or API keys required)[cite: 2].
3. Search for a city in the top search bar to load weather, currency conversion, and itinerary tools[cite: 1, 2].

## Responsive Behaviour
- **Desktop:** Two-column layout with a fixed left sidebar (`Dashboard`, `Saved Trips`, `Settings`) and a main workspace[cite: 2, 3].
- **Mobile (`≤ 768px`):** The sidebar stacks into a top horizontal bar, and the forecast grid adapts to 2 columns for smaller screens[cite: 3].

## Technical Highlights
- **DOM Manipulation & Event Delegation:** Dynamic rendering of search results, weather cards, forecast grids, activity lists, and saved trips using event delegation (`data-id` attributes)[cite: 1].
- **Asynchronous JavaScript:** Uses `async/await`, `fetch`, `Promise.allSettled`, `AbortController`, and retry handlers[cite: 1].
- **LocalStorage Management:** Safely reads/writes saved trips, last active trip ID, and theme preference with `try/catch` error handling[cite: 1].
- **Validation & Security:** Validates form inputs (positive numbers, end time after start time, required fields) and escapes dynamic text with `escapeHtml()`[cite: 1].

## Known Limitations
- All user data is stored locally in the browser's `localStorage`; clearing browser data removes saved trips[cite: 1].
- Requires an active internet connection for destination search, weather, and currency conversion[cite: 1].
- Some UI controls referenced in `app.js` (such as comparison inputs, itinerary filter controls, and the theme toggle button) can be wired directly into `index.html` as a future enhancement[cite: 1, 2].

## Future Improvements
- Add the destination comparison inputs, date/category filter bar, and theme toggle button to the HTML interface[cite: 1, 2].
- Support exporting and printing itineraries.
- Add drag-and-drop activity reordering and multi-destination trips.
- Include interactive map previews for selected cities.

## Screenshots
*(Add screenshots of your Dashboard, Itinerary, and Saved Trips views here once deployed.)*

## Live Demo
Deployed via GitHub Pages: `https://aaryanshpatel007-code.github.io/TRIPWISE/`
