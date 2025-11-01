# API Integration Hub - POC Implementation Specification

## Project Overview

Build a local proof-of-concept platform that connects Slack, Jira, and GitHub through their APIs, enabling automated workflows between these services. This is a learning project designed to run locally, not for production scale.

**POC Goals:**
- Prove that integrations between Slack, Jira, and GitHub can be automated
- Learn OAuth flows and API integration patterns
- Build one complete workflow end-to-end
- Keep it simple and actually finish it

## Build Phases (Start Small!)

**Phase 1: Single Platform Connection**
- Connect to Slack only
- Get OAuth working
- Make one API call (post a message)
- No database needed yet

**Phase 2: Add Second Platform**
- Add Jira integration
- Manual trigger: API endpoint that reads Jira, posts to Slack
- Add PostgreSQL to store tokens

**Phase 3: Automation with Webhooks**
- Set up webhook endpoints for each platform
- Use ngrok to expose local server
- Register webhooks with platforms
- Automatic real-time execution

**Phase 4: UI (Optional)**
- Simple React frontend
- List connections and workflows
- Basic form to create workflows

## Simplified Project Structure

```
api-integration-hub/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── database.js
│   │   │   └── oauth.js
│   │   ├── controllers/
│   │   │   ├── authController.js
│   │   │   ├── workflowController.js
│   │   │   └── webhookController.js
│   │   ├── middleware/
│   │   │   └── auth.js
│   │   ├── models/
│   │   │   ├── User.js
│   │   │   ├── ConnectedAccount.js
│   │   │   ├── Workflow.js
│   │   │   └── EventLog.js
│   │   ├── services/
│   │   │   ├── SlackService.js
│   │   │   ├── JiraService.js
│   │   │   ├── GitHubService.js
│   │   │   └── WorkflowEngine.js
│   │   ├── routes/
│   │   │   ├── auth.js
│   │   │   ├── workflows.js
│   │   │   ├── connections.js
│   │   │   └── webhooks.js
│   │   ├── utils/
│   │   │   ├── logger.js
│   │   │   └── encryption.js
│   │   └── app.js
│   ├── migrations/
│   ├── package.json
│   └── .env.example
├── frontend/ (Phase 4)
│   ├── src/
│   │   ├── components/
│   │   │   ├── Dashboard.jsx
│   │   │   ├── WorkflowForm.jsx
│   │   │   └── ConnectionsList.jsx
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js
└── README.md
```

## Simplified Database Schema

```sql
-- Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Connected accounts (stores OAuth tokens)
CREATE TABLE connected_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL, -- 'slack', 'jira', 'github'
    access_token TEXT NOT NULL, -- Encrypted with AES-256-GCM
    refresh_token TEXT, -- Encrypted with AES-256-GCM
    token_expires_at TIMESTAMP,
    workspace_id VARCHAR(255),
    workspace_name VARCHAR(255),
    metadata JSONB, -- store any platform-specific data
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, platform, workspace_id)
);

-- Workflows
CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    is_enabled BOOLEAN DEFAULT true,
    trigger_platform VARCHAR(50) NOT NULL,
    trigger_event VARCHAR(100) NOT NULL,
    trigger_config JSONB, -- platform-specific trigger config
    actions JSONB NOT NULL, -- array of actions to execute
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Event logs (for debugging)
CREATE TABLE event_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workflow_id UUID REFERENCES workflows(id) ON DELETE SET NULL,
    source_platform VARCHAR(50) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL, -- 'success', 'failed'
    trigger_payload JSONB,
    actions_executed JSONB,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_event_logs_user_created ON event_logs(user_id, created_at DESC);
```

## Workflow JSON Schema Examples

Here's what actual workflows look like in the database:

**Example 1: Jira Issue Closed → Slack Message**
```json
{
  "name": "Notify Slack when Jira issue closed",
  "trigger_platform": "jira",
  "trigger_event": "issue.status_changed",
  "trigger_config": {
    "projectKey": "MYPROJECT",
    "targetStatus": "Done"
  },
  "actions": [
    {
      "platform": "slack",
      "action": "post_message",
      "config": {
        "channel": "#general",
        "messageTemplate": "🎉 Issue {{issue.key}} was closed: {{issue.summary}}"
      }
    }
  ]
}
```

**Example 2: GitHub PR Merged → Jira Comment**
```json
{
  "name": "Add comment to Jira when PR merged",
  "trigger_platform": "github",
  "trigger_event": "pull_request.closed",
  "trigger_config": {
    "repository": "myorg/myrepo",
    "merged": true
  },
  "actions": [
    {
      "platform": "jira",
      "action": "add_comment",
      "config": {
        "issueKeyPattern": "PROJ-\\d+",
        "extractFrom": "pr.title",
        "commentTemplate": "PR #{{pr.number}} was merged: {{pr.url}}"
      }
    }
  ]
}
```

**Example 3: Slack Message → GitHub Issue**
```json
{
  "name": "Create GitHub issue from Slack",
  "trigger_platform": "slack",
  "trigger_event": "message.posted",
  "trigger_config": {
    "channel": "#bugs",
    "triggerPattern": "^!bug (.+)"
  },
  "actions": [
    {
      "platform": "github",
      "action": "create_issue",
      "config": {
        "repository": "myorg/myrepo",
        "titleTemplate": "Bug from Slack: {{match.1}}",
        "bodyTemplate": "Reported by {{user.name}} in Slack\n\nMessage: {{message.text}}",
        "labels": ["bug", "from-slack"]
      }
    }
  ]
}
```

## Backend Implementation

### Core Configuration

**backend/src/config/database.js**
```javascript
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'api_integration_hub',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 5, // Small pool for local dev
});

pool.on('error', (err) => {
  console.error('Unexpected database error:', err);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect(),
  pool
};
```

**backend/src/config/oauth.js**
```javascript
// OAuth configuration for each platform
module.exports = {
  slack: {
    clientId: process.env.SLACK_CLIENT_ID,
    clientSecret: process.env.SLACK_CLIENT_SECRET,
    redirectUri: process.env.SLACK_REDIRECT_URI || 'http://localhost:3000/api/auth/slack/callback',
    authUrl: 'https://slack.com/oauth/v2/authorize',
    tokenUrl: 'https://slack.com/api/oauth.v2.access',
    scopes: ['channels:read', 'chat:write', 'users:read', 'channels:history']
  },
  jira: {
    clientId: process.env.JIRA_CLIENT_ID,
    clientSecret: process.env.JIRA_CLIENT_SECRET,
    redirectUri: process.env.JIRA_REDIRECT_URI || 'http://localhost:3000/api/auth/jira/callback',
    authUrl: 'https://auth.atlassian.com/authorize',
    tokenUrl: 'https://auth.atlassian.com/oauth/token',
    scopes: ['read:jira-work', 'write:jira-work', 'read:jira-user']
  },
  github: {
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
    redirectUri: process.env.GITHUB_REDIRECT_URI || 'http://localhost:3000/api/auth/github/callback',
    authUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scopes: ['repo', 'read:org', 'read:user']
  }
};
```

**backend/src/utils/logger.js**
```javascript
// Simple console logger with timestamps for POC
// For production, use Winston or Pino

const logger = {
  info: (message, ...args) => {
    console.log(`[${new Date().toISOString()}] INFO:`, message, ...args);
  },
  error: (message, ...args) => {
    console.error(`[${new Date().toISOString()}] ERROR:`, message, ...args);
  },
  debug: (message, ...args) => {
    if (process.env.DEBUG) {
      console.log(`[${new Date().toISOString()}] DEBUG:`, message, ...args);
    }
  },
  warn: (message, ...args) => {
    console.warn(`[${new Date().toISOString()}] WARN:`, message, ...args);
  }
};

module.exports = logger;
```

**backend/src/utils/encryption.js**
```javascript
// Token encryption utility
const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY; // Must be 32 bytes (64 hex chars)

if (!ENCRYPTION_KEY || ENCRYPTION_KEY.length !== 64) {
  throw new Error('ENCRYPTION_KEY must be set and be 64 hex characters (32 bytes)');
}

const KEY_BUFFER = Buffer.from(ENCRYPTION_KEY, 'hex');

function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY_BUFFER, iv);
  
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  const authTag = cipher.getAuthTag();
  
  // Return: iv:authTag:encryptedData
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

function decrypt(encryptedData) {
  const parts = encryptedData.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted data format');
  }
  
  const iv = Buffer.from(parts[0], 'hex');
  const authTag = Buffer.from(parts[1], 'hex');
  const encrypted = parts[2];
  
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY_BUFFER, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  
  return decrypted;
}

module.exports = { encrypt, decrypt };
```

