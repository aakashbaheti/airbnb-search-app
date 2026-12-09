const express = require('express');

// Saved stays keep the listing's local price, so each market has one currency.
// A market that is not in this list has no known currency (the page warns about it).
const currencyByMarket = {
  'Barcelona': 'EUR',
  'Hong Kong': 'HKD',
  'Istanbul': 'TRY',
  'Kauai': 'USD',
  'Maui': 'USD',
  'Montreal': 'CAD',
  'New York': 'USD',
  'Oahu': 'USD',
  'Porto': 'EUR',
  'Rio De Janeiro': 'BRL',
  'Sydney': 'AUD',
  'The Big Island': 'USD'
};

function readTripId(value) {
  if (typeof value !== 'string' || !value.trim()) return { error: 'Trip code is required.' };
  const tripId = value.trim();
  if (tripId.length > 100) return { error: 'Trip code must be 100 characters or fewer.' };
  return { value: tripId };
}

// This is the database challenge: MongoDB does every calculation below.
function buildDashboardPipeline({ tripId, market, groupSize }) {
  return [
    // 1. Keep only this trip's saved stays, in one market (so one currency).
    { $match: { tripId, market } },

    // 2. For each stay, work out the cost per person, the vote count, and whether the group fits.
    {
      $project: {
        _id: 0,
        listingId: 1,
        name: 1,
        price: 1,
        accommodates: 1,
        pricePerPerson: { $divide: ['$price', groupSize] },
        voteCount: { $size: { $ifNull: ['$voters', []] } },
        fitsGroup: { $gte: ['$accommodates', groupSize] }
      }
    },

    // 3. Answer four questions from that same set of stays.
    {
      $facet: {
        // The headline numbers. $avg and $min skip nulls, so stays that are too small are left out.
        summary: [
          {
            $group: {
              _id: null,
              savedStays: { $sum: 1 },
              staysThatFit: { $sum: { $cond: ['$fitsGroup', 1, 0] } },
              averagePerPerson: { $avg: { $cond: ['$fitsGroup', '$pricePerPerson', null] } },
              lowestPerPerson: { $min: { $cond: ['$fitsGroup', '$pricePerPerson', null] } }
            }
          },
          {
            $project: {
              _id: 0,
              savedStays: 1,
              staysThatFit: 1,
              averagePerPerson: { $round: ['$averagePerPerson', 2] },
              lowestPerPerson: { $round: ['$lowestPerPerson', 2] }
            }
          }
        ],
        // The favorite: group stays by vote count and keep the top group (so ties all show).
        mostVoted: [
          { $match: { voteCount: { $gt: 0 } } },
          { $sort: { name: 1, listingId: 1 } },
          { $group: { _id: '$voteCount', names: { $push: '$name' } } },
          { $sort: { _id: -1 } },
          { $limit: 1 },
          { $project: { _id: 0, voteCount: '$_id', names: 1 } }
        ],
        // Chart 1: cost per person, cheapest first.
        costChart: [
          { $match: { fitsGroup: true } },
          { $sort: { pricePerPerson: 1, listingId: 1 } },
          { $project: { listingId: 1, name: 1, pricePerPerson: { $round: ['$pricePerPerson', 2] } } }
        ],
        // Chart 2 and the table: every stay, most votes first.
        voteChart: [
          { $sort: { voteCount: -1, pricePerPerson: 1, listingId: 1 } },
          { $set: { pricePerPerson: { $round: ['$pricePerPerson', 2] } } }
        ]
      }
    }
  ];
}

function createDashboardRouter({ client }) {
  const team = process.env.TEAM;
  const appDbName = process.env.APP_DB || 'info430_apps';
  // The same collection the shortlist page saves to. The dashboard only reads it.
  const shortlist = client.db(appDbName).collection(`${team}_shortlist`);
  const router = express.Router();

  // The markets a trip has saved stays in, for the market menu.
  router.get('/markets', async (req, res) => {
    const trip = readTripId(req.query.tripId);
    if (trip.error) return res.status(400).json({ error: trip.error });

    try {
      const markets = await shortlist.aggregate([
        { $match: { tripId: trip.value } },
        { $group: { _id: '$market', savedStays: { $sum: 1 } } },
        { $sort: { savedStays: -1, _id: 1 } },
        { $project: { _id: 0, market: '$_id', savedStays: 1 } }
      ]).toArray();
      res.json({ markets });
    } catch (error) {
      console.error('Dashboard markets failed:', error.message);
      res.status(500).json({ error: 'The trip could not be loaded. Please try again.' });
    }
  });

  router.get('/', async (req, res) => {
    const trip = readTripId(req.query.tripId);
    if (trip.error) return res.status(400).json({ error: trip.error });

    // A few Airbnb listings have a blank market, so an empty string is allowed.
    const market = req.query.market;
    if (typeof market !== 'string' || market.length > 100) {
      return res.status(400).json({ error: 'Choose one market.' });
    }

    const groupSizeText = req.query.groupSize;
    const groupSize = typeof groupSizeText === 'string' && /^\d{1,3}$/.test(groupSizeText)
      ? Number(groupSizeText)
      : NaN;
    if (!(groupSize >= 1 && groupSize <= 100)) {
      return res.status(400).json({ error: 'Group size must be a whole number from 1 to 100.' });
    }

    try {
      const result = await shortlist
        .aggregate(buildDashboardPipeline({ tripId: trip.value, market, groupSize }))
        .next();

      res.json({
        market,
        currency: currencyByMarket[market] || null,
        groupSize,
        summary: result.summary[0] || {
          savedStays: 0, staysThatFit: 0, averagePerPerson: null, lowestPerPerson: null
        },
        mostVoted: result.mostVoted[0] || null,
        costChart: result.costChart,
        voteChart: result.voteChart
      });
    } catch (error) {
      console.error('Dashboard failed:', error.message);
      res.status(500).json({ error: 'The dashboard could not be loaded. Please try again.' });
    }
  });

  return router;
}

module.exports = createDashboardRouter;
