// Santa tracker frontend.
//
// Every 2 minutes: GET /api/santa → convert lat/lng to a spot on the map →
// move the beacon → update the current and next stop. No reloads.

const ENDPOINT = '/api/santa';
const POLL_MS = 2 * 60 * 1000;
const STALE_MS = 10 * 60 * 1000; // no fresh fix for 10 min → say so

// The map image is an equirectangular projection cropped to these latitudes
// (see scripts/build-map.mjs). Longitude spans the full -180..180.
const MAP = { latTop: 85, latBottom: -60 };

// Equirectangular means straight lines: longitude → x, latitude → y.
function toMapPercent(lat, lng) {
  const x = ((lng + 180) / 360) * 100;
  const y = ((MAP.latTop - lat) / (MAP.latTop - MAP.latBottom)) * 100;
  return { x, y };
}

const frame = document.querySelector('.frame');
const beacon = document.querySelector('.beacon');
const statusText = document.querySelector('.status__text');
const stops = {
  current: document.querySelector('[data-stop="current"]'),
  next: document.querySelector('[data-stop="next"]'),
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

let last = null;      // last record we drew
let lastLng = null;   // to spot a trip across the date line
let failed = false;   // last poll failed

async function poll() {
  try {
    const res = await fetch(ENDPOINT, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    failed = false;
    if (data.status === 'ok') render(data);
  } catch (err) {
    console.warn('Santa poll failed:', err);
    failed = true;
  }
  updateStatus();
}

function render(record) {
  const { lat, lng } = record.location;
  moveBeacon(lat, lng);
  setStop(stops.current, record.current);
  setStop(stops.next, record.next);
  last = record;
}

function moveBeacon(lat, lng) {
  const { x, y } = toMapPercent(lat, lng);
  const place = () => {
    beacon.style.setProperty('--x', `${x}%`);
    beacon.style.setProperty('--y', `${y}%`);
  };

  const first = lastLng === null;
  const crossesDateLine = !first && Math.abs(lng - lastLng) > 180;
  const unchanged = last && last.location.lat === lat && last.location.lng === lng;
  lastLng = lng;
  if (unchanged) return;

  if (first || reducedMotion.matches) {
    // Appear in place, no flight.
    beacon.classList.add('is-placing');
    place();
    beacon.getBoundingClientRect();
    beacon.classList.remove('is-placing');
    arrive();
  } else if (crossesDateLine) {
    // Gliding the long way across the whole map would mislead: fade out, jump, fade in.
    beacon.classList.add('is-hopping');
    setTimeout(() => {
      beacon.classList.add('is-placing');
      place();
      beacon.getBoundingClientRect();
      beacon.classList.remove('is-placing', 'is-hopping');
      arrive();
    }, 380);
  } else {
    place();
    setTimeout(arrive, 2200);
  }
}

function arrive() {
  beacon.classList.remove('is-arriving');
  beacon.getBoundingClientRect(); // restart the ping animation
  beacon.classList.add('is-arriving');
}

function setStop(el, stop) {
  const city = stop?.city || (el === stops.next ? 'Home to the North Pole' : '');
  const country = stop?.city ? stop.country || '' : '';
  const cityEl = el.querySelector('.stop__city');
  const countryEl = el.querySelector('.stop__country');
  if (cityEl.textContent === city && countryEl.textContent === country) return;

  cityEl.textContent = city;
  countryEl.textContent = country;
  const place = el.querySelector('.stop__place');
  place.classList.remove('is-changing');
  place.getBoundingClientRect();
  place.classList.add('is-changing');
}

function updateStatus() {
  let state;
  let text;
  if (!last) {
    state = failed ? 'offline' : 'waiting';
    text = failed ? 'Can’t reach the sleigh · retrying' : 'Waiting for Santa’s first signal';
  } else {
    const age = Date.now() - new Date(last.updatedAt).getTime();
    if (failed) {
      state = 'offline';
      text = `Connection lost · last seen ${timeFormat.format(new Date(last.updatedAt))}`;
    } else if (age > STALE_MS) {
      state = 'stale';
      text = `Last signal ${Math.round(age / 60000)} min ago`;
    } else {
      state = 'live';
      text = `Live · updated ${timeFormat.format(new Date(last.updatedAt))}`;
    }
  }
  frame.dataset.state = state;
  if (statusText.textContent !== text) statusText.textContent = text;
}

// Poll on a steady rhythm; check right away when the screen wakes up.
let timer;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(async () => { await poll(); schedule(); }, POLL_MS);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') poll().then(schedule);
});
setInterval(updateStatus, 30 * 1000); // keep "last signal N min ago" honest

poll().then(schedule);
