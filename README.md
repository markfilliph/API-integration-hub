# API Integration Hub

A proof-of-concept platform that connects Slack, Jira, and GitHub through their APIs, enabling automated workflows between these services.

## Features

- **Multi-Platform OAuth Authentication** - Secure OAuth 2.0 integration with Slack, Jira, and GitHub
- **Workflow Automation** - Create custom workflows with triggers and actions
- **Event Logging** - Track all workflow executions for debugging
- **Token Security** - AES-256-GCM encryption for stored OAuth tokens
- **Flexible Triggers** - Support for webhooks and polling

## Tech Stack

- **Backend**: Node.js, Express.js
- **Database**: PostgreSQL
- **Security**: bcrypt, JWT, AES-256-GCM encryption
- **APIs**: Slack, Jira (Atlassian), GitHub

## Project Structure

```
api-integration-hub/
├── backend/
│   ├── src/
│   │   ├── config/         # Database and OAuth configuration
│   │   ├── controllers/    # Request handlers
│   │   ├── middleware/     # Authentication middleware
│   │   ├── models/         # Database models
│   │   ├── services/       # Platform API services
│   │   ├── routes/         # API routes
│   │   ├── utils/          # Utility functions (logger, encryption)
│   │   ├── jobs/           # Background jobs (polling)
│   │   └── app.js          # Main application entry point
│   ├── migrations/         # Database migrations
│   ├── package.json
│   └── .env.example
└── README.md
```

## Getting Started

### Prerequisites

- Node.js (v16 or higher)
- PostgreSQL (v13 or higher)
- OAuth credentials for Slack, Jira, and/or GitHub

### Installation

1. **Clone the repository**
   ```bash
   cd API_Integration_hub/backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up PostgreSQL database**
   ```bash
   # Create database
   createdb api_integration_hub
   ```

4. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your actual values
   ```

   **Important**: Generate secure keys for production:
   ```bash
   # Generate JWT secret (32+ characters)
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

   # Generate encryption key (exactly 64 hex chars / 32 bytes)
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

5. **Run database migrations**
   ```bash
   npm run migrate
   ```

6. **Start the server**
   ```bash
   # Development with auto-reload
   npm run dev

   # Production
   npm start
   ```

The server will start on `http://localhost:3000`

## OAuth Setup

### Slack App Setup

1. Go to [Slack API](https://api.slack.com/apps)
2. Create a new app
3. Add OAuth scopes: `channels:read`, `chat:write`, `users:read`, `channels:history`
4. Set redirect URL: `http://localhost:3000/api/auth/slack/callback`
5. Copy Client ID and Client Secret to `.env`

### Jira App Setup

1. Go to [Atlassian Developer Console](https://developer.atlassian.com/console/myapps/)
2. Create an OAuth 2.0 integration
3. Add scopes: `read:jira-work`, `write:jira-work`, `read:jira-user`
4. Set callback URL: `http://localhost:3000/api/auth/jira/callback`
5. Copy Client ID and Client Secret to `.env`

### GitHub App Setup

1. Go to GitHub Settings > Developer Settings > OAuth Apps
2. Create a new OAuth app
3. Set authorization callback URL: `http://localhost:3000/api/auth/github/callback`
4. Copy Client ID and Client Secret to `.env`

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/profile` - Get current user profile
- `GET /api/auth/oauth/:platform` - Initiate OAuth flow
- `GET /api/auth/:platform/callback` - OAuth callback handler

### Connections

- `GET /api/connections` - List connected accounts
- `DELETE /api/connections/:id` - Disconnect account

### Workflows

- `GET /api/workflows` - List all workflows
- `GET /api/workflows/:id` - Get workflow by ID
- `POST /api/workflows` - Create new workflow
- `PUT /api/workflows/:id` - Update workflow
- `PATCH /api/workflows/:id/toggle` - Toggle workflow enabled status
- `DELETE /api/workflows/:id` - Delete workflow
- `GET /api/workflows/logs/all` - Get event logs
- `GET /api/workflows/logs/stats` - Get event statistics

### Webhooks

- `POST /api/webhooks/slack` - Slack webhook endpoint
- `POST /api/webhooks/jira` - Jira webhook endpoint
- `POST /api/webhooks/github` - GitHub webhook endpoint

## Workflow Examples

### Example 1: Jira Issue Closed → Slack Message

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

### Example 2: GitHub PR Merged → Jira Comment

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

### Example 3: Slack Message → GitHub Issue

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

## Testing with ngrok (for Webhooks)

To test webhooks locally, use ngrok:

```bash
# Install ngrok
# Download from https://ngrok.com/download

# Start ngrok
ngrok http 3000

# Update webhook URLs in platform settings to use ngrok URL
# Example: https://your-ngrok-url.ngrok.io/api/webhooks/slack
```

## Development Phases

### Phase 1: Single Platform (Slack) ✅
- Basic OAuth authentication
- Simple API calls
- No database required yet

### Phase 2: Multi-Platform + Database ✅
- Add Jira and GitHub
- PostgreSQL for token storage
- Manual workflow triggers

### Phase 3: Automation ✅
- Webhook endpoints
- Polling job for platforms without webhooks
- Automatic workflow execution

### Phase 4: UI (Optional)
- React frontend
- Workflow builder UI
- Connection management

## Security Considerations

- OAuth tokens are encrypted using AES-256-GCM before storage
- JWT tokens for API authentication
- All passwords hashed with bcrypt
- Environment variables for sensitive data
- Helmet.js for security headers
- Input validation on all endpoints

## Troubleshooting

### Database Connection Issues
```bash
# Check PostgreSQL is running
pg_isready

# Verify connection
psql -U postgres -d api_integration_hub -c "SELECT 1"
```

### OAuth Errors
- Verify redirect URIs match exactly in platform settings
- Check OAuth scopes are correctly configured
- Ensure client ID and secret are correct in `.env`

### Encryption Key Issues
- Encryption key must be exactly 64 hex characters (32 bytes)
- Generate a new one: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## License

MIT

## Contributing

This is a proof-of-concept project for learning purposes. Feel free to fork and experiment!

## Acknowledgments

- Built as a learning project to understand OAuth flows and API integrations
- Inspired by automation platforms like Zapier and IFTTT
