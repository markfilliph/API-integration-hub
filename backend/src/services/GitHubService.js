const axios = require('axios');
const logger = require('../utils/logger');

class GitHubService {
  constructor(accessToken) {
    this.accessToken = accessToken;
    this.baseUrl = 'https://api.github.com';
  }

  async createIssue(owner, repo, title, body, labels = []) {
    try {
      logger.info('Creating GitHub issue', { owner, repo, title });

      const response = await axios.post(
        `${this.baseUrl}/repos/${owner}/${repo}/issues`,
        {
          title,
          body,
          labels
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        }
      );

      logger.info('Issue created', { number: response.data.number });
      return response.data;
    } catch (error) {
      logger.error('Failed to create GitHub issue:', error.message);
      throw error;
    }
  }

  async addComment(owner, repo, issueNumber, comment) {
    try {
      logger.info('Adding comment to GitHub issue', { owner, repo, issueNumber });

      const response = await axios.post(
        `${this.baseUrl}/repos/${owner}/${repo}/issues/${issueNumber}/comments`,
        {
          body: comment
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        }
      );

      logger.info('Comment added', { id: response.data.id });
      return response.data;
    } catch (error) {
      logger.error('Failed to add GitHub comment:', error.message);
      throw error;
    }
  }

  async getPullRequest(owner, repo, prNumber) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/repos/${owner}/${repo}/pulls/${prNumber}`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          }
        }
      );

      return response.data;
    } catch (error) {
      logger.error('Failed to get PR:', error.message);
      throw error;
    }
  }

  async listPullRequests(owner, repo, state = 'all', perPage = 30) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/repos/${owner}/${repo}/pulls`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Accept': 'application/vnd.github.v3+json'
          },
          params: {
            state,
            per_page: perPage,
            sort: 'updated',
            direction: 'desc'
          }
        }
      );

      return response.data;
    } catch (error) {
      logger.error('Failed to list PRs:', error.message);
      throw error;
    }
  }

  // Poll for recently merged PRs
  async getRecentlyMergedPRs(owner, repo, since) {
    try {
      const prs = await this.listPullRequests(owner, repo, 'closed');

      // Filter for merged PRs updated after 'since'
      return prs.filter(pr => {
        return pr.merged_at &&
               new Date(pr.updated_at) > new Date(since);
      });
    } catch (error) {
      logger.error('Failed to get merged PRs:', error.message);
      return [];
    }
  }
}

module.exports = GitHubService;
