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
