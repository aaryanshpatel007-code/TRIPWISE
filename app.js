const STORAGE_KEYS = {
  trips: 'tripwise_trips',
  lastTripId: 'tripwise_last_trip_id',
  theme: 'tripwise_theme'
};

function safeReadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (err) {
    console.warn('Corrupted localStorage for ' + key + ', resetting.', err);
    return fallback;
  }
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const state = {
  destination: null,
  weather: null,
  forecast: null,
  exchangeRate: null,
  activities: [],
  trips: safeReadStorage(STORAGE_KEYS.trips, []),
  activeTripId: localStorage.getItem(STORAGE_KEYS.lastTripId) || null,
  editingId: null,
  filters: {
    date: '',
    category: 'all'
  },
  theme: localStorage.getItem(STORAGE_KEYS.theme) || 'light'
};

let searchTimer = null;
let searchController = null;
let searchRequestId = 0;

function showToast(msg) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.remove('hidden');
  toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.remove('show');
    toast.classList.add('hidden');
  }, 2200);
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEYS.trips, JSON.stringify(state.trips));
  if (state.activeTripId) {
    localStorage.setItem(STORAGE_KEYS.lastTripId, String(state.activeTripId));
  } else {
    localStorage.removeItem(STORAGE_KEYS.lastTripId);
  }
}

function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.body.classList.toggle('dark-theme', state.theme === 'dark');
  localStorage.setItem(STORAGE_KEYS.theme, state.theme);
}

function getWeatherIcon(code) {
  const icons = {
    0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️', 45: '🌫️',
    51: '🌦️', 61: '🌧️', 71: '❄️', 80: '🌦️', 95: '⛈️'
  };
  return icons[code] || '🌡️';
}

function getWeatherDesc(code) {
  const descs = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Foggy', 51: 'Light drizzle', 61: 'Light rain', 71: 'Light snow',
    80: 'Light showers', 95: 'Thunderstorm'
  };
  return descs[code] || 'Unknown';
}

function timeToMinutes(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return null;
  const parts = hhmm.split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

// --- Destination Search (debounced + race-safe) ---
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const searchResults = document.getElementById('searchResults');

searchBtn.addEventListener('click', () => searchDestination(true));
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    searchDestination(true);
  }
});
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => searchDestination(false), 300);
});

