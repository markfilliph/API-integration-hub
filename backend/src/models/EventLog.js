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
