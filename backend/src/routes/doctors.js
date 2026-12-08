const express = require('express');
const NodeCache = require('node-cache');
const Doctor = require('../models/Doctor');
const authGuard = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');

const router = express.Router();

// In-memory cache, 60-second TTL. One key so invalidation is a single del().
const cache = new NodeCache({ stdTTL: 60 });
const CACHE_KEY = 'doctors:all';

// GET /api/v1/doctors — public, cached.
// X-Cache: MISS (served from MongoDB) or HIT (served from cache).
router.get('/', async (req, res, next) => {
  try {
    const cached = cache.get(CACHE_KEY);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.status(200).json({ success: true, data: cached });
    }

    const doctors = await Doctor.find().sort({ name: 1 }).lean();
    cache.set(CACHE_KEY, doctors);
    res.set('X-Cache', 'MISS');
    return res.status(200).json({ success: true, data: doctors });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/doctors/:id — doctor only. Toggles isAvailable
// and deletes the cached key, so the next GET is a MISS with fresh data.
router.patch('/:id', authGuard, authorize('doctor'), async (req, res, next) => {
  try {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found.' });
    }

    doctor.isAvailable = typeof req.body.isAvailable === 'boolean' ? req.body.isAvailable : !doctor.isAvailable;
    await doctor.save();

    cache.del(CACHE_KEY); // cache invalidation (Task 5a)

    return res.status(200).json({ success: true, data: doctor });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
