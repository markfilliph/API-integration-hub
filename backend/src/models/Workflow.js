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
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
       RETURNING *`,
      [user_id, name, trigger_platform, trigger_event, JSON.stringify(trigger_config), JSON.stringify(actions)]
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
