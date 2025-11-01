const express = require('express');
const router = express.Router();
const ConnectedAccount = require('../models/ConnectedAccount');
const { authenticateToken } = require('../middleware/auth');
const logger = require('../utils/logger');

// Get all connected accounts for current user
router.get('/', authenticateToken, async (req, res) => {
  try {
    const accounts = await ConnectedAccount.findAllByUser(req.user.userId);
    res.json({ connections: accounts });
  } catch (error) {
    logger.error('Failed to get connections:', error);
    res.status(500).json({ error: 'Failed to retrieve connections' });
  }
});

// Disconnect an account
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    await ConnectedAccount.delete(req.params.id, req.user.userId);
    logger.info('Account disconnected', {
      accountId: req.params.id,
      userId: req.user.userId
    });
    res.json({ message: 'Account disconnected' });
  } catch (error) {
    logger.error('Failed to disconnect account:', error);
    res.status(500).json({ error: 'Failed to disconnect account' });
  }
});

module.exports = router;
