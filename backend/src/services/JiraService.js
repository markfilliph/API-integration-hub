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