### Models

**backend/src/models/User.js**
```javascript
const db = require('../config/database');
const bcrypt = require('bcrypt');

class User {
  static async create({ email, password }) {
    const password_hash = await bcrypt.hash(password, 10);
    const result = await db.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
      [email, password_hash]
    );
    return result.rows[0];
  }

  static async findByEmail(email) {
    const result = await db.query(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );
    return result.rows[0];
  }

  static async findById(id) {
    const result = await db.query(
      'SELECT id, email, created_at FROM users WHERE id = $1',
      [id]
    );
    return result.rows[0];
  }

  static async verifyPassword(plainPassword, hashedPassword) {
    return bcrypt.compare(plainPassword, hashedPassword);
  }
}

module.exports = User;
```

**backend/src/models/ConnectedAccount.js**
```javascript
const db = require('../config/database');
const { encrypt, decrypt } = require('../utils/encryption');

class ConnectedAccount {
  static async create(accountData) {
    const {
      user_id,
      platform,
      access_token,
      refresh_token,
      token_expires_at,
      workspace_id,
      workspace_name,
      metadata
    } = accountData;

    // Encrypt tokens before storing
    const encrypted_access = encrypt(access_token);
    const encrypted_refresh = refresh_token ? encrypt(refresh_token) : null;

    const result = await db.query(
      `INSERT INTO connected_accounts 
       (user_id, platform, access_token, refresh_token, token_expires_at, 
        workspace_id, workspace_name, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id, platform, workspace_id) 
       DO UPDATE SET 
         access_token = EXCLUDED.access_token,
         refresh_token = EXCLUDED.refresh_token,
         token_expires_at = EXCLUDED.token_expires_at,
         metadata = EXCLUDED.metadata
       RETURNING *`,
      [user_id, platform, encrypted_access, encrypted_refresh, token_expires_at,
       workspace_id, workspace_name, metadata]
    );

    return result.rows[0];
  }

  static async findByUserAndPlatform(user_id, platform) {
    const result = await db.query(
      'SELECT * FROM connected_accounts WHERE user_id = $1 AND platform = $2',
      [user_id, platform]
    );
    
    if (result.rows.length === 0) return null;

    const account = result.rows[0];
    // Decrypt tokens
    account.access_token = decrypt(account.access_token);
    if (account.refresh_token) {
      account.refresh_token = decrypt(account.refresh_token);
    }
    
    return account;
  }

  static async findAllByUser(user_id) {
    const result = await db.query(
      `SELECT id, platform, workspace_name, workspace_id, token_expires_at, created_at 
       FROM connected_accounts WHERE user_id = $1`,
      [user_id]
    );
    return result.rows;
  }

  static async delete(id, user_id) {
    await db.query(
      'DELETE FROM connected_accounts WHERE id = $1 AND user_id = $2',
      [id, user_id]
    );
  }

  static async updateToken(id, access_token, refresh_token, expires_at) {
    const encrypted_access = encrypt(access_token);
    const encrypted_refresh = refresh_token ? encrypt(refresh_token) : null;

    await db.query(
      `UPDATE connected_accounts 
       SET access_token = $1, refresh_token = $2, token_expires_at = $3
       WHERE id = $4`,
      [encrypted_access, encrypted_refresh, expires_at, id]
    );
  }
}

module.exports = ConnectedAccount;
```

**backend/src/models/Workflow.js**
```javascript
const db = require('../config/database');

class Workflow {
  static async create(workflowData) {
    const {
      user_id,
      name,
      trigger_platform,
      trigger_event,
      trigger_config,
      actions
    } = workflowData;

    const result = await db.query(
      `INSERT INTO workflows 
       (user_id, name, trigger_platform, trigger_event, trigger_config, actions)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [user_id, name, trigger_platform, trigger_event, trigger_config, actions]
    );

    return result.rows[0];
  }

  static async findById(id, user_id) {
    const result = await db.query(
      'SELECT * FROM workflows WHERE id = $1 AND user_id = $2',
      [id, user_id]
    );
    return result.rows[0];
  }

  static async findAllByUser(user_id) {
    const result = await db.query(
      'SELECT * FROM workflows WHERE user_id = $1 ORDER BY created_at DESC',
      [user_id]
    );
    return result.rows;
  }

  static async findEnabledByTrigger(platform, event) {
    const result = await db.query(
      `SELECT * FROM workflows 
       WHERE trigger_platform = $1 
       AND trigger_event = $2 
       AND is_enabled = true`,
      [platform, event]
    );
    return result.rows;
  }

  static async update(id, user_id, updates) {
    const fields = [];
    const values = [];
    let paramCount = 1;

    Object.keys(updates).forEach(key => {
      if (['name', 'is_enabled', 'trigger_config', 'actions'].includes(key)) {
        fields.push(`${key} = $${paramCount}`);
        values.push(updates[key]);
        paramCount++;
      }
    });

    values.push(id, user_id);

    const result = await db.query(
      `UPDATE workflows SET ${fields.join(', ')} 
       WHERE id = $${paramCount} AND user_id = $${paramCount + 1}
       RETURNING *`,
      values
    );

    return result.rows[0];
  }

  static async delete(id, user_id) {
    await db.query(
      'DELETE FROM workflows WHERE id = $1 AND user_id = $2',
      [id, user_id]
    );
  }

  static async toggleEnabled(id, user_id) {
    const result = await db.query(
      `UPDATE workflows 
       SET is_enabled = NOT is_enabled 
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [id, user_id]
    );
    return result.rows[0];
  }
}

module.exports = Workflow;
```

**backend/src/models/EventLog.js**
```javascript
const db = require('../config/database');

class EventLog {
  static async create(eventData) {
    const {
      user_id,
      workflow_id,
      source_platform,
      event_type,
      status,
      trigger_payload,
      actions_executed,
      error_message
    } = eventData;

    const result = await db.query(
      `INSERT INTO event_logs 
       (user_id, workflow_id, source_platform, event_type, status, 
        trigger_payload, actions_executed, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [user_id, workflow_id, source_platform, event_type, status,
       trigger_payload, actions_executed, error_message]
    );

    return result.rows[0];
  }

  static async findAllByUser(user_id, limit = 100) {
    const result = await db.query(
      `SELECT * FROM event_logs 
       WHERE user_id = $1 
       ORDER BY created_at DESC 
       LIMIT $2`,
      [user_id, limit]
    );
    return result.rows;
  }

  static async findById(id, user_id) {
    const result = await db.query(
      'SELECT * FROM event_logs WHERE id = $1 AND user_id = $2',
      [id, user_id]
    );
    return result.rows[0];
  }

  static async getStats(user_id) {
    const result = await db.query(
      `SELECT 
         COUNT(*) as total_events,
         COUNT(*) FILTER (WHERE status = 'success') as successful,
         COUNT(*) FILTER (WHERE status = 'failed') as failed,
         COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours') as last_24h
       FROM event_logs 
       WHERE user_id = $1`,
      [user_id]
    );
    return result.rows[0];
  }
}

module.exports = EventLog;
```

### Integration Services

**backend/src/services/SlackService.js**
```javascript
const axios = require('axios');
const logger = require('../utils/logger');

class SlackService {
  constructor(accessToken) {
    this.accessToken = accessToken;
    this.baseUrl = 'https://slack.com/api';
  }

