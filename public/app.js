const form = document.querySelector('#search-form');
const locationInput = document.querySelector('#location');
const travelersInput = document.querySelector('#travelers');
const maxPriceInput = document.querySelector('#max-price');
const bedroomsInput = document.querySelector('#min-bedrooms');
const ratingInput = document.querySelector('#min-rating');
const currencyInput = document.querySelector('#currency');
const sortInput = document.querySelector('#sort-by');
const clearFiltersButton = document.querySelector('#clear-filters');
const grid = document.querySelector('#listing-grid');
const statusMessage = document.querySelector('#status');
const resultCount = document.querySelector('#result-count');
const resultsTitle = document.querySelector('#results-title');

function setStatus(message, state = '') {
  statusMessage.textContent = message;
  statusMessage.className = state ? `status is-${state}` : 'status';
  statusMessage.setAttribute('aria-busy', String(state === 'loading'));
}

function updateCurrencyRequirement() {
  const required = maxPriceInput.value !== ''
    || sortInput.value === 'price_asc'
    || sortInput.value === 'price_desc';
  currencyInput.required = required;
  currencyInput.setCustomValidity(
    required && !currencyInput.value
      ? 'Choose a currency to filter or sort prices safely.'
      : ''
  );
}

function makeListingCard(listing) {
  const card = document.createElement('article');
  card.className = 'listing-card';
  card.dataset.listingId = listing.id;

  const photo = document.createElement('div');
  photo.className = 'listing-photo';
  const image = document.createElement('img');
  image.loading = 'lazy';
  let photoUrl = '';
  if (listing.photo) {
    try {
      const parsedPhotoUrl = new URL(listing.photo);
      if (parsedPhotoUrl.protocol === 'https:') photoUrl = parsedPhotoUrl.href;
    } catch {
      photoUrl = '';
    }
  }
  image.alt = photoUrl ? listing.name : 'Listing photo unavailable';
  if (photoUrl) {
    image.addEventListener('error', () => {
      image.alt = 'Listing photo unavailable';
      image.src = '/images/listing-placeholder.svg';
    }, { once: true });
    image.src = photoUrl;
  } else {
    image.src = '/images/listing-placeholder.svg';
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
  location.textContent = [listing.neighborhood, listing.city].filter(Boolean).join(', ');

  text.append(name, location);

  const rating = document.createElement('div');
  rating.className = 'listing-rating';
  if (listing.rating === null) {
    rating.textContent = 'New';
  } else {
    const star = document.createElement('span');
    star.className = 'rating-star';
    star.setAttribute('aria-hidden', 'true');
    star.textContent = '★';
    rating.append(star, document.createTextNode(` ${(Math.round(listing.rating * 10) / 10).toFixed(1)}`));
  }

  details.append(text, rating);

  const features = document.createElement('p');
  features.className = 'listing-features';
  const capacity = listing.accommodates === null
    ? 'Capacity not listed'
    : `Sleeps ${listing.accommodates}`;
  const bedrooms = listing.bedrooms === null
    ? 'Bedrooms not listed'
    : `${listing.bedrooms} ${listing.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`;
  features.textContent = `${capacity} · ${bedrooms}`;

  const price = document.createElement('div');
  price.className = 'listing-price';
  if (listing.price === null || listing.pricePerPerson === null) {
    const unavailable = document.createElement('p');
    unavailable.className = 'price-unavailable';
    unavailable.textContent = 'Price unavailable';
    price.append(unavailable);
  } else {
    const formatAmount = amount => {
      const options = listing.currency
        ? { style: 'currency', currency: listing.currency, currencyDisplay: 'code', maximumFractionDigits: 2 }
        : { maximumFractionDigits: 2 };
      return new Intl.NumberFormat(undefined, options).format(amount);
    };
    const localCurrencyNote = listing.currency ? '' : ' (local currency)';

    const perPerson = document.createElement('span');
    perPerson.className = 'price-per-person';
    perPerson.textContent = `${formatAmount(listing.pricePerPerson)}${localCurrencyNote}`;

    const perPersonLabel = document.createElement('span');
    perPersonLabel.className = 'per-person-label';
    perPersonLabel.textContent = `per person / night · ${listing.travelers || 4} travelers`;

    const total = document.createElement('p');
    total.className = 'total-price';
    total.textContent = `${formatAmount(listing.price)}${localCurrencyNote} total / night`;
    price.append(perPerson, perPersonLabel, total);
  }

  const saveButton = document.createElement('button');
  saveButton.className = 'save-button';
  saveButton.type = 'button';
  saveButton.title = 'Save this listing to your trip shortlist.';
  saveButton.dataset.action = 'save-to-trip';
  saveButton.setAttribute('aria-label', `Save ${listing.name} to trip`);
  saveButton.innerHTML = '<span aria-hidden="true">♡</span> Save to Trip';

  const saveStatus = document.createElement('p');
  saveStatus.className = 'status save-status';
  saveStatus.setAttribute('role', 'status');
  saveStatus.setAttribute('aria-live', 'polite');

  card.append(photo, details, features, price, saveButton, saveStatus);
  return card;
}

grid.addEventListener('click', async event => {
  const button = event.target.closest('[data-action="save-to-trip"]');
  if (!button) return;

  const card = button.closest('.listing-card');
  const saveStatus = card.querySelector('.save-status');
  saveStatus.textContent = '';
  saveStatus.className = 'status save-status';

  const tripId = localStorage.getItem('groupStayTripId')?.trim();
  const memberName = localStorage.getItem('groupStayMemberName')?.trim();
  if (!tripId || !memberName) {
    saveStatus.textContent = 'Set your display name and trip code on the Shortlist page first.';
    saveStatus.className = 'status save-status is-error';
    return;
  }

  const listingId = card.dataset.listingId;
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const response = await fetch('/api/shortlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tripId, listingId, memberName })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'This listing could not be saved.');
    button.textContent = 'Saved!';
    button.title = 'This listing is saved to your trip shortlist.';
  } catch (error) {
    button.disabled = false;
    button.textContent = 'Try Again';
    button.title = error.message || 'This listing could not be saved.';
    saveStatus.textContent = button.title;
    saveStatus.className = 'status save-status is-error';
  }
});

async function searchListings() {
  const location = locationInput.value.trim();
  grid.replaceChildren();
  resultCount.textContent = '';
  setStatus('Finding stays for your crew…', 'loading');
  resultsTitle.textContent = location ? `Stays in ${location}` : 'Places to stay';

  try {
    const params = new URLSearchParams();
    if (location) params.set('location', location);
    params.set('travelers', travelersInput.value);
    params.set('minBedrooms', bedroomsInput.value || '0');
    if (maxPriceInput.value !== '') params.set('maxPricePerPerson', maxPriceInput.value);
    if (ratingInput.value !== '') params.set('minRating', ratingInput.value);
    if (currencyInput.value !== '') params.set('currency', currencyInput.value);
    params.set('sortBy', sortInput.value);
    const response = await fetch(`/api/listings?${params}`);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Listings could not be loaded.');
    }

    resultCount.textContent = `Showing ${result.listings.length} of ${result.total} matching stays`;
    if (!result.listings.length) {
      setStatus('No stays match those filters yet. Try another location or loosen a filter.', 'empty');
      return;
    }

    setStatus('');
    grid.replaceChildren(...result.listings.map(listing => makeListingCard({
      ...listing,
      travelers: result.travelers
    })));
  } catch (error) {
    setStatus(error.message || 'Listings could not be loaded. Please try again.', 'error');
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  searchListings();
});

maxPriceInput.addEventListener('input', updateCurrencyRequirement);
sortInput.addEventListener('change', updateCurrencyRequirement);
currencyInput.addEventListener('change', updateCurrencyRequirement);
clearFiltersButton.addEventListener('click', () => {
  form.reset();
  updateCurrencyRequirement();
  searchListings();
});

updateCurrencyRequirement();
searchListings();
