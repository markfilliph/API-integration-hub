-- API Integration Hub Database Schema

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