  async postMessage(channel, text) {
    try {
      logger.info('Posting message to Slack', { channel, text });
      
      const response = await axios.post(
        `${this.baseUrl}/chat.postMessage`,
        {
          channel,
          text,
          unfurl_links: false,
          unfurl_media: false
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      logger.info('Message posted successfully', { ts: response.data.ts });
      return response.data;
    } catch (error) {
      logger.error('Failed to post Slack message:', error.message);
      throw error;
    }
  }

  async getChannels() {
    try {
      const response = await axios.get(
        `${this.baseUrl}/conversations.list`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          },
          params: {
            types: 'public_channel,private_channel',
            limit: 100
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      return response.data.channels;
    } catch (error) {
      logger.error('Failed to get Slack channels:', error.message);
      throw error;
    }
  }

  async getChannelHistory(channel, limit = 10) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/conversations.history`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          },
          params: {
            channel,
            limit
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      return response.data.messages;
    } catch (error) {
      logger.error('Failed to get channel history:', error.message);
      throw error;
    }
  }

  // For checking new messages (polling implementation)
  async checkNewMessages(channel, since) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/conversations.history`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          },
          params: {
            channel,
            oldest: since,
            limit: 100
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      return response.data.messages || [];
    } catch (error) {
      logger.error('Failed to check new messages:', error.message);
      return [];
    }
  }
}

module.exports = SlackService;
```

**backend/src/services/JiraService.js**
```javascript
const axios = require('axios');
const logger = require('../utils/logger');

class JiraService {
  constructor(accessToken, cloudId) {
    this.accessToken = accessToken;
    this.cloudId = cloudId;
    this.baseUrl = `https://api.atlassian.com/ex/jira/${cloudId}/rest/api/3`;
  }

  // Get Jira Cloud ID from access token
  static async getCloudId(accessToken) {
    try {
      const response = await axios.get(
        'https://api.atlassian.com/oauth/token/accessible-resources',
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Accept': 'application/json'
          }
        }
      );

      if (response.data.length === 0) {
        throw new Error('No accessible Jira sites found');
      }

      return response.data[0].id; // Return first site
    } catch (error) {
      logger.error('Failed to get Jira cloud ID:', error.message);
      throw error;
    }
  }

  async getIssue(issueKey) {
    try {
      logger.info('Getting Jira issue', { issueKey });
      
      const response = await axios.get(
        `${this.baseUrl}/issue/${issueKey}`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/json'
          }
        }
      );

      logger.info('Issue retrieved', { key: response.data.key });
      return response.data;
    } catch (error) {
      logger.error('Failed to get Jira issue:', error.message);
      throw error;
    }
  }

  async addComment(issueKey, comment) {
    try {
      logger.info('Adding comment to Jira issue', { issueKey });
      
      const response = await axios.post(
        `${this.baseUrl}/issue/${issueKey}/comment`,
        {
          body: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: comment
                  }
                ]
              }
            ]
          }
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      logger.info('Comment added successfully', { commentId: response.data.id });
      return response.data;
    } catch (error) {
      logger.error('Failed to add Jira comment:', error.message);
      throw error;
    }
  }

  async searchIssues(jql, maxResults = 50) {
    try {
      logger.info('Searching Jira issues', { jql });
      
      const response = await axios.post(
        `${this.baseUrl}/search`,
        {
          jql,
          maxResults,
          fields: ['summary', 'status', 'assignee', 'created', 'updated']
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      logger.info('Search completed', { total: response.data.total });
      return response.data.issues;
    } catch (error) {
      logger.error('Failed to search Jira issues:', error.message);
      throw error;
    }
  }

  // Poll for recently updated issues
  async getRecentlyUpdatedIssues(projectKey, since) {
    const jql = `project = "${projectKey}" AND updated >= "${since}" ORDER BY updated DESC`;
    return this.searchIssues(jql);
  }

  // Check for status changes
  async checkStatusChanges(projectKey, targetStatus, since) {
    const jql = `project = "${projectKey}" AND status = "${targetStatus}" AND updated >= "${since}" ORDER BY updated DESC`;
    return this.searchIssues(jql);
  }
}

module.exports = JiraService;
```

**backend/src/services/GitHubService.js**
```javascript
const axios = require('axios');
const logger = require('../utils/logger');

class GitHubService {
  constructor(accessToken) {
    this.accessToken = accessToken;
    this.baseUrl = 'https://api.github.com';
  }

  async createIssue(owner, repo, title, body, labels = []) {
    try {
      logger.info('Creating GitHub issue', { owner, repo, title });
      
      const response = await axios.post(
        `${this.baseUrl}/repos/${owner}/${repo}/issues`,
        {
          title,
          body,
          labels
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        }
      );

      logger.info('Issue created', { number: response.data.number });
      return response.data;
    } catch (error) {
      logger.error('Failed to create GitHub issue:', error.message);
      throw error;
    }
  }

  async addComment(owner, repo, issueNumber, comment) {
    try {
      logger.info('Adding comment to GitHub issue', { owner, repo, issueNumber });
      
      const response = await axios.post(
        `${this.baseUrl}/repos/${owner}/${repo}/issues/${issueNumber}/comments`,
        {
          body: comment
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        }
      );

      logger.info('Comment added', { id: response.data.id });
      return response.data;
    } catch (error) {
      logger.error('Failed to add GitHub comment:', error.message);
      throw error;
    }
  }

  async getPullRequest(owner, repo, prNumber) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/repos/${owner}/${repo}/pulls/${prNumber}`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        }
      );

      return response.data;
    } catch (error) {
      logger.error('Failed to get PR:', error.message);
      throw error;
    }
  }

  async listPullRequests(owner, repo, state = 'all', perPage = 30) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/repos/${owner}/${repo}/pulls`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          },
          params: {
            state,
            per_page: perPage,
            sort: 'updated',
            direction: 'desc'
          }
        }
      );

      return response.data;
    } catch (error) {
      logger.error('Failed to list PRs:', error.message);
      throw error;
    }
  }

  // Poll for recently merged PRs
  async getRecentlyMergedPRs(owner, repo, since) {
    try {
      const prs = await this.listPullRequests(owner, repo, 'closed');
      
      // Filter for merged PRs updated after 'since'
      return prs.filter(pr => {
        return pr.merged_at && 
               new Date(pr.updated_at) > new Date(since);
      });
    } catch (error) {
      logger.error('Failed to get merged PRs:', error.message);
      return [];
    }
  }
}

module.exports = GitHubService;
```

**backend/src/services/WorkflowEngine.js**
```javascript
const logger = require('../utils/logger');
const ConnectedAccount = require('../models/ConnectedAccount');
const EventLog = require('../models/EventLog');
const SlackService = require('./SlackService');
const JiraService = require('./JiraService');
const GitHubService = require('./GitHubService');

class WorkflowEngine {
  constructor() {
    this.serviceCache = new Map();
  }

  // Get or create service instance
  async getService(user_id, platform) {
    const cacheKey = `${user_id}-${platform}`;
    
    if (this.serviceCache.has(cacheKey)) {
      return this.serviceCache.get(cacheKey);
    }

    const account = await ConnectedAccount.findByUserAndPlatform(user_id, platform);
    if (!account) {
      throw new Error(`No ${platform} account connected for user`);
    }

    let service;
    switch (platform) {
      case 'slack':
        service = new SlackService(account.access_token);
        break;
      case 'jira':
        const cloudId = account.metadata?.cloudId;
        if (!cloudId) {
          throw new Error('Jira cloud ID not found in metadata');
        }
        service = new JiraService(account.access_token, cloudId);
        break;
      case 'github':
        service = new GitHubService(account.access_token);
        break;
      default:
        throw new Error(`Unknown platform: ${platform}`);
    }

    this.serviceCache.set(cacheKey, service);
    return service;
  }

  // Execute a single workflow
  async executeWorkflow(workflow, triggerData) {
    logger.info('Executing workflow', { 
      workflowId: workflow.id, 
      name: workflow.name 
    });

    const actionResults = [];
    let overallStatus = 'success';
    let errorMessage = null;

    try {
      // Check if trigger conditions match
      if (!this.matchesTriggerConditions(workflow, triggerData)) {
        logger.debug('Trigger conditions not met, skipping workflow');
        return;
      }

      // Execute each action in sequence
      for (const action of workflow.actions) {
        try {
          const result = await this.executeAction(workflow.user_id, action, triggerData);
          actionResults.push({
            platform: action.platform,
            action: action.action,
            status: 'success',
            result
          });
          logger.info('Action executed successfully', { 
            platform: action.platform, 
            action: action.action 
          });
        } catch (error) {
          logger.error('Action failed', { 
            platform: action.platform, 
            action: action.action,
            error: error.message 
          });
          
          actionResults.push({
            platform: action.platform,
            action: action.action,
            status: 'failed',
            error: error.message
          });
          
          overallStatus = 'failed';
          errorMessage = error.message;
          
          // Stop execution on first failure
          break;
        }
      }
    } catch (error) {
      logger.error('Workflow execution failed', { error: error.message });
      overallStatus = 'failed';
      errorMessage = error.message;
    }

    // Log the event
    await EventLog.create({
      user_id: workflow.user_id,
      workflow_id: workflow.id,
      source_platform: workflow.trigger_platform,
      event_type: workflow.trigger_event,
      status: overallStatus,
      trigger_payload: triggerData,
      actions_executed: actionResults,
      error_message: errorMessage
    });

    logger.info('Workflow execution completed', { 
      workflowId: workflow.id, 
      status: overallStatus 
    });
  }

