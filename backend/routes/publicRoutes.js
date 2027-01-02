const express = require('express');
const publicController = require('../controllers/publicController');
const { ensureSupabase } = require('../middleware/auth');

const router = express.Router();

router.get('/gym', ensureSupabase, publicController.getPublicGymData);
router.get('/plans', ensureSupabase, publicController.getPublicPlans);

module.exports = router;
