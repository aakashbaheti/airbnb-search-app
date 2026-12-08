require('dotenv').config();

const express = require('express');
const path = require('path');
const { MongoClient } = require('mongodb');

const app = express();
const port = process.env.PORT || 3000;
const client = new MongoClient(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 10000
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/listings', async (req, res) => {
  const location = String(req.query.location || '').trim();
  if (location.length > 80) {
    return res.status(400).json({ error: 'Search must be 80 characters or fewer.' });
  }

  const escapedLocation = location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = location
    ? {
        $or: [
          { 'address.market': { $regex: escapedLocation, $options: 'i' } },
          { 'address.suburb': { $regex: escapedLocation, $options: 'i' } }
        ]
      }
    : {};

  try {
    const listings = await client.db('sample_airbnb')
      .collection('listingsAndReviews')
      .find(filter, {
        projection: {
          name: 1,
          address: 1,
          images: 1,
          price: 1,
          review_scores: 1
        }
      })
      .sort({ 'review_scores.review_scores_rating': -1 })
      .limit(24)
      .toArray();

    res.json({
      listings: listings.map(listing => ({
        name: listing.name || 'Untitled listing',
        city: listing.address?.market || '',
        neighborhood: listing.address?.suburb || '',
        photo: listing.images?.picture_url || '',
        price: listing.price == null ? null : Number(listing.price.toString()),
        rating: Number.isFinite(listing.review_scores?.review_scores_rating)
          ? listing.review_scores.review_scores_rating / 20
          : null
      }))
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
