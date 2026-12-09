// This page only draws what MongoDB already calculated. See routes/dashboard.js for the math.
const form = document.querySelector('#dashboard-form');
const tripCodeInput = document.querySelector('#trip-code');
const marketSelect = document.querySelector('#market');
const groupSizeInput = document.querySelector('#group-size');
const statusMessage = document.querySelector('#dashboard-status');
const content = document.querySelector('#dashboard-content');

let loadedTripId = null; // the trip the market menu belongs to
let latestRequest = 0; // so a slow, older response never replaces a newer one

function setStatus(message, state = '') {
  statusMessage.textContent = message;
  statusMessage.className = state ? `status is-${state}` : 'status';
  statusMessage.setAttribute('aria-busy', String(state === 'loading'));
}

function setText(selector, text) {
  document.querySelector(selector).textContent = text;
}

function formatMoney(amount, currency) {
  if (amount === null || amount === undefined) return '—';
  const options = currency
    ? { style: 'currency', currency, currencyDisplay: 'code' }
    : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  return new Intl.NumberFormat(undefined, options).format(amount);
}

function formatVotes(count) {
  return `${count} ${count === 1 ? 'vote' : 'votes'}`;
}

async function getJson(url) {
  const response = await fetch(url);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The dashboard could not be loaded.');
  return result;
}

function drawBars(selector, bars, emptyMessage) {
  const chart = document.querySelector(selector);
  if (!bars.length) {
    const empty = document.createElement('p');
    empty.className = 'chart-subtitle';
    empty.textContent = emptyMessage;
    chart.replaceChildren(empty);
    return;
  }

  // The longest bar is the largest value; every bar starts at zero.
  const largest = Math.max(...bars.map(bar => bar.value));
  chart.replaceChildren(...bars.map(bar => {
    const row = document.createElement('div');
    row.className = 'bar-row';
    row.tabIndex = 0;
    row.title = `${bar.label}: ${bar.text}`;

    const label = document.createElement('span');
    label.className = 'bar-label';
    label.textContent = bar.label;

    const track = document.createElement('span');
    track.className = 'bar-track';
    const fill = document.createElement('span');
    fill.className = 'bar-fill';
    fill.style.flexBasis = largest > 0 ? `${(bar.value / largest) * 100}%` : '0%';
    const value = document.createElement('span');
    value.className = 'bar-value';
    value.textContent = bar.text;
    track.append(fill, value);

    row.append(label, track);
    return row;
  }));
}

function drawTable(stays, currency) {
  document.querySelector('#stay-rows').replaceChildren(...stays.map(stay => {
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = stay.name;
    row.append(name);
    [
      formatMoney(stay.price, currency),
      stay.fitsGroup ? formatMoney(stay.pricePerPerson, currency) : 'Too small',
      stay.accommodates ?? '—',
      stay.voteCount
    ].forEach(text => {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    });
    return row;
  }));
}

function drawDashboard(data) {
  const { summary, mostVoted, currency, groupSize } = data;
  const travelers = `${groupSize} ${groupSize === 1 ? 'traveler' : 'travelers'}`;

  setText('#results-title', data.market || 'Location not listed');
  setText('#stat-saved', summary.savedStays);
  setText('#stat-saved-note', `${summary.staysThatFit} ${summary.staysThatFit === 1 ? 'fits' : 'fit'} ${travelers}`);
  setText('#stat-average', formatMoney(summary.averagePerPerson, currency));
  setText('#stat-lowest', formatMoney(summary.lowestPerPerson, currency));
  setText('#stat-voted', mostVoted ? mostVoted.names.join(' & ') : 'No votes yet');
  setText('#stat-voted-note', mostVoted
    ? `${formatVotes(mostVoted.voteCount)}${mostVoted.names.length > 1 ? ' each (tied)' : ''}`
    : '');
  setText('#cost-subtitle', `Split between ${travelers}, cheapest first${currency ? ` (${currency})` : ''}`);

  drawBars('#cost-chart', data.costChart.map(stay => ({
    label: stay.name,
    value: stay.pricePerPerson,
    text: formatMoney(stay.pricePerPerson, currency)
  })), `None of these stays sleeps ${travelers}. Try a smaller group size.`);

  drawBars('#vote-chart', data.voteChart.map(stay => ({
    label: stay.name,
    value: stay.voteCount,
    text: formatVotes(stay.voteCount)
  })), 'No votes yet.');

  drawTable(data.voteChart, currency);
  content.hidden = false;
}

function showEmpty() {
  content.hidden = true;
  setText('#results-title', 'Trip dashboard');
  setStatus('No stays saved for this trip code yet. Find a place in Search and choose Save to Trip.', 'empty');
}

async function loadMarkets(tripId) {
  const { markets } = await getJson(`/api/dashboard/markets?${new URLSearchParams({ tripId })}`);
  return markets;
}

function fillMarketMenu(markets) {
  const previous = marketSelect.value;
  marketSelect.replaceChildren(...markets.map(({ market, savedStays }) => {
    const label = market || 'Location not listed';
    return new Option(`${label} (${savedStays} ${savedStays === 1 ? 'stay' : 'stays'})`, market);
  }));
  if (!markets.length) marketSelect.replaceChildren(new Option('No saved stays', ''));
  marketSelect.disabled = !markets.length;
  return markets.some(({ market }) => market === previous) ? previous : null;
}

async function loadDashboard() {
  const tripId = tripCodeInput.value.trim();
  if (!tripId || !form.reportValidity()) return;

  const request = ++latestRequest;
  setStatus('Asking the database…', 'loading');
  content.classList.add('is-refreshing');

  try {
    const markets = await loadMarkets(tripId);
    if (request !== latestRequest) return;

    const previous = fillMarketMenu(markets);
    if (!markets.length) {
      loadedTripId = tripId;
      showEmpty();
      return;
    }
    // Keep the chosen market while on the same trip; otherwise start with the one with most stays.
    marketSelect.value = loadedTripId === tripId && previous !== null ? previous : markets[0].market;
    loadedTripId = tripId;
    localStorage.setItem('groupStayTripId', tripId);

    const params = new URLSearchParams({
      tripId,
      market: marketSelect.value,
      groupSize: groupSizeInput.value
    });
    const data = await getJson(`/api/dashboard?${params}`);
    if (request !== latestRequest) return;

    setStatus(data.currency ? '' : 'This market may mix currencies, so compare these prices with care.');
    drawDashboard(data);
  } catch (error) {
    if (request !== latestRequest) return;
    content.hidden = true;
    setStatus(error.message || 'The dashboard could not be loaded. Please try again.', 'error');
  } finally {
    if (request === latestRequest) content.classList.remove('is-refreshing');
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  loadDashboard();
});
marketSelect.addEventListener('change', loadDashboard);
groupSizeInput.addEventListener('change', loadDashboard);

tripCodeInput.value = localStorage.getItem('groupStayTripId') || '';
if (tripCodeInput.value.trim()) {
  loadDashboard();
} else {
  setStatus('Enter your trip code to see how your saved stays compare.', 'empty');
}
