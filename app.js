const CONFIG = {
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbygN7Bm0w0N7a1fXA7Z13fuwW0WZeUcWYlmT64Z2f6-_wP20DDfP941oHWwQISgeiQ8TQ/exec",
  SECRET_TOKEN: "19830225",
  TIMEZONE: "America/Montevideo",
  LAT: -34.9011,
  LON: -56.1645,
  DATA_REFRESH_MS: 5 * 60 * 1000,    // 5 minutes
  WEATHER_REFRESH_MS: 30 * 60 * 1000, // 30 minutes
  IDLE_TIMEOUT_MS: 3 * 60 * 1000,   // Inicia tras 3 minutos sin tocar
  SLIDE_INTERVAL_MS: 15 * 1000,      // Cambia de foto cada 15 segundos
  QUIET_START_HOUR: 23, // 23:00 (11 PM)
  QUIET_END_HOUR: 7     // 07:00 (7 AM)
};

function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString("es-UY", {
    timeZone: CONFIG.TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const dateStr = now.toLocaleDateString("es-UY", {
    timeZone: CONFIG.TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long"
  });

  document.getElementById("clock").textContent = timeStr;
  document.getElementById("date").textContent = dateStr;
  document.getElementById("ss-clock").textContent = timeStr;
  document.getElementById("ss-date").textContent = dateStr;
}

// 2. Clima vía Open-Meteo
const WEATHER_ICONS = {
  0: "☀️", 1: "🌤️", 2: "⛅", 3: "☁️",
  45: "🌫️", 48: "🌫️",
  51: "🌦️", 53: "🌦️", 55: "🌧️",
  61: "🌧️", 63: "🌧️", 65: "🌧️",
  80: "🌦️", 81: "🌧️", 82: "⛈️",
  95: "⛈️", 96: "⛈️", 99: "⛈️"
};

async function fetchWeather() {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${CONFIG.LAT}&longitude=${CONFIG.LON}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=${encodeURIComponent(CONFIG.TIMEZONE)}&forecast_days=1`;
    const res = await fetch(url);
    const data = await res.json();

    const temp = Math.round(data.current.temperature_2m);
    const code = data.current.weather_code;
    const max = Math.round(data.daily.temperature_2m_max[0]);
    const min = Math.round(data.daily.temperature_2m_min[0]);

    document.getElementById("weather-icon").textContent = WEATHER_ICONS[code] || "🌡️";
    document.getElementById("weather-temp").textContent = `${temp}°`;
    document.getElementById("weather-meta").textContent = `Montevideo • ${min}° / ${max}°`;
  } catch (err) {
    document.getElementById("weather-meta").textContent = "Clima no disponible";
  }
}

// 3. Sincronización de Calendario y Lista de Compras
async function fetchDashboardData() {
  const statusEl = document.getElementById("sync-status");
  try {
    const url = `${CONFIG.APPS_SCRIPT_URL}?token=${encodeURIComponent(CONFIG.SECRET_TOKEN)}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    renderEvents(data.events || []);
    renderShoppingList(data.shoppingList || []);
    photoUrls = data.photos || [];
    shufflePhotos();

    const timeStr = new Date().toLocaleTimeString("es-UY", {
      timeZone: CONFIG.TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    statusEl.textContent = `Sincronizado ${timeStr}`;
  } catch (err) {
    statusEl.textContent = `Error de sincronización: ${err.message}`;
  }
}

function renderEvents(events) {
  const todayContainer = document.getElementById("today-events");
  const weekContainer = document.getElementById("week-events");
  todayContainer.innerHTML = "";
  weekContainer.innerHTML = "";

  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: CONFIG.TIMEZONE });
  const todayEvents = [];
  const upcomingByDay = {};

  events.forEach((ev) => {
    const startDate = new Date(ev.start);
    const dayKey = startDate.toLocaleDateString("en-CA", { timeZone: CONFIG.TIMEZONE });
    if (dayKey === todayKey) {
      todayEvents.push(ev);
    } else {
      if (!upcomingByDay[dayKey]) upcomingByDay[dayKey] = [];
      upcomingByDay[dayKey].push(ev);
    }
  });

  if (todayEvents.length === 0) {
    todayContainer.innerHTML = `<div class="empty-state">Sin eventos para hoy</div>`;
  } else {
    todayEvents.forEach((ev) => todayContainer.appendChild(createEventCard(ev)));
  }

  const dayKeys = Object.keys(upcomingByDay).sort();
  if (dayKeys.length === 0) {
    weekContainer.innerHTML = `<div class="empty-state">Sin eventos en los próximos 15 días</div>`;
  } else {
    dayKeys.forEach((key) => {
      const labelDate = new Date(`${key}T12:00:00`);
      const label = document.createElement("div");
      label.className = "day-group-label";
      label.textContent = labelDate.toLocaleDateString("es-UY", {
        timeZone: CONFIG.TIMEZONE,
        weekday: "long",
        day: "numeric",
        month: "short"
      });
      weekContainer.appendChild(label);
      upcomingByDay[key].forEach((ev) => weekContainer.appendChild(createEventCard(ev)));
    });
  }
}

