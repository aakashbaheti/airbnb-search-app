const express = require('express');

const maximumNameLength = 80;
const maximumTripIdLength = 100;

function readText(value, fieldName, maximumLength) {
  if (typeof value !== 'string') {
    return { error: `${fieldName} is required.` };
  }

  const text = value.trim();
  if (!text) return { error: `${fieldName} is required.` };
  if (text.length > maximumLength) {
    return { error: `${fieldName} must be ${maximumLength} characters or fewer.` };
  }
  return { value: text };
}

function asNumber(value) {
  if (value === undefined || value === null) return null;
  const number = Number(value.toString());
  return Number.isFinite(number) ? number : null;
}

function createShortlistRouter({ client }) {
  const team = process.env.TEAM;
  if (!team || !/^[a-zA-Z0-9_-]+$/.test(team)) {
    throw new Error('TEAM must be set to a valid team name before using the shortlist.');
  }

  const appDbName = process.env.APP_DB || 'info430_apps';
  if (appDbName === 'sample_airbnb') {
    throw new Error('APP_DB must not be sample_airbnb. Shortlists are stored in the team app database.');
  }

  const shortlist = client.db(appDbName).collection(`${team}_shortlist`);
  const router = express.Router();
  let indexPromise;

  router.use(express.json());

  async function ensureUniqueTripListingIndex() {
    if (!indexPromise) {
      indexPromise = shortlist.createIndex({ tripId: 1, listingId: 1 }, { unique: true });
    }
    await indexPromise;
  }

  router.post('/', async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {};
    const trip = readText(body.tripId, 'Trip code', maximumTripIdLength);
    if (trip.error) return res.status(400).json({ error: trip.error });

    const member = readText(body.memberName, 'Display name', maximumNameLength);
    if (member.error) return res.status(400).json({ error: member.error });

    if (typeof body.listingId !== 'string' || !/^\d{1,30}$/.test(body.listingId)) {
      return res.status(400).json({ error: 'Listing ID must be a valid Airbnb listing ID.' });
    }

    const tripId = trip.value;
    const listingId = body.listingId;
    const memberName = member.value.toLowerCase();

    try {
      const listing = await client.db('sample_airbnb')
        .collection('listingsAndReviews')
        .findOne(
          { _id: listingId },
          {
            projection: {
              name: 1,
              'address.market': 1,
              price: 1,
              accommodates: 1,
              bedrooms: 1,
              'review_scores.review_scores_rating': 1,
              'images.picture_url': 1
            }
          }
        );

      if (!listing) {
        return res.status(404).json({ error: 'That listing could not be found.' });
      }

      const price = asNumber(listing.price);
      if (price === null) {
        return res.status(422).json({ error: 'That listing does not have a usable price.' });
      }

      const rawRating = asNumber(listing.review_scores?.review_scores_rating);
      const rating = rawRating !== null && rawRating >= 0 && rawRating <= 100
        ? rawRating / 20
        : null;

      await ensureUniqueTripListingIndex();
      await shortlist.updateOne(
        { tripId, listingId },
        {
          $setOnInsert: {
            tripId,
            listingId,
            name: listing.name || 'Untitled listing',
            market: listing.address?.market || '',
            price,
            accommodates: asNumber(listing.accommodates),
            bedrooms: asNumber(listing.bedrooms),
            rating,
            imageUrl: listing.images?.picture_url || '',
            savedBy: memberName,
            createdAt: new Date()
          },
          $addToSet: { voters: memberName }
        },
        { upsert: true }
      );

      res.status(200).json({ message: 'Listing saved to the trip shortlist.' });
    } catch (error) {
      console.error('Shortlist save failed:', error.message);
      res.status(500).json({ error: 'The listing could not be saved. Please try again.' });
    }
  });

  router.post('/vote', async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {};
    const trip = readText(body.tripId, 'Trip code', maximumTripIdLength);
    if (trip.error) return res.status(400).json({ error: trip.error });

    const member = readText(body.memberName, 'Display name', maximumNameLength);
    if (member.error) return res.status(400).json({ error: member.error });

    if (typeof body.listingId !== 'string' || !/^\d{1,30}$/.test(body.listingId)) {
      return res.status(400).json({ error: 'Listing ID must be a valid Airbnb listing ID.' });
    }

    try {
      const result = await shortlist.updateOne(
        { tripId: trip.value, listingId: body.listingId },
        { $addToSet: { voters: member.value.toLowerCase() } }
      );
      if (result.matchedCount === 0) {
        return res.status(404).json({ error: 'That listing is not saved in this trip.' });
      }

      res.json({
        message: result.modifiedCount === 0 ? 'You already voted for this stay.' : 'Vote recorded.'
      });
    } catch (error) {
      console.error('Shortlist vote failed:', error.message);
      res.status(500).json({ error: 'Your vote could not be recorded. Please try again.' });
    }
  });

  router.delete('/', async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {};
    const trip = readText(body.tripId, 'Trip code', maximumTripIdLength);
    if (trip.error) return res.status(400).json({ error: trip.error });

    if (typeof body.listingId !== 'string' || !/^\d{1,30}$/.test(body.listingId)) {
      return res.status(400).json({ error: 'Listing ID must be a valid Airbnb listing ID.' });
    }

    try {
      const result = await shortlist.deleteOne({
        tripId: trip.value,
        listingId: body.listingId
      });
      if (result.deletedCount === 0) {
        return res.status(404).json({ error: 'That listing is not saved in this trip.' });
      }

      res.json({ message: 'Listing removed from the trip shortlist.' });
    } catch (error) {
      console.error('Shortlist removal failed:', error.message);
      res.status(500).json({ error: 'The listing could not be removed. Please try again.' });
    }
  });

  router.get('/', async (req, res) => {
    const trip = readText(req.query.tripId, 'Trip code', maximumTripIdLength);
    if (trip.error) return res.status(400).json({ error: trip.error });

    try {
      const listings = await shortlist.aggregate([
        { $match: { tripId: trip.value } },
        { $addFields: { voteCount: { $size: { $ifNull: ['$voters', []] } } } },
        { $sort: { voteCount: -1, createdAt: -1, _id: 1 } },
        {
          $project: {
            _id: 0,
            tripId: 1,
            listingId: 1,
            name: 1,
            market: 1,
            price: 1,
            accommodates: 1,
            bedrooms: 1,
            rating: 1,
            imageUrl: 1,
            savedBy: 1,
            voters: 1,
            createdAt: 1,
            voteCount: 1
          }
        }
      ]).toArray();
      res.json({ listings });
    } catch (error) {
      console.error('Shortlist load failed:', error.message);
      res.status(500).json({ error: 'The trip shortlist could not be loaded. Please try again.' });
    }
  });

  return router;
}

module.exports = createShortlistRouter;