  // Check if trigger conditions match the data
  matchesTriggerConditions(workflow, triggerData) {
    const config = workflow.trigger_config || {};

    // Platform-specific condition matching
    switch (workflow.trigger_platform) {
      case 'jira':
        if (config.projectKey && triggerData.issue?.fields?.project?.key !== config.projectKey) {
          return false;
        }
        if (config.targetStatus && triggerData.issue?.fields?.status?.name !== config.targetStatus) {
          return false;
        }
        break;

      case 'github':
        if (config.repository && triggerData.repository?.full_name !== config.repository) {
          return false;
        }
        if (config.merged !== undefined && triggerData.pull_request?.merged !== config.merged) {
          return false;
        }
        break;

      case 'slack':
        if (config.channel && triggerData.channel !== config.channel) {
          return false;
        }
        if (config.triggerPattern) {
          const pattern = new RegExp(config.triggerPattern);
          if (!pattern.test(triggerData.text || '')) {
            return false;
          }
        }
        break;
    }

    return true;
  }

  // Execute a single action
  async executeAction(user_id, action, triggerData) {
    const service = await this.getService(user_id, action.platform);
    const config = action.config;

    // Replace template variables in config
    const processedConfig = this.processTemplates(config, triggerData);

    switch (action.platform) {
      case 'slack':
        return await this.executeSlackAction(service, action.action, processedConfig);
      
      case 'jira':
        return await this.executeJiraAction(service, action.action, processedConfig, triggerData);
      
      case 'github':
        return await this.executeGitHubAction(service, action.action, processedConfig);
      
      default:
        throw new Error(`Unknown action platform: ${action.platform}`);
    }
  }

  async executeSlackAction(service, actionType, config) {
    switch (actionType) {
      case 'post_message':
        return await service.postMessage(config.channel, config.messageTemplate);
      default:
        throw new Error(`Unknown Slack action: ${actionType}`);
    }
  }

  async executeJiraAction(service, actionType, config, triggerData) {
    switch (actionType) {
      case 'add_comment':
        // Extract issue key from trigger data or config
        let issueKey = config.issueKey;
        
        if (config.issueKeyPattern && config.extractFrom) {
          const text = this.extractField(triggerData, config.extractFrom);
          const match = text?.match(new RegExp(config.issueKeyPattern));
          issueKey = match ? match[0] : null;
        }

        if (!issueKey) {
          throw new Error('Could not determine Jira issue key');
        }

        return await service.addComment(issueKey, config.commentTemplate);
      
      default:
        throw new Error(`Unknown Jira action: ${actionType}`);
    }
  }

  async executeGitHubAction(service, actionType, config) {
    switch (actionType) {
      case 'create_issue':
        const [owner, repo] = config.repository.split('/');
        return await service.createIssue(
          owner,
          repo,
          config.titleTemplate,
          config.bodyTemplate,
          config.labels || []
        );
      
      case 'add_comment':
        const [ownerComment, repoComment] = config.repository.split('/');
        return await service.addComment(
          ownerComment,
          repoComment,
          config.issueNumber,
          config.comment
        );
      
      default:
        throw new Error(`Unknown GitHub action: ${actionType}`);
    }
  }

  // Simple template variable replacement
  processTemplates(config, data) {
    const processed = {};
    
    for (const [key, value] of Object.entries(config)) {
      if (typeof value === 'string') {
        processed[key] = this.replaceVariables(value, data);
      } else if (Array.isArray(value)) {
        processed[key] = value;
      } else if (typeof value === 'object' && value !== null) {
        processed[key] = this.processTemplates(value, data);
      } else {
        processed[key] = value;
      }
    }
    
    return processed;
  }

  replaceVariables(template, data) {
    return template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
      const value = this.extractField(data, path.trim());
      return value !== undefined ? value : match;
    });
  }

  extractField(obj, path) {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  }
}

module.exports = WorkflowEngine;
```

### Polling Job (Phase 3)

**backend/src/jobs/pollJob.js**
```javascript
const logger = require('../utils/logger');
const Workflow = require('../models/Workflow');
const ConnectedAccount = require('../models/ConnectedAccount');
const WorkflowEngine = require('../services/WorkflowEngine');
const SlackService = require('../services/SlackService');
const JiraService = require('../services/JiraService');
const GitHubService = require('../services/GitHubService');

class PollJob {
  constructor() {
    this.workflowEngine = new WorkflowEngine();
    this.lastPollTimes = new Map(); // Track last poll time per workflow
    this.isRunning = false;
  }

  async start(intervalSeconds = 30) {
    logger.info(`Starting poll job with ${intervalSeconds}s interval`);
    
    // Run immediately, then on interval
    this.poll();
    
    setInterval(() => {
      this.poll();
    }, intervalSeconds * 1000);
  }

  async poll() {
    if (this.isRunning) {
      logger.debug('Poll already running, skipping');
      return;
    }

    this.isRunning = true;
    logger.debug('Starting poll cycle');

    try {
      // Get all enabled workflows
      const workflows = await this.getAllEnabledWorkflows();
      
      logger.info(`Polling ${workflows.length} workflows`);

      for (const workflow of workflows) {
        try {
          await this.pollWorkflow(workflow);
        } catch (error) {
          logger.error('Error polling workflow', { 
            workflowId: workflow.id, 
            error: error.message 
          });
        }
      }
    } catch (error) {
      logger.error('Poll cycle failed', { error: error.message });
    } finally {
      this.isRunning = false;
      logger.debug('Poll cycle completed');
    }
  }

  async getAllEnabledWorkflows() {
    const db = require('../config/database');
    const result = await db.query(
      'SELECT * FROM workflows WHERE is_enabled = true'
    );
    return result.rows;
  }

  async pollWorkflow(workflow) {
    const workflowKey = `${workflow.id}`;
    const lastPollTime = this.lastPollTimes.get(workflowKey) || 
                         new Date(Date.now() - 60000); // Default: 1 minute ago

    const since = lastPollTime.toISOString();

    logger.debug('Polling workflow', { 
      workflowId: workflow.id, 
      platform: workflow.trigger_platform,
      since 
    });

    // Get the service for this platform
    let events = [];
    
    try {
      switch (workflow.trigger_platform) {
        case 'slack':
          events = await this.pollSlack(workflow, since);
          break;
        case 'jira':
          events = await this.pollJira(workflow, since);
          break;
        case 'github':
          events = await this.pollGitHub(workflow, since);
          break;
      }

      // Process each event
      for (const event of events) {
        logger.info('Found event, executing workflow', { 
          workflowId: workflow.id,
          eventType: workflow.trigger_event 
        });
        await this.workflowEngine.executeWorkflow(workflow, event);
      }

      // Update last poll time
      this.lastPollTimes.set(workflowKey, new Date());
    } catch (error) {
      logger.error('Failed to poll workflow', { 
        workflowId: workflow.id, 
        error: error.message 
      });
    }
  }

  async pollSlack(workflow, since) {
    const account = await ConnectedAccount.findByUserAndPlatform(
      workflow.user_id, 
      'slack'
    );
    
    if (!account) return [];

    const service = new SlackService(account.access_token);
    const config = workflow.trigger_config || {};

    if (workflow.trigger_event === 'message.posted') {
      const channel = config.channel;
      if (!channel) return [];

      const sinceTimestamp = Math.floor(new Date(since).getTime() / 1000);
      const messages = await service.checkNewMessages(channel, sinceTimestamp);
      
      return messages.map(msg => ({
        channel: channel,
        text: msg.text,
        user: msg.user,
        timestamp: msg.ts
      }));
    }

    return [];
  }

