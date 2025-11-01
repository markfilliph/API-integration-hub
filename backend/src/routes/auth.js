const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');

// Public routes
router.post('/register', authController.register.bind(authController));
router.post('/login', authController.login.bind(authController));

// Protected routes
router.get('/profile', authenticateToken, authController.getProfile.bind(authController));

// OAuth routes (protected - user must be logged in)
router.get('/oauth/:platform', authenticateToken, (req, res) => {
  authController.initiateOAuth(req.params.platform)(req, res);
});

// OAuth callbacks (public - called by external services)
router.get('/slack/callback', authController.handleOAuthCallback('slack'));
router.get('/jira/callback', authController.handleOAuthCallback('jira'));
router.get('/github/callback', authController.handleOAuthCallback('github'));

module.exports = router;
