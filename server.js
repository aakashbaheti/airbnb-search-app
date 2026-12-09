require('dotenv').config();

const express = require('express');
const path = require('path');
const { Decimal128, MongoClient } = require('mongodb');
const createShortlistRouter = require('./routes/shortlist');
const createDashboardRouter = require('./routes/dashboard');

const app = express();
const port = process.env.PORT || 3000;
const client = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 10000
});

app.use('/api/shortlist', createShortlistRouter({ client }));
app.use('/api/dashboard', createDashboardRouter({ client }));

const listingLimit = 24;
const currencyByCountryCode = {
  AU: 'AUD',
  BR: 'BRL',
  CA: 'CAD',
  ES: 'EUR',
  HK: 'HKD',
  PT: 'EUR',
  TR: 'TRY',
  US: 'USD'
};
const supportedCurrencies = [...new Set(Object.values(currencyByCountryCode))];

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/listings', async (req, res) => {
  const queryString = (name, fallback = '') => {
    const value = req.query[name];
    return value === undefined ? fallback : typeof value === 'string' ? value : null;
  };
  const locationValue = queryString('location');
  const travelersValue = queryString('travelers', '2');
  const bedroomsValue = queryString('minBedrooms', '0');
  const ratingValue = queryString('minRating');
  const maxPriceValue = queryString('maxPricePerPerson');
  const currencyValue = queryString('currency');
  const sortBy = queryString('sortBy', 'rating_desc');

  if ([locationValue, travelersValue, bedroomsValue, ratingValue, maxPriceValue, currencyValue, sortBy].includes(null)) {
    return res.status(400).json({ error: 'Each search option must be provided only once as a text value.' });
  }

  const location = locationValue.trim();
  if (location.length > 80) {
    return res.status(400).json({ error: 'Search must be 80 characters or fewer.' });
  }

  if (!/^\d+$/.test(travelersValue)) {
    return res.status(400).json({ error: 'Travelers must be a whole number from 1 to 100.' });
  }
  const travelers = Number(travelersValue);
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 100) {
    return res.status(400).json({ error: 'Travelers must be a whole number from 1 to 100.' });
  }

  if (!/^\d+$/.test(bedroomsValue)) {
    return res.status(400).json({ error: 'Minimum bedrooms must be a whole number from 0 to 50.' });
  }
  const minBedrooms = Number(bedroomsValue);
  if (!Number.isInteger(minBedrooms) || minBedrooms < 0 || minBedrooms > 50) {
    return res.status(400).json({ error: 'Minimum bedrooms must be a whole number from 0 to 50.' });
  }

  let minRating;
  if (ratingValue !== '') {
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(ratingValue)) {
      return res.status(400).json({ error: 'Minimum rating must be a number from 0 to 5.' });
    }
    minRating = Number(ratingValue);
    if (!Number.isFinite(minRating) || minRating < 0 || minRating > 5) {
      return res.status(400).json({ error: 'Minimum rating must be a number from 0 to 5.' });
    }
  }

  let maxPricePerPerson;
  if (maxPriceValue !== '') {
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(maxPriceValue)) {
      return res.status(400).json({ error: 'Maximum price per person must be a non-negative amount with up to two decimals.' });
    }
    maxPricePerPerson = Decimal128.fromString(maxPriceValue);
  }

  const sortOptions = {
    price_asc: { _priceAmount: 1 },
    price_desc: { _priceAmount: -1 },
    rating_desc: { _rating: -1 }
  };
  if (!Object.hasOwn(sortOptions, sortBy)) {
    return res.status(400).json({ error: 'Sort by lowest price, highest price, or highest rating.' });
  }

  if (currencyValue && !supportedCurrencies.includes(currencyValue)) {
    return res.status(400).json({ error: 'Choose a supported listing currency.' });
  }
  const needsCurrency = maxPricePerPerson !== undefined || sortBy === 'price_asc' || sortBy === 'price_desc';
  if (needsCurrency && !currencyValue) {
    return res.status(400).json({
      error: 'Choose a currency before filtering by budget or sorting by price. Listings in different currencies cannot be compared.'
    });
  }

  const currencyBranches = [
    {
      case: {
        $and: [
          { $eq: ['$address.market', 'Hong Kong'] },
          { $eq: ['$address.country_code', 'CN'] }
        ]
      },
      then: 'HKD'
    },
    ...Object.entries(currencyByCountryCode).map(([countryCode, currency]) => ({
      case: { $eq: ['$address.country_code', countryCode] },
      then: currency
    }))
  ];

  const escapedLocation = location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pipeline = [];
  if (location) {
    pipeline.push({
      $match: {
        $or: [
          { 'address.market': { $regex: escapedLocation, $options: 'i' } },
          { 'address.suburb': { $regex: escapedLocation, $options: 'i' } }
        ]
      }
    });
  }
  pipeline.push(
    {
      $addFields: {
        _priceAmount: { $convert: { input: '$price', to: 'decimal', onError: null, onNull: null } },
        _accommodates: { $convert: { input: '$accommodates', to: 'double', onError: null, onNull: null } },
        _bedrooms: { $convert: { input: '$bedrooms', to: 'double', onError: null, onNull: null } },
        _rawRating: { $convert: { input: '$review_scores.review_scores_rating', to: 'double', onError: null, onNull: null } },
        _currency: { $switch: { branches: currencyBranches, default: null } }
      }
    },
    {
      $addFields: {
        _pricePerPerson: {
          $cond: [
            { $and: [{ $ne: ['$_priceAmount', null] }, { $gt: ['$_accommodates', 0] }] },
            { $divide: ['$_priceAmount', Decimal128.fromString(String(travelers))] },
            null
          ]
        },
        _rating: {
          $cond: [
            { $and: [{ $ne: ['$_rawRating', null] }, { $gte: ['$_rawRating', 0] }, { $lte: ['$_rawRating', 100] }] },
            { $divide: ['$_rawRating', 20] },
            null
          ]
        }
      }
    },
    {
      $match: {
        $expr: {
          $and: [
            { $gte: ['$_priceAmount', Decimal128.fromString('0')] },
            { $gte: ['$_accommodates', travelers] },
            { $gt: ['$_accommodates', 0] },
            ...(currencyValue ? [{ $eq: ['$_currency', currencyValue] }] : []),
            ...(minBedrooms > 0 ? [{ $gte: ['$_bedrooms', minBedrooms] }] : []),
            ...(minRating !== undefined ? [{ $gte: ['$_rating', minRating] }] : []),
            ...(maxPricePerPerson !== undefined ? [{ $lte: ['$_pricePerPerson', maxPricePerPerson] }] : [])
          ]
        }
      }
    },
    {
      $project: {
        _id: 1,
        name: 1,
        market: '$address.market',
        neighborhood: '$address.suburb',
        photo: '$images.picture_url',
        currency: '$_currency',
        _priceAmount: 1,
        _pricePerPerson: 1,
        _accommodates: 1,
        _bedrooms: 1,
        _rating: 1
      }
    },
    {
      $facet: {
        listings: [
          { $sort: { ...sortOptions[sortBy], _id: 1 } },
          { $limit: listingLimit },
          {
            $project: {
              _id: 1,
              name: 1,
              market: 1,
              neighborhood: 1,
              photo: 1,
              currency: 1,
              price: '$_priceAmount',
              accommodates: '$_accommodates',
              bedrooms: '$_bedrooms',
              rating: '$_rating',
              pricePerPerson: '$_pricePerPerson'
            }
          }
        ],
        total: [{ $count: 'count' }]
      }
    }
  );

  try {
    const result = await client.db('sample_airbnb')
      .collection('listingsAndReviews')
      .aggregate(pipeline)
      .next();
    const listings = result?.listings || [];

    res.json({
      travelers,
      currency: currencyValue || null,
      total: result?.total?.[0]?.count || 0,
      listings: listings.map(listing => {
        const price = listing.price == null ? null : Number(listing.price.toString());
        const pricePerPerson = listing.pricePerPerson == null
          ? null
          : Number(listing.pricePerPerson.toString());
        return {
          id: String(listing._id),
          name: listing.name || 'Untitled listing',
          city: listing.market || '',
          neighborhood: listing.neighborhood || '',
          photo: listing.photo || '',
          currency: listing.currency || null,
          accommodates: Number.isFinite(listing.accommodates) ? listing.accommodates : null,
          bedrooms: Number.isFinite(listing.bedrooms) ? listing.bedrooms : null,
          price: Number.isFinite(price) ? price : null,
          pricePerPerson: Number.isFinite(pricePerPerson) ? pricePerPerson : null,
          rating: Number.isFinite(listing.rating) ? listing.rating : null
        };
      })
    });
  } catch (error) {
    console.error('Listing search failed:', error.message);
    res.status(500).json({ error: 'Listings could not be loaded. Please try again.' });
  }
});

async function start() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not set. Add your MongoDB settings to .env.');
  }

  await client.connect();
  app.listen(port, () => {
    const url = process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
      ? `https://${process.env.CODESPACE_NAME}-${port}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`
      : `http://localhost:${port}`;
    console.log(`App is running at ${url}`);
  });
}

start().catch(error => {
  console.error(`Could not start the app: ${error.message}`);
  process.exitCode = 1;
});
