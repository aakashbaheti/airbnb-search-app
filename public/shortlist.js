const form = document.querySelector('#trip-form');
const memberNameInput = document.querySelector('#member-name');
const tripCodeInput = document.querySelector('#trip-code');
const grid = document.querySelector('#shortlist-grid');
const statusMessage = document.querySelector('#shortlist-status');
const resultCount = document.querySelector('#shortlist-count');

function setStatus(message, state = '') {
  statusMessage.textContent = message;
  statusMessage.className = state ? `status is-${state}` : 'status';
  statusMessage.setAttribute('aria-busy', String(state === 'loading'));
}

function makeShortlistCard(listing) {
  const card = document.createElement('article');
  card.className = 'listing-card shortlist-card';
  card.dataset.listingId = listing.listingId;

  const photo = document.createElement('div');
  photo.className = 'listing-photo';
  const image = document.createElement('img');
  image.loading = 'lazy';
  image.alt = listing.name;
  let imageUrl = '';
  if (listing.imageUrl) {
    try {
      const parsedImageUrl = new URL(listing.imageUrl);
      if (parsedImageUrl.protocol === 'https:') imageUrl = parsedImageUrl.href;
    } catch {
      imageUrl = '';
    }
  }
  image.src = imageUrl || '/images/listing-placeholder.svg';
  if (imageUrl) {
    image.addEventListener('error', () => {
      image.alt = 'Listing photo unavailable';
      image.src = '/images/listing-placeholder.svg';
    }, { once: true });
  }
  photo.append(image);

  const details = document.createElement('div');
  details.className = 'listing-details';
  const text = document.createElement('div');
  const name = document.createElement('h3');
  name.className = 'listing-name';
  name.textContent = listing.name;
  name.title = listing.name;
  const location = document.createElement('p');
  location.className = 'listing-location';
  location.textContent = listing.market || 'Location not listed';
  text.append(name, location);

  const price = document.createElement('p');
  price.className = 'listing-price';
  price.textContent = `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(listing.price)} per night`;
  details.append(text, price);

  const votes = document.createElement('p');
  votes.className = 'shortlist-votes';
  votes.textContent = `${listing.voteCount} ${listing.voteCount === 1 ? 'vote' : 'votes'}`;

  const voters = document.createElement('p');
  voters.className = 'shortlist-voter-names';
  const voterNames = Array.isArray(listing.voters) ? listing.voters : [];
  voters.textContent = `Voters: ${voterNames.join(', ') || 'No votes yet'}`;

  const actions = document.createElement('div');
  actions.className = 'shortlist-actions';
  const voteButton = document.createElement('button');
  voteButton.className = 'shortlist-action shortlist-vote-button';
  voteButton.type = 'button';
  voteButton.dataset.action = 'vote';
  voteButton.setAttribute('aria-label', `Vote for ${listing.name}`);
  voteButton.textContent = 'Vote';
  const removeButton = document.createElement('button');
  removeButton.className = 'shortlist-action shortlist-remove-button';
  removeButton.type = 'button';
  removeButton.dataset.action = 'remove';
  removeButton.setAttribute('aria-label', `Remove ${listing.name} from this trip`);
  removeButton.textContent = 'Remove';
  actions.append(voteButton, removeButton);

  card.append(photo, details, votes, voters, actions);
  return card;
}

async function loadShortlist() {
  const tripId = tripCodeInput.value.trim();
  grid.replaceChildren();
  resultCount.textContent = '';
  setStatus('Loading your trip shortlist…', 'loading');

  try {
    const params = new URLSearchParams({ tripId });
    const response = await fetch(`/api/shortlist?${params}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The trip shortlist could not be loaded.');

    const listings = result.listings || [];
    resultCount.textContent = `${listings.length} ${listings.length === 1 ? 'stay' : 'stays'}`;
    if (!listings.length) {
      setStatus('No stays saved yet. Search for a place and choose Save to Trip.', 'empty');
      return;
    }
    setStatus('');
    grid.replaceChildren(...listings.map(makeShortlistCard));
  } catch (error) {
    setStatus(error.message || 'The trip shortlist could not be loaded. Please try again.', 'error');
  }
}

grid.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button || !['vote', 'remove'].includes(button.dataset.action)) return;

  const tripId = tripCodeInput.value.trim();
  const listingId = button.closest('.shortlist-card').dataset.listingId;
  const method = button.dataset.action === 'vote' ? 'POST' : 'DELETE';
  const url = method === 'POST' ? '/api/shortlist/vote' : '/api/shortlist';
  const payload = { tripId, listingId };
  if (method === 'POST') payload.memberName = memberNameInput.value.trim();

  button.disabled = true;
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The shortlist could not be updated.');
    await loadShortlist();
  } catch (error) {
    button.disabled = false;
    setStatus(error.message || 'The shortlist could not be updated. Please try again.', 'error');
  }
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const memberName = memberNameInput.value.trim();
  const tripId = tripCodeInput.value.trim();
  if (!memberName || !tripId) return;

  localStorage.setItem('groupStayMemberName', memberName);
  localStorage.setItem('groupStayTripId', tripId);
  loadShortlist();
});

memberNameInput.value = localStorage.getItem('groupStayMemberName') || '';
tripCodeInput.value = localStorage.getItem('groupStayTripId') || '';
if (memberNameInput.value.trim() && tripCodeInput.value.trim()) loadShortlist();
