// Simple console logger with timestamps for POC
// For production, use Winston or Pino

const logger = {
  info: (message, ...args) => {
    console.log(`[${new Date().toISOString()}] INFO:`, message, ...args);
  },
  error: (message, ...args) => {
    console.error(`[${new Date().toISOString()}] ERROR:`, message, ...args);
  },
  debug: (message, ...args) => {
    if (process.env.DEBUG) {
      console.log(`[${new Date().toISOString()}] DEBUG:`, message, ...args);
    }
  },
  warn: (message, ...args) => {
    console.warn(`[${new Date().toISOString()}] WARN:`, message, ...args);
  }
};

module.exports = logger;
