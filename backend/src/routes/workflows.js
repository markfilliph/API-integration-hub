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

// Toggle workflow enabled status
router.patch('/:id/toggle', authenticateToken, async (req, res) => {
  try {
    const workflow = await Workflow.toggleEnabled(req.params.id, req.user.userId);

    if (!workflow) {
      return res.status(404).json({ error: 'Workflow not found' });
    }

    logger.info('Workflow toggled', {
      workflowId: workflow.id,
      isEnabled: workflow.is_enabled,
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

// Get event logs for user
router.get('/logs/all', authenticateToken, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const logs = await EventLog.findAllByUser(req.user.userId, limit);
    res.json({ logs });
  } catch (error) {
    logger.error('Failed to get event logs:', error);
    res.status(500).json({ error: 'Failed to retrieve event logs' });
  }
});

// Get event log stats
router.get('/logs/stats', authenticateToken, async (req, res) => {
  try {
    const stats = await EventLog.getStats(req.user.userId);
    res.json({ stats });
  } catch (error) {
    logger.error('Failed to get event stats:', error);
    res.status(500).json({ error: 'Failed to retrieve event stats' });
  }
});

module.exports = router;