function createEventCard(ev) {
  const card = document.createElement("div");
  card.className = "event-card";
  if (ev.color) card.style.borderLeftColor = ev.color;

  const timeText = ev.allDay
    ? "Todo el día"
    : new Date(ev.start).toLocaleTimeString("es-UY", {
        timeZone: CONFIG.TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });

  card.innerHTML = `
    <div class="event-time">${timeText} • ${escapeHtml(ev.calendar || "")}</div>
    <div class="event-title">${escapeHtml(ev.title)}</div>
  `;
  return card;
}

const STATUS_LABELS = {
  out: "Falta",
  low: "Poco",
  done: "Listo"
};

function renderShoppingList(items) {
  const listEl = document.getElementById("shopping-list");
  listEl.innerHTML = "";

  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state">La lista está vacía</div>`;
    return;
  }

  items.forEach((entry) => {
    const row = document.createElement("div");
    row.className = `shop-item ${entry.status === "done" ? "done" : ""}`;
    const badgeLabel = STATUS_LABELS[entry.status] || entry.status;
    row.innerHTML = `
      <span>${escapeHtml(entry.item)}</span>
      <span class="badge badge-${entry.status}">${badgeLabel}</span>
    `;
    row.addEventListener("click", () => postShoppingAction({ action: "toggle", row: entry.row }));
    listEl.appendChild(row);
  });
}

async function postShoppingAction(payload) {
  const statusEl = document.getElementById("sync-status");
  statusEl.textContent = "Guardando...";
  try {
    const res = await fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ token: CONFIG.SECRET_TOKEN, ...payload }),
      redirect: "follow"
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    renderShoppingList(data.shoppingList || []);
    statusEl.textContent = "Guardado";
  } catch (err) {
    statusEl.textContent = `Error al guardar: ${err.message}`;
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

// 4. Eventos de Interfaz
document.getElementById("add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  addItem("out");
});

document.getElementById("add-low-btn").addEventListener("click", () => addItem("low"));

function addItem(status) {
  const input = document.getElementById("item-input");
  const item = input.value.trim();
  if (!item) return;
  input.value = "";
  postShoppingAction({ action: "add", item, status });
}

document.getElementById("clear-done-btn").addEventListener("click", () => {
  postShoppingAction({ action: "clearDone" });
});

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const grid = document.getElementById("calendar-grid");
    grid.className = `calendar-grid view-${btn.dataset.view}`;
  });
});

// 5. Protector de Pantalla con Fotos de Google Drive
let photoUrls = [];
let currentPhotoIndex = 0;
let idleTimer = null;
let slideTimer = null;

function shufflePhotos() {
  for (let i = photoUrls.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [photoUrls[i], photoUrls[j]] = [photoUrls[j], photoUrls[i]];
  }
  currentPhotoIndex = 0;
}

function showNextPhoto() {
  if (photoUrls.length === 0) return;
  const img = document.getElementById("screensaver-img");
  img.style.opacity = "0";

  setTimeout(() => {
    img.src = photoUrls[currentPhotoIndex];
    currentPhotoIndex = (currentPhotoIndex + 1) % photoUrls.length;
    img.onload = () => {
      img.style.opacity = "1";
    };
  }, 300);
}

function isQuietHours() {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: CONFIG.TIMEZONE,
    hour: "2-digit",
    hour12: false
  }).format(new Date());

  const hour = Number(hourStr) % 24;
  const start = CONFIG.QUIET_START_HOUR;
  const end = CONFIG.QUIET_END_HOUR;

  if (start === end) return false;
  if (start < end) {
    return hour >= start && hour < end;
  }
  // Wraps across midnight (e.g., 23:00 to 07:00)
  return hour >= start || hour < end;
}

function startScreensaver(forceManual = false) {
  if (photoUrls.length === 0) return;
  if (!forceManual && isQuietHours()) return;

  const ss = document.getElementById("screensaver");
  if (!ss.classList.contains("hidden")) return;

  ss.classList.remove("hidden");
  showNextPhoto();
  clearInterval(slideTimer);
  slideTimer = setInterval(showNextPhoto, CONFIG.SLIDE_INTERVAL_MS);
}

function stopScreensaver() {
  const ss = document.getElementById("screensaver");
  if (!ss.classList.contains("hidden")) {
    ss.classList.add("hidden");
    clearInterval(slideTimer);
    slideTimer = null;
  }
  resetIdleTimer();
}

function resetIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(startScreensaver, CONFIG.IDLE_TIMEOUT_MS);
}

setInterval(() => {
  const isOpen = !document.getElementById("screensaver").classList.contains("hidden");
  if (isOpen && isQuietHours()) {
    stopScreensaver();
  }
}, 60 * 1000);

document.getElementById("screensaver").addEventListener("click", stopScreensaver);
["touchstart", "mousedown", "keydown"].forEach((evt) => {
  document.addEventListener(evt, () => {
    if (document.getElementById("screensaver").classList.contains("hidden")) {
      resetIdleTimer();
    }
  }, { passive: true });
});

resetIdleTimer();

// Inicio
updateClock();
setInterval(updateClock, 1000);
fetchWeather();
setInterval(fetchWeather, CONFIG.WEATHER_REFRESH_MS);
fetchDashboardData();
setInterval(fetchDashboardData, CONFIG.DATA_REFRESH_MS);
