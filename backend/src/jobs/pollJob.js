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
