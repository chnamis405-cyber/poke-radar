'use strict';

const express = require('express');
const path = require('node:path');
const { initGeocoder, lookupLocationText } = require('./geocoder');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SPAWN_TTL_MS = 15 * 60 * 1000;
const MAX_SPAWNS = 200; // 記憶體上限保護

const globalSpawnMap = new Map();

app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public')));

function parseExpiry(value, now = Date.now()) {
  if (value === undefined || value === null || value === '') return now + SPAWN_TTL_MS;
  const numeric = Number(value);
  const expiry = Number.isFinite(numeric) ? numeric : Date.parse(value);
  return Number.isFinite(expiry) ? expiry : now + SPAWN_TTL_MS;
}

function makeSpawnKey(name, lat, lon) {
  return `${String(name).trim().toLowerCase()}_${Number(lat).toFixed(4)}_${Number(lon).toFixed(4)}`;
}

function normalizeSpawn(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Each spawn must be an object');
  }
  const name = String(input.name || input.pokemonName || '').trim();
  const lat = Number(input.lat ?? input.latitude);
  const lon = Number(input.lon ?? input.lng ?? input.longitude);

  if (
    !name || name.length > 100 ||
    !Number.isFinite(lat) || lat < -90 || lat > 90 ||
    !Number.isFinite(lon) || lon < -180 || lon > 180
  ) {
    throw new TypeError('A valid name, latitude, and longitude are required');
  }

  const now = Date.now();
  return {
    id: input.id ?? makeSpawnKey(name, lat, lon),
    pokemonId: Number(input.pokemonId || input.pokedexId) || 149,
    name,
    gender: String(input.gender || '⚲'),
    ivPercent: Number.isFinite(Number(input.ivPercent)) ? Number(input.ivPercent) : 100,
    ivDetail: String(input.ivDetail || '15/15/15'),
    cp: Number.isFinite(Number(input.cp)) ? Number(input.cp) : 0,
    level: Number.isFinite(Number(input.level)) ? Number(input.level) : 30,
    lat,
    lon,
    coords: `${lat}, ${lon}`,
    location: String(input.location || ''),
    expireAt: parseExpiry(input.expireAt ?? input.expiresAt, now)
  };
}

function enforceMapLimit() {
  while (globalSpawnMap.size > MAX_SPAWNS) {
    const oldestKey = globalSpawnMap.keys().next().value;
    globalSpawnMap.delete(oldestKey);
  }
}

// 接收外部座標推播（支援單筆物件或陣列）
app.post('/api/webhook', async (req, res) => {
  const payloads = Array.isArray(req.body) ? req.body : [req.body];
  if (payloads.length > 500) {
    return res.status(413).json({ error: 'At most 500 spawns may be submitted at once' });
  }

  try {
    const received = [];
    for (const payload of payloads) {
      const spawn = normalizeSpawn(payload);
      if (!spawn.location) {
        spawn.location = await lookupLocationText(spawn.lat, spawn.lon);
      }
      if (spawn.expireAt > Date.now()) {
        globalSpawnMap.set(makeSpawnKey(spawn.name, spawn.lat, spawn.lon), spawn);
        received.push(spawn);
      }
    }
    enforceMapLimit();
    return res.status(202).json({ received: received.length });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

// 提供前端每 30 秒輪詢的最新座標
app.get('/api/pokemon', (req, res) => {
  const now = Date.now();
  const data = [...globalSpawnMap.values()]
    .filter((spawn) => spawn.expireAt > now)
    .sort((a, b) => b.expireAt - a.expireAt);
  res.json({ updatedAt: now, count: data.length, data });
});

// 防休眠健康檢查端點（供 UptimeRobot / Cron-job.org 呼叫）
app.get('/health', (req, res) => {
  res.json({ status: 'ok', activeSpawns: globalSpawnMap.size, uptime: Math.floor(process.uptime()) });
});

function cleanExpiredSpawns() {
  const now = Date.now();
  for (const [key, spawn] of globalSpawnMap) {
    if (spawn.expireAt <= now) globalSpawnMap.delete(key);
  }
}

// 啟動時預載全球高 IV 示範座標，確保剛部署完成打開網頁就有完整畫面
async function seedInitialSpawns() {
  const samples = [
    { pokemonId: 149, name: '快龍 (Dragonite)', gender: '♂', ivPercent: 100, ivDetail: '15/15/15', cp: 3245, level: 30, lat: 24.061721, lon: 120.699412, expireAt: Date.now() + 14 * 60 * 1000 },
    { pokemonId: 445, name: '烈咬陸鯊 (Garchomp)', gender: '♀', ivPercent: 96, ivDetail: '15/14/14', cp: 3110, level: 28, lat: 35.543210, lon: 136.912345, expireAt: Date.now() + 11 * 60 * 1000 },
    { pokemonId: 248, name: '班基拉斯 (Tyranitar)', gender: '♂', ivPercent: 100, ivDetail: '15/15/15', cp: 3502, level: 35, lat: 40.758896, lon: -73.985130, expireAt: Date.now() + 18 * 60 * 1000 },
    { pokemonId: 376, name: '巨金怪 (Metagross)', gender: '⚲', ivPercent: 100, ivDetail: '15/15/15', cp: 2890, level: 27, lat: 35.658034, lon: 139.701636, expireAt: Date.now() + 9 * 60 * 1000 },
    { pokemonId: 448, name: '路卡利歐 (Lucario)', gender: '♂', ivPercent: 100, ivDetail: '15/15/15', cp: 2315, level: 30, lat: 22.796123, lon: 120.295432, expireAt: Date.now() + 16 * 60 * 1000 },
    { pokemonId: 143, name: '卡比獸 (Snorlax)', gender: '♂', ivPercent: 93, ivDetail: '14/14/14', cp: 2760, level: 30, lat: 34.052235, lon: -118.243683, expireAt: Date.now() + 12 * 60 * 1000 }
  ];

  for (const item of samples) {
    const spawn = normalizeSpawn(item);
    spawn.location = await lookupLocationText(spawn.lat, spawn.lon);
    globalSpawnMap.set(makeSpawnKey(spawn.name, spawn.lat, spawn.lon), spawn);
  }
}

setInterval(cleanExpiredSpawns, 10 * 1000).unref();

async function start() {
  await initGeocoder();
  await seedInitialSpawns();
  app.listen(PORT, () => console.log(`Poké Radar Ultimate listening on port ${PORT}`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Startup failed:', error);
    process.exitCode = 1;
  });
}

module.exports = { app, globalSpawnMap, makeSpawnKey, normalizeSpawn, start };
