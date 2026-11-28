const express = require('express');
const { showHealth, showHome } = require('../controllers/homeController');

const router = express.Router();

router.get('/', showHome);
router.get('/healthz', showHealth);

module.exports = router;
