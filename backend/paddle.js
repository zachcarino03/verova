const logger = require('./logger');

// Environment is validated at startup (server.js REQUIRED_ENV_VARS) — never default it,
// so we can't accidentally run against the wrong Paddle account.
function getConfig() {
  const env = process.env.PADDLE_ENVIRONMENT;
  if (env !== 'sandbox' && env !== 'production') {
    throw new Error(`PADDLE_ENVIRONMENT must be "sandbox" or "production", got: ${env}`);
  }
  const apiKey = env === 'sandbox' ? process.env.PADDLE_SANDBOX_API_KEY : process.env.PADDLE_LIVE_API_KEY;
  if (!apiKey) {
    throw new Error(`Missing ${env === 'sandbox' ? 'PADDLE_SANDBOX_API_KEY' : 'PADDLE_LIVE_API_KEY'} for PADDLE_ENVIRONMENT=${env}`);
  }
  const apiBase = env === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
  return { env, apiKey, apiBase };
}

async function paddleRequest(path, options = {}) {
  const { apiKey, apiBase } = getConfig();
  const res = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    logger.error('[paddle] API request failed', { path, status: res.status, body });
    throw new Error(`Paddle API ${path} failed: ${res.status}`);
  }
  return res.json();
}

// Creates a one-time customer portal session URL — Paddle's equivalent of
// LemonSqueezy's static "my-orders" link, but scoped to a specific customer.
async function createPortalSessionUrl(paddleCustomerId) {
  const data = await paddleRequest(`/customers/${paddleCustomerId}/portal-sessions`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return data.data.urls.general.overview;
}

module.exports = { paddleRequest, createPortalSessionUrl, getConfig };
