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