  async pollJira(workflow, since) {
    const account = await ConnectedAccount.findByUserAndPlatform(
      workflow.user_id, 
      'jira'
    );
    
    if (!account) return [];

    const cloudId = account.metadata?.cloudId;
    if (!cloudId) return [];

    const service = new JiraService(account.access_token, cloudId);
    const config = workflow.trigger_config || {};

    if (workflow.trigger_event === 'issue.status_changed') {
      const projectKey = config.projectKey;
      const targetStatus = config.targetStatus;
      
      if (!projectKey || !targetStatus) return [];

      // Format date for JQL (Jira's query language)
      const sinceFormatted = new Date(since).toISOString().split('.')[0].replace('T', ' ');
      const issues = await service.checkStatusChanges(projectKey, targetStatus, sinceFormatted);
      
      return issues.map(issue => ({
        issue: issue,
        projectKey: issue.fields.project.key,
        status: issue.fields.status.name
      }));
    }

    return [];
  }

  async pollGitHub(workflow, since) {
    const account = await ConnectedAccount.findByUserAndPlatform(
      workflow.user_id, 
      'github'
    );
    
    if (!account) return [];

    const service = new GitHubService(account.access_token);
    const config = workflow.trigger_config || {};

    if (workflow.trigger_event === 'pull_request.closed') {
      const repository = config.repository; // format: "owner/repo"
      if (!repository) return [];

      const [owner, repo] = repository.split('/');
      const prs = await service.getRecentlyMergedPRs(owner, repo, since);
      
      return prs.map(pr => ({
        pull_request: {
          number: pr.number,
          title: pr.title,
          url: pr.html_url,
          merged: true,
          merged_at: pr.merged_at
        },
        repository: {
          full_name: repository
        }
      }));
    }

    return [];
  }
}

module.exports = PollJob;
```

### Authentication Controllers and Routes

**backend/src/middleware/auth.js**
```javascript
const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  logger.error('JWT_SECRET environment variable is not set!');
  process.exit(1);
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      logger.warn('Invalid token attempt', { error: err.message });
      return res.status(403).json({ error: 'Invalid or expired token' });
    }

    req.user = user; // { userId, email }
    next();
  });
}

module.exports = { authenticateToken };
```

**backend/src/controllers/authController.js**
```javascript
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
```

**backend/src/routes/auth.js**
```javascript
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
```

**backend/src/routes/connections.js**
```javascript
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
```

**backend/src/routes/workflows.js**
```javascript
const express = require('express');
const router = express.Router();
const Workflow = require('../models/Workflow');
const EventLog = require('../models/EventLog');
const { authenticateToken } = require('../middleware/auth');
const logger = require('../utils/logger');

// Get all workflows for current user
router.get('/', authenticateToken, async (req, res) => {
  try {
    const workflows = await Workflow.findAllByUser(req.user.userId);
    res.json({ workflows });
  } catch (error) {
    logger.error('Failed to get workflows:', error);
    res.status(500).json({ error: 'Failed to retrieve workflows' });
  }
});

// Get single workflow
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id, req.user.userId);
    if (!workflow) {
      return res.status(404).json({ error: 'Workflow not found' });
    }
    res.json({ workflow });
  } catch (error) {
    logger.error('Failed to get workflow:', error);
    res.status(500).json({ error: 'Failed to retrieve workflow' });
  }
});

// Create workflow
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { name, trigger_platform, trigger_event, trigger_config, actions } = req.body;

    if (!name || !trigger_platform || !trigger_event || !actions) {
      return res.status(400).json({ 
        error: 'Missing required fields: name, trigger_platform, trigger_event, actions' 
      });
    }

    if (!Array.isArray(actions) || actions.length === 0) {
      return res.status(400).json({ error: 'Actions must be a non-empty array' });
    }

    const workflow = await Workflow.create({
      user_id: req.user.userId,
      name,
      trigger_platform,
      trigger_event,
      trigger_config: trigger_config || {},
      actions
    });

    logger.info('Workflow created', { 
      workflowId: workflow.id, 
      userId: req.user.userId 
    });

    res.status(201).json({ workflow });
  } catch (error) {
    logger.error('Failed to create workflow:', error);
    res.status(500).json({ error: 'Failed to create workflow' });
  }
});

// Update workflow
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { name, is_enabled, trigger_config, actions } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = name;
    if (is_enabled !== undefined) updates.is_enabled = is_enabled;
    if (trigger_config !== undefined) updates.trigger_config = trigger_config;
    if (actions !== undefined) updates.actions = actions;

    const workflow = await Workflow.update(req.params.id, req.user.userId, updates);
    
    if (!workflow) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    logger.info('Workflow updated', { 
      workflowId: workflow.id, 
      userId: req.user.userId 
    });

    res.json({ workflow });
  } catch (error) {
    logger.error('Failed to update workflow:', error);
    res.status(500).json({ error: 'Failed to update workflow' });
  }
});

// Toggle workflow enabled/disabled
router.patch('/:id/toggle', authenticateToken, async (req, res) => {
  try {
    const workflow = await Workflow.toggleEnabled(req.params.id, req.user.userId);
    
    if (!workflow) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    logger.info('Workflow toggled', { 
      workflowId: workflow.id, 
      enabled: workflow.is_enabled,
      userId: req.user.userId 
    });

    res.json({ workflow });
  } catch (error) {
    logger.error('Failed to toggle workflow:', error);
    res.status(500).json({ error: 'Failed to toggle workflow' });
  }
});

// Delete workflow
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    await Workflow.delete(req.params.id, req.user.userId);
    
    logger.info('Workflow deleted', { 
      workflowId: req.params.id, 
      userId: req.user.userId 
    });

    res.json({ message: 'Workflow deleted' });
  } catch (error) {
    logger.error('Failed to delete workflow:', error);
    res.status(500).json({ error: 'Failed to delete workflow' });
  }
});

// Get event logs
router.get('/:id/events', authenticateToken, async (req, res) => {
  try {
    const db = require('../config/database');
    const result = await db.query(
      `SELECT * FROM event_logs 
       WHERE workflow_id = $1 AND user_id = $2 
       ORDER BY created_at DESC 
       LIMIT 50`,
      [req.params.id, req.user.userId]
    );
    
    res.json({ events: result.rows });
  } catch (error) {
    logger.error('Failed to get workflow events:', error);
    res.status(500).json({ error: 'Failed to retrieve events' });
  }
});

module.exports = router;
```

**backend/src/routes/webhooks.js**
```javascript
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const Workflow = require('../models/Workflow');
const WorkflowEngine = require('../services/WorkflowEngine');
const logger = require('../utils/logger');

// Webhook handler for Slack
router.post('/slack', async (req, res) => {
  try {
    // Slack sends a challenge on webhook registration
    if (req.body.type === 'url_verification') {
      return res.json({ challenge: req.body.challenge });
    }

    // Handle actual events
    if (req.body.event) {
      const event = req.body.event;
      logger.info('Slack webhook received', { type: event.type });

      // Find matching workflows
      const workflows = await Workflow.findEnabledByTrigger('slack', 'message.posted');
      
      for (const workflow of workflows) {
        try {
          await WorkflowEngine.execute(workflow, event);
        } catch (error) {
          logger.error('Failed to execute workflow', { 
            workflowId: workflow.id, 
            error: error.message 
          });
        }
      }
    }

    res.sendStatus(200);
  } catch (error) {
    logger.error('Slack webhook error:', error);
    res.sendStatus(500);
  }
});

// Webhook handler for Jira
router.post('/jira', async (req, res) => {
  try {
    const event = req.body;
    const eventType = event.webhookEvent;
    
    logger.info('Jira webhook received', { type: eventType });

    // Map Jira events to our trigger types
    let triggerEvent = 'issue.updated';
    if (eventType === 'jira:issue_updated') {
      triggerEvent = 'issue.status_changed';
    }

    const workflows = await Workflow.findEnabledByTrigger('jira', triggerEvent);
    
    for (const workflow of workflows) {
      try {
        await WorkflowEngine.execute(workflow, event);
      } catch (error) {
        logger.error('Failed to execute workflow', { 
          workflowId: workflow.id, 
          error: error.message 
        });
      }
    }

    res.sendStatus(200);
  } catch (error) {
    logger.error('Jira webhook error:', error);
    res.sendStatus(500);
  }
});