async function searchDestination(isExplicitClick) {
  const query = searchInput.value.trim();
  if (query.length < 2) {
    if (isExplicitClick) showToast('Enter at least 2 characters');
    searchResults.classList.add('hidden');
    return;
  }

  if (searchController) searchController.abort();
  searchController = new AbortController();
  const reqId = ++searchRequestId;

  searchResults.innerHTML = '<p>Searching...</p>';
  searchResults.classList.remove('hidden');

  try {
    const url =
      'https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(query) +
      '&count=5&language=en';
    const res = await fetch(url, { signal: searchController.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();

    if (reqId !== searchRequestId) return;

    if (!data.results || data.results.length === 0) {
      searchResults.innerHTML = '<p>No destinations found</p>';
      return;
    }

    searchResults.innerHTML = '';
    data.results.forEach((city) => {
      const div = document.createElement('div');
      div.className = 'result-item';
      div.dataset.name = city.name;
      div.dataset.country = city.country || '';
      div.textContent =
        city.name +
        (city.country ? ', ' + city.country : '') +
        (city.admin1 ? ' (' + city.admin1 + ')' : '');
      div.addEventListener('click', () => selectDestination(city));
      searchResults.appendChild(div);
    });
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (reqId !== searchRequestId) return;
    searchResults.innerHTML =
      '<p>Search failed. <button type="button" id="retrySearchBtn">Retry</button></p>';
    const retryBtn = document.getElementById('retrySearchBtn');
    if (retryBtn) retryBtn.addEventListener('click', () => searchDestination(true));
  }
}

async function selectDestination(city) {
  state.destination = city;
  searchResults.classList.add('hidden');
  searchInput.value = city.name + (city.country ? ', ' + city.country : '');

  document.getElementById('destTitle').textContent = city.name;
  document.getElementById('destInfo').textContent =
    (city.country || '') +
    ' | Lat: ' + city.latitude +
    ', Lon: ' + city.longitude +
    (city.timezone ? ' | ' + city.timezone : '');

  ['weatherSection', 'currencySection', 'itinerarySection', 'saveSection'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  });

  await fetchWeather(city.latitude, city.longitude, city.timezone || 'auto');
  showToast('Destination loaded!');
}

// --- Weather ---
async function fetchWeather(lat, lon, timezone) {
  const weatherInfo = document.getElementById('weatherInfo');
  const forecastDiv = document.getElementById('forecast');
  weatherInfo.innerHTML = '<p>Loading weather information...</p>';
  forecastDiv.innerHTML = '';

  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=' + lat +
      '&longitude=' + lon +
      '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=' + encodeURIComponent(timezone || 'auto');

    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();

    state.weather = data.current;
    state.forecast = data.daily;

    weatherInfo.innerHTML =
      '<p><strong>Temp:</strong> ' + data.current.temperature_2m + '°C</p>' +
      '<p><strong>Condition:</strong> ' + getWeatherIcon(data.current.weather_code) + ' ' +
      escapeHtml(getWeatherDesc(data.current.weather_code)) + '</p>' +
      '<p><strong>Humidity:</strong> ' + data.current.relative_humidity_2m + '%</p>' +
      '<p><strong>Wind:</strong> ' + data.current.wind_speed_10m + ' km/h</p>';

    const days = Math.min(7, (data.daily && data.daily.time ? data.daily.time.length : 0));
    for (let i = 0; i < days; i++) {
      const date = new Date(data.daily.time[i] + 'T00:00:00');
      const dayName = date.toLocaleDateString('en', { weekday: 'short' });
      const rain = data.daily.precipitation_probability_max
        ? data.daily.precipitation_probability_max[i]
        : null;

      const div = document.createElement('div');
      div.className = 'forecast-day';
      div.innerHTML =
        '<p><strong>' + escapeHtml(dayName) + '</strong></p>' +
        '<p>' + getWeatherIcon(data.daily.weather_code[i]) + '</p>' +
        '<p>' + data.daily.temperature_2m_max[i] + '° / ' + data.daily.temperature_2m_min[i] + '°C</p>' +
        (rain !== null && rain !== undefined ? '<p>🌧️ ' + rain + '%</p>' : '');
      forecastDiv.appendChild(div);
    }
  } catch (err) {
    console.error('Weather fetch error:', err);
    weatherInfo.innerHTML =
      '<p>Weather unavailable. <button type="button" id="retryWeatherBtn">Retry</button></p>';
    const retryBtn = document.getElementById('retryWeatherBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => fetchWeather(lat, lon, timezone));
    }
  }
}


const convertBtn = document.getElementById('convertBtn');
convertBtn.addEventListener('click', convertCurrency);

async function convertCurrency() {
  const amount = parseFloat(document.getElementById('amount').value);
  const from = document.getElementById('fromCurr').value.trim().toUpperCase();
  const to = document.getElementById('toCurr').value.trim().toUpperCase();
  const result = document.getElementById('conversionResult');

  if (!Number.isFinite(amount) || amount <= 0) {
    result.textContent = 'Enter a valid amount greater than 0';
    return;
  }
  if (!from || !to) {
    result.textContent = 'Select both currencies';
    return;
  }
  if (from === to) {
    result.textContent = 'Select different currencies';
    return;
  }

  convertBtn.disabled = true;
  result.textContent = 'Converting...';

  const endpoints = [
    'https://api.frankfurter.dev/v1/latest?amount=' + encodeURIComponent(amount) + '&from=' + from + '&to=' + to,
    'https://api.frankfurter.app/latest?amount=' + encodeURIComponent(amount) + '&from=' + from + '&to=' + to
  ];

  let data = null;
  let lastError = null;

  for (const url of endpoints) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (json && json.rates && typeof json.rates[to] === 'number') {
        data = json;
        break;
      }
      throw new Error('Missing rate for ' + to);
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  convertBtn.disabled = false;

  if (!data) {
    console.error('Currency conversion error:', lastError);
    const reason =
      lastError && lastError.name === 'AbortError'
        ? 'Request timed out'
        : (lastError && lastError.message) || 'Network error';
    result.innerHTML =
      'Conversion failed: ' + escapeHtml(reason) +
      ' <button type="button" id="retryConvertBtn">Retry</button>';
    const retryBtn = document.getElementById('retryConvertBtn');
    if (retryBtn) retryBtn.addEventListener('click', convertCurrency);
    return;
  }

  state.exchangeRate = data;
  const converted = data.rates[to];
  const unitRate = converted / amount;
  result.innerHTML =
    '<p><strong>' + amount + ' ' + from + ' = ' + converted.toFixed(2) + ' ' + to + '</strong></p>' +
    '<p>Rate: 1 ' + from + ' = ' + unitRate.toFixed(4) + ' ' + to +
    (data.date ? ' (as of ' + escapeHtml(data.date) + ')' : '') + '</p>';
}


