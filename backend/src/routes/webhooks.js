const express = require('express');
const router = express.Router();
const Workflow = require('../models/Workflow');
const WorkflowEngine = require('../services/WorkflowEngine');
const logger = require('../utils/logger');

const workflowEngine = new WorkflowEngine();

// Slack webhook endpoint
router.post('/slack', async (req, res) => {
  try {
    // Handle Slack URL verification challenge
    if (req.body.type === 'url_verification') {
      return res.json({ challenge: req.body.challenge });
    }

    logger.info('Received Slack webhook', { event: req.body.event });

    // Find workflows triggered by Slack events
    const workflows = await Workflow.findEnabledByTrigger('slack', 'message.posted');

    for (const workflow of workflows) {
      await workflowEngine.executeWorkflow(workflow, req.body.event);
    }

    res.json({ ok: true });
  } catch (error) {
    logger.error('Slack webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Jira webhook endpoint
router.post('/jira', async (req, res) => {
  try {
    logger.info('Received Jira webhook', { event: req.body.webhookEvent });

    const eventType = req.body.webhookEvent;

    // Map Jira webhook events to our trigger events
    let triggerEvent = null;
    if (eventType === 'jira:issue_updated') {
      triggerEvent = 'issue.status_changed';
    }

    if (triggerEvent) {
      const workflows = await Workflow.findEnabledByTrigger('jira', triggerEvent);

      for (const workflow of workflows) {
        await workflowEngine.executeWorkflow(workflow, req.body);
      }
    }

    res.json({ ok: true });
  } catch (error) {
    logger.error('Jira webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// GitHub webhook endpoint
router.post('/github', async (req, res) => {
  try {
    const eventType = req.headers['x-github-event'];
    logger.info('Received GitHub webhook', { event: eventType });

    // Map GitHub webhook events to our trigger events
    let triggerEvent = null;
    if (eventType === 'pull_request' && req.body.action === 'closed' && req.body.pull_request?.merged) {
      triggerEvent = 'pull_request.closed';
    }

    if (triggerEvent) {
      const workflows = await Workflow.findEnabledByTrigger('github', triggerEvent);

      for (const workflow of workflows) {
        await workflowEngine.executeWorkflow(workflow, req.body);
      }
    }

    res.json({ ok: true });
  } catch (error) {
    logger.error('GitHub webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

module.exports = router;
