const jwt = require('jsonwebtoken');
const axios = require('axios');
const User = require('../models/User');
const ConnectedAccount = require('../models/ConnectedAccount');
const JiraService = require('../services/JiraService');
const oauthConfig = require('../config/oauth');
const logger = require('../utils/logger');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = '7d';

class AuthController {
  // User registration
  async register(req, res) {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password required' });
      }

      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }

      // Check if user exists
      const existingUser = await User.findByEmail(email);
      if (existingUser) {
        return res.status(400).json({ error: 'Email already registered' });
      }

      const user = await User.create({ email, password });

      const token = jwt.sign(
        { userId: user.id, email: user.email },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );

      logger.info('User registered', { userId: user.id, email: user.email });

      res.status(201).json({
        user: { id: user.id, email: user.email },
        token
      });
    } catch (error) {
      logger.error('Registration error:', error);
      res.status(500).json({ error: 'Registration failed' });
    }
  }

  // User login
  async login(req, res) {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password required' });
      }

      const user = await User.findByEmail(email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const isValidPassword = await User.verifyPassword(password, user.password_hash);
      if (!isValidPassword) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { userId: user.id, email: user.email },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );

      logger.info('User logged in', { userId: user.id, email: user.email });

      res.json({
        user: { id: user.id, email: user.email },
        token
      });
    } catch (error) {
      logger.error('Login error:', error);
      res.status(500).json({ error: 'Login failed' });
    }
  }

  // Get current user profile
  async getProfile(req, res) {
    try {
      const user = await User.findById(req.user.userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({ user });
    } catch (error) {
      logger.error('Get profile error:', error);
      res.status(500).json({ error: 'Failed to get profile' });
    }
  }

  // Initiate OAuth flow
  initiateOAuth(platform) {
    return (req, res) => {
      const config = oauthConfig[platform];
      if (!config) {
        return res.status(400).json({ error: 'Invalid platform' });
      }

      // Store user ID in state for callback
      const state = Buffer.from(JSON.stringify({
        userId: req.user.userId,
        timestamp: Date.now()
      })).toString('base64');

      const params = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        scope: config.scopes.join(' '),
        state,
        response_type: 'code'
      });

      // Platform-specific parameters
      if (platform === 'jira') {
        params.append('audience', 'api.atlassian.com');
        params.append('prompt', 'consent');
      }

      const authUrl = `${config.authUrl}?${params.toString()}`;

      logger.info('Initiating OAuth flow', { platform, userId: req.user.userId });

      res.json({ authUrl });
    };
  }

  // OAuth callback handler
  handleOAuthCallback(platform) {
    return async (req, res) => {
      try {
        const { code, state } = req.query;

        if (!code) {
          return res.status(400).send('Authorization code missing');
        }

        // Decode state to get user ID
        let userId;
        try {
          const stateData = JSON.parse(Buffer.from(state, 'base64').toString());
          userId = stateData.userId;
        } catch (error) {
          logger.error('Invalid state parameter', { error: error.message });
          return res.status(400).send('Invalid state parameter');
        }

        const config = oauthConfig[platform];

        // Exchange code for tokens
        const tokenData = await this.exchangeCodeForToken(platform, code, config);

        logger.info('OAuth tokens obtained', { platform, userId });

        // Get platform-specific user info and save connection
        await this.saveConnection(platform, userId, tokenData);

        // Redirect back to frontend
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        res.redirect(`${frontendUrl}/connections?success=true&platform=${platform}`);
      } catch (error) {
        logger.error('OAuth callback error:', error);
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
        res.redirect(`${frontendUrl}/connections?error=oauth_failed`);
      }
    };
  }

  async exchangeCodeForToken(platform, code, config) {
    const tokenParams = {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: config.redirectUri
    };

    if (platform === 'jira') {
      tokenParams.grant_type = 'authorization_code';
    }

    const response = await axios.post(
      config.tokenUrl,
      platform === 'slack' ? tokenParams : new URLSearchParams(tokenParams),
      {
        headers: {
          'Content-Type': platform === 'slack'
            ? 'application/json'
            : 'application/x-www-form-urlencoded',
          'Accept': 'application/json'
        }
      }
    );

    return response.data;
  }

  async saveConnection(platform, userId, tokenData) {
    let accountData = {
      user_id: userId,
      platform,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      metadata: {}
    };

    // Calculate token expiration
    if (tokenData.expires_in) {
      const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
      accountData.token_expires_at = expiresAt;
    }

    // Platform-specific data
    switch (platform) {
      case 'slack':
        accountData.workspace_id = tokenData.team?.id;
        accountData.workspace_name = tokenData.team?.name;
        accountData.metadata = {
          botUserId: tokenData.bot_user_id,
          scope: tokenData.scope
        };
        break;

      case 'jira':
        // Get Jira cloud ID
        const cloudId = await JiraService.getCloudId(tokenData.access_token);
        accountData.workspace_id = cloudId;
        accountData.metadata = {
          cloudId,
          scope: tokenData.scope
        };
        break;

      case 'github':
        accountData.metadata = {
          scope: tokenData.scope,
          tokenType: tokenData.token_type
        };
        break;
    }

    await ConnectedAccount.create(accountData);

    logger.info('Connection saved', { platform, userId });
  }
}

module.exports = new AuthController();