const compareBtn = document.getElementById('compareBtn');
if (compareBtn) {
  compareBtn.addEventListener('click', compareDestinations);
}

async function fetchCitySnapshot(name) {
  const geoRes = await fetch(
    'https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) + '&count=1&language=en'
  );
  if (!geoRes.ok) throw new Error('Geocoding failed');
  const geoData = await geoRes.json();
  const city = geoData.results && geoData.results[0];
  if (!city) throw new Error('City not found');

  const wxRes = await fetch(
    'https://api.open-meteo.com/v1/forecast?latitude=' + city.latitude +
    '&longitude=' + city.longitude +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=' +
    encodeURIComponent(city.timezone || 'auto')
  );
  if (!wxRes.ok) throw new Error('Weather failed');
  const wxData = await wxRes.json();

  return {
    name: city.name,
    country: city.country || '',
    timezone: city.timezone || 'auto',
    temp: wxData.current ? wxData.current.temperature_2m : null,
    code: wxData.current ? wxData.current.weather_code : null,
    maxToday: wxData.daily && wxData.daily.temperature_2m_max ? wxData.daily.temperature_2m_max[0] : null,
    minToday: wxData.daily && wxData.daily.temperature_2m_min ? wxData.daily.temperature_2m_min[0] : null
  };
}

async function compareDestinations() {
  const aName = (document.getElementById('compareCityA')?.value || '').trim();
  const bName = (document.getElementById('compareCityB')?.value || '').trim();
  const box = document.getElementById('compareResults');
  if (!box) return;

  if (!aName || !bName) {
    showToast('Enter two cities to compare');
    return;
  }

  box.innerHTML = '<p>Comparing destinations...</p>';
  const [resA, resB] = await Promise.allSettled([fetchCitySnapshot(aName), fetchCitySnapshot(bName)]);

  const renderCard = (label, outcome) => {
    if (outcome.status === 'rejected') {
      return '<div class="card"><h4>' + escapeHtml(label) + '</h4><p>Could not load comparison data.</p></div>';
    }
    const d = outcome.value;
    return (
      '<div class="card">' +
      '<h4>' + escapeHtml(d.name) + (d.country ? ', ' + escapeHtml(d.country) : '') + '</h4>' +
      '<p><strong>Now:</strong> ' + getWeatherIcon(d.code) + ' ' + d.temp + '°C</p>' +
      '<p><strong>Today:</strong> ' + d.maxToday + '° / ' + d.minToday + '°C</p>' +
      '<p><strong>Timezone:</strong> ' + escapeHtml(d.timezone) + '</p>' +
      '</div>'
    );
  };

  box.innerHTML = renderCard(aName, resA) + renderCard(bName, resB);
}

// --- Itinerary & Budget ---
const activityList = document.getElementById('activityList');
const filterDateInput = document.getElementById('filterDate');
const filterCategorySelect = document.getElementById('filterCategory');

if (filterDateInput) {
  filterDateInput.addEventListener('change', (e) => {
    state.filters.date = e.target.value;
    renderActivities();
  });
}
if (filterCategorySelect) {
  filterCategorySelect.addEventListener('change', (e) => {
    state.filters.category = e.target.value;
    renderActivities();
  });
}

document.getElementById('addActivityBtn').addEventListener('click', () => {
  state.editingId = null;
  document.getElementById('modalTitle').textContent = 'Add Activity';
  document.getElementById('activityForm').reset();
  document.getElementById('activityModal').classList.remove('hidden');
});

document.getElementById('cancelModal').addEventListener('click', () => {
  document.getElementById('activityModal').classList.add('hidden');
});

