/**
 * PM2 process file for production DigitalOcean.
 * Keeps OMR on the venv Python even after pm2 restart / redeploy.
 *
 * Start: pm2 start ecosystem.config.cjs
 */
module.exports = {
  apps: [
    {
      name: 'viswam-api',
      script: 'index.js',
      cwd: '/var/www/viswam-backend',
      env: {
        NODE_ENV: 'production',
        OMR_PYTHON_BIN: '/opt/omr-venv/bin/python',
      },
    },
  ],
};
