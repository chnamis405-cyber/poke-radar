'use strict';

const express = require('express');
const path = require('node:path');
const { initGeocoder, lookupLocationText } = require('./geocoder');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SPAWN_TTL_MS = 15 * 60 * 1000;
const globalSpawnMap = new Map();

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function parseExpiry(value, now = Date.now()) {
  if (value === undefined || value === null || value === '') return now + SPAWN_TTL_MS;
  const numeric = Number(value);
  const expiry = Number.isFinite(numeric) ? numeric : Date.parse(value);
  return Number.isFinite(expiry) ? expiry : now + SPAWN_TTL_MS;
}

function makeSpawnKey(name, lat, lon) {
  return `${String(name).trim().toLowerCase()}_${Number(lat)}_${Number(lon)}`;
}

function normalizeSpawn(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Each spawn must be an object');
  const name = String(input.name || input.pokemonName || '').trim();
  const lat = Number(input.lat ?? input.latitude);
  const lon = Number(input.lon ?? input.lng ?? input.longitude);
  if (!name || name.length > 100 || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
      !Number.isFinite(lon) || lon < -180 || lon > 180) throw new TypeError('A valid name, latitude, and longitude are required');

  const now = Date.now();
  return {
    id: input.id ?? makeSpawnKey(name, lat, lon), name,
    gender: String(input.gender || ''),
    ivPercent: Number.isFinite(Number(input.ivPercent)) ? Number(input.ivPercent) : 0,
    ivDetail: String(input.ivDetail || ''),
    cp: Number.isFinite(Number(input.cp)) ? Number(input.cp) : 0,
    level: Number.isFinite(Number(input.level)) ? Number(input.level) : 0,
    lat, lon, coords: `${lat}, ${lon}`,
    location: String(input.location || ''),
    expireAt: parseExpiry(input.expireAt ?? input.expiresAt, now)
  };
}

app.post('/api/webhook', async (req, res) => {
  const payloads = Array.isArray(req.body) ? req.body : [req.body];
  if (payloads.length > 500) return res.status(413).json({ error: 'At most 500 spawns may be submitted at once' });

  try {
    const received = [];
    for (const payload of payloads) {
      const spawn = normalizeSpawn(payload);
      if (!spawn.location) spawn.location = await lookupLocationText(spawn.lat, spawn.lon);
      if (spawn.expireAt > Date.now()) {
        globalSpawnMap.set(makeSpawnKey(spawn.name, spawn.lat, spawn.lon), spawn);
        received.push(spawn);
      }
    }
    return res.status(202).json({ received: received.length });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

app.get('/api/pokemon', (req, res) => {
  const now = Date.now();
  const data = [...globalSpawnMap.values()].filter((spawn) => spawn.expireAt > now);
  res.json({ data });
});

function cleanExpiredSpawns() {
  const now = Date.now();
  for (const [key, spawn] of globalSpawnMap) {
    if (spawn.expireAt <= now) globalSpawnMap.delete(key);
  }
}

setInterval(cleanExpiredSpawns, 10 * 1000).unref();

async function synchronizeSpawns() { cleanExpiredSpawns(); }

async function start() {
  await initGeocoder();
  app.listen(PORT, () => console.log(`Poké Radar listening on port ${PORT}`));
  setInterval(() => synchronizeSpawns().catch((error) => console.error('Spawn sync failed:', error)), 30 * 1000).unref();
}

if (require.main === module) {
  start().catch((error) => { console.error('Unable to initialize geocoder:', error); process.exitCode = 1; });
}

module.exports = { app, globalSpawnMap, makeSpawnKey, normalizeSpawn, start };