document.getElementById('activityForm').addEventListener('submit', (e) => {
  e.preventDefault();

  const costVal = parseFloat(document.getElementById('actCost').value);
  const act = {
    id: state.editingId || Date.now(),
    date: document.getElementById('actDate').value,
    start: document.getElementById('actStart').value,
    end: document.getElementById('actEnd').value,
    title: document.getElementById('actTitle').value.trim(),
    location: document.getElementById('actLocation').value.trim(),
    category: document.getElementById('actCategory').value,
    cost: Number.isFinite(costVal) && costVal >= 0 ? costVal : 0,
    notes: document.getElementById('actNotes').value.trim()
  };

  if (!act.title || !act.date || !act.start || !act.end) {
    showToast('Fill in title, date, start, and end time');
    return;
  }

  const startMin = timeToMinutes(act.start);
  const endMin = timeToMinutes(act.end);
  if (startMin === null || endMin === null || endMin <= startMin) {
    showToast('End time must be after start time');
    return;
  }

  const overlapping = state.activities.some((other) => {
    if (other.id === act.id || other.date !== act.date) return false;
    const oStart = timeToMinutes(other.start);
    const oEnd = timeToMinutes(other.end);
    if (oStart === null || oEnd === null) return false;
    return startMin < oEnd && endMin > oStart;
  });

  if (overlapping) {
    showToast('Warning: overlaps with another activity on this date');
  }

  if (state.editingId) {
    const idx = state.activities.findIndex((a) => a.id === state.editingId);
    if (idx !== -1) state.activities[idx] = act;
    showToast('Activity updated!');
  } else {
    state.activities.push(act);
    showToast('Activity added!');
  }

  document.getElementById('activityModal').classList.add('hidden');
  renderActivities();
});

activityList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn) return;
  const id = Number(btn.dataset.id);

  if (btn.classList.contains('delete-btn')) {
    state.activities = state.activities.filter((a) => a.id !== id);
    renderActivities();
    showToast('Activity deleted');
  } else if (btn.classList.contains('edit-btn')) {
    const act = state.activities.find((a) => a.id === id);
    if (!act) return;
    state.editingId = id;
    document.getElementById('modalTitle').textContent = 'Edit Activity';
    document.getElementById('actDate').value = act.date;
    document.getElementById('actStart').value = act.start;
    document.getElementById('actEnd').value = act.end;
    document.getElementById('actTitle').value = act.title;
    document.getElementById('actLocation').value = act.location;
    document.getElementById('actCategory').value = act.category;
    document.getElementById('actCost').value = act.cost;
    document.getElementById('actNotes').value = act.notes || '';
    document.getElementById('activityModal').classList.remove('hidden');
  }
});

function renderBudgetSummary(items) {
  const el = document.getElementById('budgetSummary');
  if (!el) return;
  const total = items.reduce((sum, a) => sum + (Number(a.cost) || 0), 0);
  el.textContent = 'Activities: ' + items.length + ' | Total Estimated Cost: ' + total.toFixed(2);
}

