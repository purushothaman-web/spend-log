const { createApp } = require('../backend/dist/app');
const { connectToDatabase, pingDatabase } = require('../backend/dist/db/mongo');
const { isSmtpConfigured } = require('../backend/dist/services/mailer');

const vercelOrigin =
  process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL}`
    : undefined;

if (!process.env.FRONTEND_URL && vercelOrigin) {
  process.env.FRONTEND_URL = vercelOrigin;
}
if (!process.env.CORS_ORIGIN && (process.env.FRONTEND_URL || vercelOrigin)) {
  process.env.CORS_ORIGIN = process.env.FRONTEND_URL || vercelOrigin;
}

const app = createApp({ disableLogging: true });

function sendJsonError(res, status, code, message, retryable = false) {
  return res.status(status).json({
    error: { code, message, retryable },
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');

  const baseOrigin = process.env.FRONTEND_URL || vercelOrigin || 'http://localhost';
  const pathname = new URL(req.url || '/', baseOrigin).pathname;

  if (pathname !== '/api/health' && !pathname.startsWith('/api/v1/')) {
    return sendJsonError(res, 404, 'NOT_FOUND', 'Unknown endpoint');
  }

  if (
    !isSmtpConfigured() &&
    /^\/api\/v1\/auth\/(register|forgot-password|resend-verification)\/?$/i.test(pathname)
  ) {
    return sendJsonError(
      res,
      503,
      'UNAVAILABLE',
      'Email delivery is not configured. Please try again later.',
      true
    );
  }

  if (pathname === '/api/health') {
    const ok = await pingDatabase();
    return res.status(ok ? 200 : 503).json({ ok });
  }

  try {
    await connectToDatabase();
  } catch (err) {
    console.error('Database unavailable', err instanceof Error ? err.name : 'Error');
    return sendJsonError(res, 503, 'UNAVAILABLE', 'Database unavailable', true);
  }

  return app(req, res);
};
