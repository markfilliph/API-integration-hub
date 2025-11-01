const axios = require('axios');
const logger = require('../utils/logger');

class SlackService {
  constructor(accessToken) {
    this.accessToken = accessToken;
    this.baseUrl = 'https://slack.com/api';
  }

  async postMessage(channel, text) {
    try {
      logger.info('Posting message to Slack', { channel, text });

      const response = await axios.post(
        `${this.baseUrl}/chat.postMessage`,
        {
          channel,
          text,
          unfurl_links: false,
          unfurl_media: false
        },
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      logger.info('Message posted successfully', { ts: response.data.ts });
      return response.data;
    } catch (error) {
      logger.error('Failed to post Slack message:', error.message);
      throw error;
    }
  }

  async getChannels() {
    try {
      const response = await axios.get(
        `${this.baseUrl}/conversations.list`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          },
          params: {
            types: 'public_channel,private_channel',
            limit: 100
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      return response.data.channels;
    } catch (error) {
      logger.error('Failed to get Slack channels:', error.message);
      throw error;
    }
  }

  async getChannelHistory(channel, limit = 10) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/conversations.history`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          },
          params: {
            channel,
            limit
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      return response.data.messages;
    } catch (error) {
      logger.error('Failed to get channel history:', error.message);
      throw error;
    }
  }

  // For checking new messages (polling implementation)
  async checkNewMessages(channel, since) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/conversations.history`,
        {
          headers: {
            'Authorization': `Bearer ${this.accessToken}`
          },
          params: {
            channel,
            oldest: since,
            limit: 100
          }
        }
      );

      if (!response.data.ok) {
        throw new Error(`Slack API error: ${response.data.error}`);
      }

      return response.data.messages || [];
    } catch (error) {
      logger.error('Failed to check new messages:', error.message);
      return [];
    }
  }
}

module.exports = SlackService;