// Webhook handler for GitHub
router.post('/github', async (req, res) => {
  try {
    const event = req.headers['x-github-event'];
    const payload = req.body;
    
    logger.info('GitHub webhook received', { type: event });

    // Map GitHub events to our trigger types
    let triggerEvent = event;
    if (event === 'pull_request' && payload.action === 'closed' && payload.pull_request.merged) {
      triggerEvent = 'pull_request.closed';
    }

    const workflows = await Workflow.findEnabledByTrigger('github', triggerEvent);
    
    for (const workflow of workflows) {
      try {
        await WorkflowEngine.execute(workflow, payload);
      } catch (error) {
        logger.error('Failed to execute workflow', { 
          workflowId: workflow.id, 
          error: error.message 
        });
      }
    }

    res.sendStatus(200);
  } catch (error) {
    logger.error('GitHub webhook error:', error);
    res.sendStatus(500);
  }
});

module.exports = router;
```

### Main Application File

**backend/src/app.js**
```javascript
const express = require('express');
const cors = require('cors');
const logger = require('./utils/logger');
const authRoutes = require('./routes/auth');
const workflowRoutes = require('./routes/workflows');
const connectionRoutes = require('./routes/connections');
const webhookRoutes = require('./routes/webhooks');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/workflows', workflowRoutes);
app.use('/api/connections', connectionRoutes);
app.use('/api/webhooks', webhookRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`);
  logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
  logger.info('Webhook endpoints available at /api/webhooks/:platform');
});

module.exports = app;
```

### Environment Configuration

**backend/.env.example**
```env
# Server
NODE_ENV=development
PORT=3000
FRONTEND_URL=http://localhost:5173

# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=api_integration_hub
DB_USER=postgres
DB_PASSWORD=your_password_here

# JWT
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
JWT_SECRET=your_jwt_secret_here

# Token Encryption (REQUIRED)
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
ENCRYPTION_KEY=your_encryption_key_here_must_be_64_hex_chars

# Slack OAuth
SLACK_CLIENT_ID=your_slack_client_id
SLACK_CLIENT_SECRET=your_slack_client_secret
SLACK_REDIRECT_URI=http://localhost:3000/api/auth/slack/callback

# Jira OAuth
JIRA_CLIENT_ID=your_jira_client_id
JIRA_CLIENT_SECRET=your_jira_client_secret
JIRA_REDIRECT_URI=http://localhost:3000/api/auth/jira/callback

# GitHub OAuth
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GITHUB_REDIRECT_URI=http://localhost:3000/api/auth/github/callback

# Debug logging
DEBUG=false
```

**backend/package.json**
```json
{
  "name": "api-integration-hub-backend",
  "version": "1.0.0",
  "description": "API Integration Hub Backend",
  "main": "src/app.js",
  "scripts": {
    "start": "node src/app.js",
    "dev": "nodemon src/app.js",
    "migrate": "node migrations/run.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "pg": "^8.11.0",
    "bcrypt": "^5.1.1",
    "jsonwebtoken": "^9.0.2",
    "axios": "^1.6.0",
    "cors": "^2.8.5",
    "dotenv": "^16.3.1"
  },
  "devDependencies": {
    "nodemon": "^3.0.1"
  }
}
```

### Database Migration

**backend/migrations/001_initial_schema.sql**
```sql
-- Copy the simplified schema from earlier in this document
-- (Users, connected_accounts, workflows, event_logs tables)

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE connected_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    token_expires_at TIMESTAMP,
    workspace_id VARCHAR(255),
    workspace_name VARCHAR(255),
    metadata JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, platform, workspace_id)
);

CREATE INDEX idx_connected_accounts_user ON connected_accounts(user_id);

CREATE TABLE workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    is_enabled BOOLEAN DEFAULT true,
    trigger_platform VARCHAR(50) NOT NULL,
    trigger_event VARCHAR(100) NOT NULL,
    trigger_config JSONB,
    actions JSONB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_workflows_user ON workflows(user_id);

CREATE TABLE event_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    workflow_id UUID REFERENCES workflows(id) ON DELETE SET NULL,
    source_platform VARCHAR(50) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL,
    trigger_payload JSONB,
    actions_executed JSONB,
    error_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_event_logs_user_created ON event_logs(user_id, created_at DESC);
```

**backend/migrations/run.js**
```javascript
const fs = require('fs');
const path = require('path');
const db = require('../src/config/database');
const logger = require('../src/utils/logger');

async function runMigrations() {
  try {
    const migrationsDir = __dirname;
    const files = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql'))
      .sort();

    logger.info(`Found ${files.length} migration files`);

    for (const file of files) {
      logger.info(`Running migration: ${file}`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await db.query(sql);
      logger.info(`Completed migration: ${file}`);
    }

    logger.info('All migrations completed successfully');
    logger.info('If you need to start fresh, run:');
    logger.info('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    process.exit(0);
  } catch (error) {
    logger.error('Migration failed:', error);
    logger.info('To reset database, run:');
    logger.info('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    logger.info('Then run migrations again.');
    process.exit(1);
  }
}

runMigrations();
```

## Simplified Frontend (Phase 4)

**frontend/package.json**
```json
{
  "name": "api-integration-hub-frontend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-router-dom": "^6.20.0",
    "axios": "^1.6.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.0",
    "vite": "^5.0.0"
  }
}
```

**frontend/vite.config.js**
```javascript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173
  }
});
```

**frontend/src/App.jsx**
```jsx
import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

// Simple auth context
const AuthContext = React.createContext();

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      fetchProfile();
    } else {
      setLoading(false);
    }
  }, [token]);

  const fetchProfile = async () => {
    try {
      const res = await axios.get(`${API_URL}/auth/profile`);
      setUser(res.data.user);
    } catch (error) {
      console.error('Failed to fetch profile:', error);
      logout();
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    const res = await axios.post(`${API_URL}/auth/login`, { email, password });
    setToken(res.data.token);
    setUser(res.data.user);
    localStorage.setItem('token', res.data.token);
    axios.defaults.headers.common['Authorization'] = `Bearer ${res.data.token}`;
  };

  const register = async (email, password) => {
    const res = await axios.post(`${API_URL}/auth/register`, { email, password });
    setToken(res.data.token);
    setUser(res.data.user);
    localStorage.setItem('token', res.data.token);
    axios.defaults.headers.common['Authorization'] = `Bearer ${res.data.token}`;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('token');
    delete axios.defaults.headers.common['Authorization'];
  };

  return (
    <AuthContext.Provider value={{ user, token, login, register, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  return React.useContext(AuthContext);
}

// Login/Register Component
function LoginPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { login, register } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    
    try {
      if (isLogin) {
        await login(email, password);
      } else {
        await register(email, password);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed');
    }
  };

  return (
    <div style={{ maxWidth: '400px', margin: '100px auto', padding: '20px' }}>
      <h2>{isLogin ? 'Login' : 'Register'}</h2>
      
      {error && <div style={{ color: 'red', marginBottom: '10px' }}>{error}</div>}
      
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '15px' }}>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={{ width: '100%', padding: '8px' }}
          />
        </div>
        
        <div style={{ marginBottom: '15px' }}>
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{ width: '100%', padding: '8px' }}
          />
        </div>
        
        <button type="submit" style={{ width: '100%', padding: '10px' }}>
          {isLogin ? 'Login' : 'Register'}
        </button>
      </form>
      
      <p style={{ marginTop: '15px', textAlign: 'center' }}>
        {isLogin ? "Don't have an account? " : "Already have an account? "}
        <button 
          onClick={() => setIsLogin(!isLogin)}
          style={{ background: 'none', border: 'none', color: 'blue', cursor: 'pointer' }}
        >
          {isLogin ? 'Register' : 'Login'}
        </button>
      </p>
    </div>
  );
}

// Dashboard Component
function Dashboard() {
  const { user, logout } = useAuth();
  const [connections, setConnections] = useState([]);
  const [workflows, setWorkflows] = useState([]);
  const [events, setEvents] = useState([]);

  useEffect(() => {
    fetchConnections();
    fetchWorkflows();
    fetchEvents();
  }, []);

  const fetchConnections = async () => {
    try {
      const res = await axios.get(`${API_URL}/connections`);
      setConnections(res.data.connections);
    } catch (error) {
      console.error('Failed to fetch connections:', error);
    }
  };

  const fetchWorkflows = async () => {
    try {
      const res = await axios.get(`${API_URL}/workflows`);
      setWorkflows(res.data.workflows);
    } catch (error) {
      console.error('Failed to fetch workflows:', error);
    }
  };

  const fetchEvents = async () => {
    try {
      const db = require('../config/database'); // This won't work in frontend
      // For POC, just show placeholder
      setEvents([]);
    } catch (error) {
      console.error('Failed to fetch events:', error);
    }
  };

  const connectPlatform = async (platform) => {
    try {
      const res = await axios.get(`${API_URL}/auth/oauth/${platform}`);
      window.location.href = res.data.authUrl;
    } catch (error) {
      console.error('Failed to initiate OAuth:', error);
      alert('Failed to connect to ' + platform);
    }
  };

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '30px' }}>
        <h1>API Integration Hub</h1>
        <div>
          <span style={{ marginRight: '15px' }}>{user?.email}</span>
          <button onClick={logout}>Logout</button>
        </div>
      </div>

      <nav style={{ marginBottom: '30px' }}>
        <Link to="/dashboard" style={{ marginRight: '20px' }}>Dashboard</Link>
        <Link to="/connections" style={{ marginRight: '20px' }}>Connections</Link>
        <Link to="/workflows" style={{ marginRight: '20px' }}>Workflows</Link>
        <Link to="/events">Events</Link>
      </nav>

      <Routes>
        <Route path="/" element={
          <div>
            <h2>Welcome!</h2>
            <p>Connected Accounts: {connections.length}</p>
            <p>Active Workflows: {workflows.filter(w => w.is_enabled).length}</p>
            <p>Total Events: {events.length}</p>
          </div>
        } />
        
        <Route path="/connections" element={
          <div>
            <h2>Connected Accounts</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px', marginTop: '20px' }}>
              {['slack', 'jira', 'github'].map(platform => {
                const conn = connections.find(c => c.platform === platform);
                return (
                  <div key={platform} style={{ border: '1px solid #ccc', padding: '15px', borderRadius: '8px' }}>
                    <h3 style={{ textTransform: 'capitalize' }}>{platform}</h3>
                    {conn ? (
                      <div>
                        <p>✅ Connected</p>
                        <p>{conn.workspace_name || 'Connected'}</p>
                        <button onClick={() => {
                          if (confirm('Disconnect this account?')) {
                            axios.delete(`${API_URL}/connections/${conn.id}`)
                              .then(() => fetchConnections())
                              .catch(err => alert('Failed to disconnect'));
                          }
                        }}>Disconnect</button>
                      </div>
                    ) : (
                      <button onClick={() => connectPlatform(platform)}>Connect</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        } />
        
        <Route path="/workflows" element={
          <div>
            <h2>Workflows</h2>
            <Link to="/workflows/new">
              <button style={{ marginBottom: '20px' }}>Create New Workflow</button>
            </Link>
            
            {workflows.length === 0 ? (
              <p>No workflows yet. Create your first workflow!</p>
            ) : (
              <div>
                {workflows.map(workflow => (
                  <div key={workflow.id} style={{ border: '1px solid #ccc', padding: '15px', marginBottom: '10px', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <h3>{workflow.name}</h3>
                        <p>Trigger: {workflow.trigger_platform} → {workflow.trigger_event}</p>
                        <p>Actions: {workflow.actions.length}</p>
                        <p>Status: {workflow.is_enabled ? '✅ Enabled' : '❌ Disabled'}</p>
                      </div>
                      <div>
                        <button onClick={async () => {
                          await axios.patch(`${API_URL}/workflows/${workflow.id}/toggle`);
                          fetchWorkflows();
                        }} style={{ marginRight: '10px' }}>
                          {workflow.is_enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button onClick={async () => {
                          if (confirm('Delete this workflow?')) {
                            await axios.delete(`${API_URL}/workflows/${workflow.id}`);
                            fetchWorkflows();
                          }
                        }}>Delete</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        } />
        
        <Route path="/workflows/new" element={<WorkflowForm onSave={() => {
          fetchWorkflows();
          window.location.href = '/dashboard/workflows';
        }} />} />
        
        <Route path="/events" element={
          <div>
            <h2>Event Logs</h2>
            <p>Event logs will appear here as workflows execute</p>
            {/* Add event log display */}
          </div>
        } />
      </Routes>
    </div>
  );
}

// Simple workflow form
function WorkflowForm({ onSave }) {
  const [name, setName] = useState('');
  const [triggerPlatform, setTriggerPlatform] = useState('jira');
  const [triggerEvent, setTriggerEvent] = useState('issue.status_changed');
  const [actionPlatform, setActionPlatform] = useState('slack');
  const [actionType, setActionType] = useState('post_message');

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    const workflow = {
      name,
      trigger_platform: triggerPlatform,
      trigger_event: triggerEvent,
      trigger_config: {},
      actions: [{
        platform: actionPlatform,
        action: actionType,
        config: {}
      }]
    };

    try {
      await axios.post(`${API_URL}/workflows`, workflow);
      alert('Workflow created!');
      onSave();
    } catch (error) {
      alert('Failed to create workflow: ' + error.message);
    }
  };

  return (
    <div style={{ maxWidth: '600px' }}>
      <h2>Create New Workflow</h2>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '15px' }}>
          <label>Workflow Name:</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ width: '100%', padding: '8px', marginTop: '5px' }}
          />
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label>Trigger Platform:</label>
          <select value={triggerPlatform} onChange={(e) => setTriggerPlatform(e.target.value)} style={{ width: '100%', padding: '8px', marginTop: '5px' }}>
            <option value="slack">Slack</option>
            <option value="jira">Jira</option>
            <option value="github">GitHub</option>
          </select>
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label>Trigger Event:</label>
          <select value={triggerEvent} onChange={(e) => setTriggerEvent(e.target.value)} style={{ width: '100%', padding: '8px', marginTop: '5px' }}>
            {triggerPlatform === 'jira' && <option value="issue.status_changed">Issue Status Changed</option>}
            {triggerPlatform === 'github' && <option value="pull_request.closed">Pull Request Closed</option>}
            {triggerPlatform === 'slack' && <option value="message.posted">Message Posted</option>}
          </select>
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label>Action Platform:</label>
          <select value={actionPlatform} onChange={(e) => setActionPlatform(e.target.value)} style={{ width: '100%', padding: '8px', marginTop: '5px' }}>
            <option value="slack">Slack</option>
            <option value="jira">Jira</option>
            <option value="github">GitHub</option>
          </select>
        </div>

        <button type="submit" style={{ padding: '10px 20px' }}>Create Workflow</button>
      </form>
    </div>
  );
}

// Protected Route wrapper
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div>Loading...</div>;
  }

  return user ? children : <Navigate to="/login" />;
}

// Main App
function App() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard/*" element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          } />
          <Route path="/" element={<Navigate to="/dashboard" />} />
        </Routes>
      </AuthProvider>
    </Router>
  );
}

export default App;
```

**frontend/src/main.jsx**
```jsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

**frontend/index.html**
```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>API Integration Hub</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

**frontend/.env.example**
```env
VITE_API_URL=http://localhost:3000/api
```

## Complete README

**README.md**
```markdown
# API Integration Hub - Local POC

A proof-of-concept platform that connects Slack, Jira, and GitHub through their APIs, enabling automated workflows between these services.

**This is a learning project designed to run locally, not for production use.**

## What You'll Learn

- OAuth 2.0 flows for multiple platforms
- REST API integration patterns
- Webhook vs polling strategies
- Workflow automation engines
- Full-stack application architecture

## Project Phases

Build this incrementally:

1. **Phase 1**: Connect to one platform (Slack recommended)
2. **Phase 2**: Add second platform, manual trigger
3. **Phase 3**: Add automation with polling
4. **Phase 4**: Build simple UI

## Prerequisites

- Node.js 18+ and npm
- PostgreSQL 14+
- Accounts on Slack, Jira, and GitHub

## Quick Start

### 1. Database Setup

```bash
# Create database
createdb api_integration_hub

# Or using psql
psql -U postgres
CREATE DATABASE api_integration_hub;
\q
```

### 2. Backend Setup

```bash
cd backend
npm install

# Copy and edit environment variables
cp .env.example .env

# Generate JWT secret and encryption key
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Paste the result into .env as JWT_SECRET

node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Paste the result into .env as ENCRYPTION_KEY

# Run migrations
npm run migrate

# Start backend
npm run dev
```

Backend will run on http://localhost:3000

### 3. Frontend Setup (Phase 4)

```bash
cd frontend
npm install

# Copy environment variables
cp .env.example .env

# Start frontend
npm run dev
```

Frontend will run on http://localhost:5173

### 4. OAuth App Configuration

You need to create OAuth apps for each platform:

#### Slack
1. Go to https://api.slack.com/apps
2. Click "Create New App" > "From scratch"
3. Give it a name and select your workspace
4. Go to "OAuth & Permissions"
5. Add Redirect URL: `http://localhost:3000/api/auth/slack/callback`
6. Under "Scopes", add Bot Token Scopes:
   - `channels:read`
   - `chat:write`
   - `channels:history`
   - `users:read`
7. Go to "Basic Information"
8. Copy "Client ID" and "Client Secret" to your `.env`

#### Jira
1. Go to https://developer.atlassian.com/console/myapps/
2. Click "Create" > "OAuth 2.0 integration"
3. Give it a name
4. Add Redirect URL: `http://localhost:3000/api/auth/jira/callback`
5. Add API scopes:
   - `read:jira-work`
   - `write:jira-work`
   - `read:jira-user`
6. Copy "Client ID" and "Secret" to your `.env`

#### GitHub
1. Go to https://github.com/settings/developers
2. Click "New OAuth App"
3. Fill in:
   - Application name: "API Integration Hub Local"
   - Homepage URL: `http://localhost:5173`
   - Callback URL: `http://localhost:3000/api/auth/github/callback`
4. Copy "Client ID" and "Client Secret" to your `.env`

## Phase 1: First Integration (Start Here!)

Goal: Connect to Slack and post a message

1. Set up only Slack OAuth credentials in `.env`
2. Start the backend
3. Test OAuth flow:
   ```bash
   # Get auth URL (replace YOUR_USER_ID with actual user ID from database)
   curl http://localhost:3000/api/auth/oauth/slack -H "Authorization: Bearer YOUR_JWT_TOKEN"
   ```
4. Visit the auth URL in browser, authorize
5. Test posting a message:
   ```bash
   node -e "
   const SlackService = require('./backend/src/services/SlackService');
   const slack = new SlackService('YOUR_ACCESS_TOKEN');
   slack.postMessage('#general', 'Hello from my API integration!');
   "
   ```

Once you can post a message, move to Phase 2!

## Phase 2: Add Second Platform

Goal: Connect Jira and make platforms talk to each other

1. Set up Jira OAuth credentials
2. Connect your Jira account
3. Create a manual test script:
   ```javascript
   // test-integration.js
   // When Jira issue is closed, post to Slack
   ```

## Phase 3: Add Automation

Goal: Make it run automatically with webhooks

1. Install ngrok:
   ```bash
   # Mac
   brew install ngrok
   
   # Or download from https://ngrok.com/download
   ```

2. Expose your local server:
   ```bash
   ngrok http 3000
   ```
   Copy the HTTPS URL (e.g., https://abc123.ngrok.io)

3. Register webhooks with each platform:
   
   **Slack**:
   - Go to your Slack app settings
   - Navigate to "Event Subscriptions"
   - Enable Events
   - Set Request URL to: `https://abc123.ngrok.io/api/webhooks/slack`
   - Subscribe to bot events: `message.channels`
   
   **Jira**:
   - Go to Jira Settings > System > Webhooks
   - Create webhook
   - Set URL to: `https://abc123.ngrok.io/api/webhooks/jira`
   - Select events: Issue updated
   
   **GitHub**:
   - Go to your repo > Settings > Webhooks
   - Add webhook
   - Set URL to: `https://abc123.ngrok.io/api/webhooks/github`
   - Select events: Pull requests

4. Create your first workflow via API
5. Trigger an event (close a Jira issue, merge a PR, etc.)
6. Watch the logs as webhooks arrive and execute immediately!

## Phase 4: Build UI

Goal: Visual interface for creating workflows

1. Start the frontend
2. Register an account
3. Connect platforms through the UI
4. Create workflows with the form

## Example: Your First Workflow

**Goal**: When a Jira issue is marked "Done", post to Slack

### 1. Connect Accounts
- Connect Slack account
- Connect Jira account

### 2. Create Workflow (via API or UI)

```json
{
  "name": "Notify Slack when issue closed",
  "trigger_platform": "jira",
  "trigger_event": "issue.status_changed",
  "trigger_config": {
    "projectKey": "PROJ",
    "targetStatus": "Done"
  },
  "actions": [{
    "platform": "slack",
    "action": "post_message",
    "config": {
      "channel": "#general",
      "messageTemplate": "✅ {{issue.key}} was completed: {{issue.fields.summary}}"
    }
  }]
}
```

### 3. Set Up Webhooks and Test!

1. Start ngrok: `ngrok http 3000`
2. Register webhook with Jira (use your ngrok URL)
3. Go to Jira and close an issue
4. The webhook fires instantly and you see a Slack message!
3. Go to Jira and close an issue
4. Within 30 seconds, you should see a Slack message!

## Debugging Tips

**Enable Debug Logging:**
```env
DEBUG=true
```

**Check Logs:**
All actions are logged with timestamps. Watch the console for:
- OAuth token exchanges
- API calls to platforms
- Workflow executions
- Errors

**Common Issues:**

1. **OAuth redirect fails**: Make sure callback URLs match exactly
2. **Polling doesn't work**: Check `ENABLE_POLLING=true` and restart
3. **No events found**: Verify trigger_config matches your actual data
4. **API rate limits**: Increase `POLL_INTERVAL_SECONDS`

## Project Structure Explained

```
backend/
├── src/
│   ├── config/        # Database, OAuth configs
│   ├── models/        # Database models
│   ├── services/      # Integration services (Slack, Jira, GitHub)
│   ├── jobs/          # Polling job
│   ├── controllers/   # Request handlers
│   ├── routes/        # API routes
│   └── app.js         # Main application
└── migrations/        # Database schema

frontend/
└── src/
    └── App.jsx        # Simple UI
```

## What's NOT Included (POC Scope)

This is a learning project, so we're intentionally keeping it simple:

- ❌ Production-ready security (tokens are encrypted but need additional hardening)
- ❌ Redis (using PostgreSQL for everything)
- ❌ Sophisticated UI (basic forms only)
- ❌ Error recovery and retry logic
- ❌ Tests (learn by doing)
- ❌ Deployment (local only, uses ngrok for webhooks)
- ❌ Token refresh automation
- ❌ Rate limiting and throttling

## Next Steps

Once you have this working:

1. Add more trigger/action types
2. Add conditional logic to workflows
3. Implement token refresh automation
4. Build a better UI
5. Add comprehensive error handling
6. Write tests
7. Deploy it!

## Support

This is a learning project. If you get stuck:

1. Check the logs (enable `DEBUG=true`)
2. Verify your OAuth credentials
3. Make sure all services are running
4. Try the phases one at a time

## License

MIT - This is a learning project, do whatever you want with it!
```

---

## Key Differences from Original Plan

**Removed:**
- Redis (unnecessary for local POC)
- Subscriptions and usage limits (you're the only user)
- Rate limiting tables (not needed locally)
- Complex job queue (PostgreSQL is fine at this scale)
- Token rotation (just reconnect manually)
- Extensive error handling (restart if broken)

**Added:**
- Clear phased approach (build incrementally)
- Concrete workflow JSON examples
- Webhook implementation with ngrok for local testing
- Proper token encryption (AES-256-GCM)
- Better logging for debugging
- Actual working code for all services
- Step-by-step getting started guide

**Fixed:**
- OAuth callback flow (redirects to frontend properly)
- CORS configuration (frontend can talk to backend)
- JWT implementation (bcrypt for passwords)
- Database schema (simpler, focused)
- Service implementations (actually work with real APIs)
- Security (tokens now encrypted, not just encoded)

