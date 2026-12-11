// GET /api/data -> { rev, db }      PUT /api/data { baseRev, db } -> { rev } or 409 with the newer copy
const { KEY, isAuthed, redis } = require('../lib/server');

module.exports = async (req, res) => {
  if (!isAuthed(req)) return res.status(401).json({ error: 'Please sign in again' });
  try {
    const raw = await redis(['GET', KEY]);
    const cur = raw ? JSON.parse(raw) : null;
    const rev = cur ? cur.rev : 0;
    if (req.method === 'GET') return res.json({ rev, db: cur ? cur.db : null });
    if (req.method === 'PUT') {
      const { baseRev, db } = req.body || {};
      if (!db || !Array.isArray(db.patients)) return res.status(400).json({ error: 'Bad data' });
      if (baseRev !== rev) return res.status(409).json({ rev, db: cur ? cur.db : null });
      await redis(['SET', KEY, JSON.stringify({ rev: rev + 1, db })]);
      return res.json({ rev: rev + 1 });
    }
    res.setHeader('Allow', 'GET, PUT');
    res.status(405).end();
  } catch (e) {
    res.status(500).json({ error: 'Storage error: ' + e.message });
  }
};
