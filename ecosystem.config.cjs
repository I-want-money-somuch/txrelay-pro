module.exports = {
  apps: [{
    name: 'txrelay-api',
    script: 'packages/server/dist/index.js',
    instances: 2,
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
    },
    max_memory_restart: '500M',
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
  }, {
    name: 'txrelay-worker',
    script: 'packages/server/dist/worker.js',
    instances: 1,
    env: {
      NODE_ENV: 'production',
    },
    max_memory_restart: '300M',
  }],
};
