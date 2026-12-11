// POST /api/login  { password }  ->  { token }
const { configured, makeToken, safeEq } = require('../lib/server');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (!configured()) return res.status(500).json({ error: 'Server not set up: add APP_PASSWORD and AUTH_SECRET in Vercel.' });
  const pw = (req.body && req.body.password) || '';
  if (!safeEq(pw, process.env.APP_PASSWORD)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return res.status(401).json({ error: 'Wrong password' });
  }
  res.json({ token: makeToken() });
};
