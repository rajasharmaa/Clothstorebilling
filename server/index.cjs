const http = require('http');
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

// Load server/.env without extra dotenv dependency
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .forEach((line) => {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    });
}

const PORT = Number(process.env.PORT) || 5000;
const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI in server/.env');
  process.exit(1);
}

const client = new MongoClient(MONGODB_URI);
let db = null;

async function getDb() {
  if (!db) {
    await client.connect();
    db = client.db('tara_pos');
    console.log('[MongoDB] Connected to Atlas cluster0');
  }
  return db;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 15 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {});

  const url = new URL(req.url, `http://localhost:${PORT}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      await getDb();
      return sendJson(res, 200, { ok: true, db: 'connected' });
    }

    if (req.method === 'POST' && url.pathname === '/api/sync') {
      const database = await getDb();
      const body = await readBody(req);
      const shopId = String(body.shopId || 'tara_collection');
      const snapshot = body.snapshot;
      if (!snapshot || typeof snapshot !== 'object') {
        return sendJson(res, 400, { ok: false, error: 'Missing snapshot' });
      }

      const now = new Date().toISOString();
      await database.collection('snapshots').updateOne(
        { _id: shopId },
        { $set: { snapshot, updatedAt: now } },
        { upsert: true }
      );

      // Also mirror key arrays into dedicated collections for easy viewing in MongoDB Atlas
      const syncArray = async (colName, items) => {
        if (!Array.isArray(items) || items.length === 0) return;
        const ops = items.map((item) => ({
          updateOne: {
            filter: { _id: `${shopId}_${item.id}` },
            update: { $set: { ...item, shopId, syncedAt: now } },
            upsert: true,
          },
        }));
        await database.collection(colName).bulkWrite(ops, { ordered: false });
      };

      await Promise.all([
        syncArray('products', snapshot.products),
        syncArray('sales', snapshot.sales),
        syncArray('customers', snapshot.customers),
        syncArray('expenses', snapshot.expenses),
      ]);

      return sendJson(res, 200, { ok: true, syncedAt: now });
    }

    if (req.method === 'GET' && url.pathname === '/api/pull') {
      const database = await getDb();
      const shopId = url.searchParams.get('shopId') || 'tara_collection';
      const doc = await database.collection('snapshots').findOne({ _id: shopId });
      return sendJson(res, 200, { ok: true, snapshot: doc?.snapshot || null, updatedAt: doc?.updatedAt || null });
    }

    return sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    console.error('[Sync Error]', err.message);
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Tara POS Sync Server] Listening on http://0.0.0.0:${PORT}`);
  getDb().catch((err) => console.error('[MongoDB Initial Connect Error]', err.message));
});
