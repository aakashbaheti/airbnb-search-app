const form = document.querySelector('#search-form');
const locationInput = document.querySelector('#location');
const grid = document.querySelector('#listing-grid');
const statusMessage = document.querySelector('#status');
const resultCount = document.querySelector('#result-count');
const resultsTitle = document.querySelector('#results-title');

function makeListingCard(listing) {
  const card = document.createElement('article');
  card.className = 'listing-card';

  const photo = document.createElement('div');
  photo.className = 'listing-photo';
  if (listing.photo) {
    try {
      const photoUrl = new URL(listing.photo);
      if (photoUrl.protocol === 'https:') {
        const image = document.createElement('img');
        image.src = photoUrl.href;
        image.alt = listing.name;
        image.loading = 'lazy';
        photo.append(image);
      }
    } catch {
      // Keep the colored photo placeholder when a listing has an invalid image URL.
    }
  }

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
  rating.innerHTML = listing.rating === null
    ? 'New'
    : `<span aria-hidden="true">★</span> ${listing.rating.toFixed(1)}`;

  details.append(text, rating);

  const price = document.createElement('p');
  price.className = 'listing-price';
  if (listing.price === null || !Number.isFinite(listing.price)) {
    price.textContent = 'Price unavailable';
  } else {
    const formattedPrice = new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 0
    }).format(listing.price);
    price.innerHTML = `<strong>$${formattedPrice}</strong> / night`;
  }

  card.append(photo, details, price);
  return card;
}

async function searchListings(location = '') {
  grid.replaceChildren();
  resultCount.textContent = '';
  statusMessage.textContent = 'Finding lovely places to stay…';
  resultsTitle.textContent = location ? `Stays in ${location}` : 'Places to stay';

  try {
    const params = new URLSearchParams();
    if (location) params.set('location', location);
    const response = await fetch(`/api/listings?${params}`);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Listings could not be loaded.');
    }

    if (!result.listings.length) {
      statusMessage.textContent = 'No stays found. Try another city or neighborhood.';
      return;
    }

    statusMessage.textContent = '';
    resultCount.textContent = `${result.listings.length} stays`;
    grid.replaceChildren(...result.listings.map(makeListingCard));
  } catch (error) {
    statusMessage.textContent = error.message;
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  searchListings(locationInput.value.trim());
});

searchListings();