function renderActivities() {
  const filtered = state.activities
    .filter((a) => {
      if (state.filters.date && a.date !== state.filters.date) return false;
      if (state.filters.category !== 'all' && a.category !== state.filters.category) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.start.localeCompare(b.start);
    });

  renderBudgetSummary(filtered);
  activityList.innerHTML = '';

  if (filtered.length === 0) {
    activityList.innerHTML = '<p>No activities yet. Click "+ Add Activity" to start planning!</p>';
    return;
  }

  const grouped = {};
  filtered.forEach((act) => {
    if (!grouped[act.date]) grouped[act.date] = [];
    grouped[act.date].push(act);
  });

  Object.keys(grouped).forEach((date) => {
    const dayItems = grouped[date];
    const dayTotal = dayItems.reduce((sum, a) => sum + (Number(a.cost) || 0), 0);

    const dateHeader = document.createElement('h4');
    const formattedDate = new Date(date + 'T00:00:00').toLocaleDateString('en', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    dateHeader.textContent = formattedDate + ' (Total: ' + dayTotal.toFixed(2) + ')';
    activityList.appendChild(dateHeader);

    dayItems.forEach((act) => {
      const card = document.createElement('div');
      card.className = 'activity-card';
      card.innerHTML =
        '<button type="button" class="delete-btn" data-id="' + act.id + '">Delete</button>' +
        '<button type="button" class="edit-btn" data-id="' + act.id + '">Edit</button>' +
        '<p><strong>' + escapeHtml(act.title) + '</strong> — ' +
        escapeHtml(act.start) + ' to ' + escapeHtml(act.end) + '</p>' +
        '<p>📍 ' + escapeHtml(act.location) + ' | 🏷️ ' + escapeHtml(act.category) +
        ' | 💰 ' + Number(act.cost || 0).toFixed(2) + '</p>' +
        (act.notes ? '<p><em>📝 ' + escapeHtml(act.notes) + '</em></p>' : '');
      activityList.appendChild(card);
    });
  });
}


const savedTripsList = document.getElementById('savedTripsList');

document.getElementById('saveTripBtn').addEventListener('click', () => {
  const name = document.getElementById('tripName').value.trim();
  if (!name) {
    showToast('Enter a trip name');
    return;
  }

  const trip = {
    id: Date.now(),
    name,
    destination: state.destination,
    activities: state.activities.slice(),
    savedAt: new Date().toISOString()
  };

  state.trips.push(trip);
  state.activeTripId = trip.id;
  saveToStorage();
  document.getElementById('tripName').value = '';
  showToast('Trip saved!');
});

savedTripsList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn) return;
  const id = Number(btn.dataset.id);

  if (btn.classList.contains('load-btn')) {
    const trip = state.trips.find((t) => t.id === id);
    if (!trip) return;
    applyTripToState(trip);
    document.querySelector('[data-view="dashboard"]').click();
    showToast('Trip loaded!');
  } else if (btn.classList.contains('delete-btn')) {
    state.trips = state.trips.filter((t) => t.id !== id);
    if (Number(state.activeTripId) === id) state.activeTripId = null;
    saveToStorage();
    loadSavedTrips();
    showToast('Trip deleted');
  }
});

function applyTripToState(trip) {
  state.destination = trip.destination || null;
  state.activities = Array.isArray(trip.activities) ? trip.activities.slice() : [];
  state.activeTripId = trip.id;
  saveToStorage();

  if (trip.destination) {
    document.getElementById('destTitle').textContent = trip.destination.name;
    document.getElementById('destInfo').textContent =
      (trip.destination.country || '') +
      ' | Lat: ' + trip.destination.latitude +
      ', Lon: ' + trip.destination.longitude;
    ['weatherSection', 'currencySection', 'itinerarySection', 'saveSection'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('hidden');
    });
    fetchWeather(trip.destination.latitude, trip.destination.longitude, trip.destination.timezone || 'auto');
  }
  renderActivities();
}

function loadSavedTrips() {
  savedTripsList.innerHTML = '';

  if (state.trips.length === 0) {
    savedTripsList.innerHTML = '<p>No saved trips yet</p>';
    return;
  }

  state.trips.forEach((trip) => {
    const div = document.createElement('div');
    div.className = 'saved-trip';
    const destName = trip.destination ? trip.destination.name : 'Unknown';
    const actCount = Array.isArray(trip.activities) ? trip.activities.length : 0;
    div.innerHTML =
      '<h4>' + escapeHtml(trip.name) + '</h4>' +
      '<p>📍 ' + escapeHtml(destName) + ' | 📅 ' +
      escapeHtml(new Date(trip.savedAt).toLocaleDateString()) + '</p>' +
      '<p>📝 ' + actCount + ' activities</p>' +
      '<button type="button" class="load-btn" data-id="' + trip.id + '">Load</button>' +
      '<button type="button" class="delete-btn" data-id="' + trip.id + '">Delete</button>';
    savedTripsList.appendChild(div);
  });
}


document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const viewEl = document.getElementById(btn.dataset.view + 'View');
    if (viewEl) viewEl.classList.add('active');
    if (btn.dataset.view === 'saved') loadSavedTrips();
  });
});

const themeToggle = document.getElementById('themeToggle');
if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    showToast('Theme: ' + state.theme);
  });
}

document.getElementById('clearData').addEventListener('click', () => {
  if (confirm('Delete all saved trips?')) {
    state.trips = [];
    state.activeTripId = null;
    saveToStorage();
    loadSavedTrips();
    showToast('All data cleared');
  }
});


applyTheme(state.theme);
renderActivities();
loadSavedTrips();
if (state.activeTripId) {
  const lastTrip = state.trips.find((t) => String(t.id) === String(state.activeTripId));
  if (lastTrip) applyTripToState(lastTrip);
}