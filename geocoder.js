'use strict';

const path = require('node:path');
const geocoder = require('local-reverse-geocoder');
const countries = require('i18n-iso-countries');

countries.registerLocale(require('i18n-iso-countries/langs/en.json'));

let initialization;
let initialized = false;

// 經緯度網格快取（小數點後2位約 1.1km 範圍共用同一地名，大幅降低 CPU 運算）
const gridCache = new Map();
const MAX_GRID_CACHE = 2000;

function initGeocoder() {
  if (initialized) return Promise.resolve();
  if (initialization) return initialization;

  initialization = new Promise((resolve, reject) => {
    geocoder.init(
      {
        citiesFileOverride: 'cities1000',
        load: {
          admin1: true,
          admin2: true,
          admin3And4: false,
          alternateNames: false
        },
        dumpDirectory: path.resolve(__dirname, 'geo-cache')
      },
      (error) => {
        if (error) {
          initialization = undefined;
          reject(error);
          return;
        }
        initialized = true;
        resolve();
      }
    );
  });

  return initialization;
}

function getResult(results) {
  return (Array.isArray(results) ? results[0] : results) || {};
}

function lookupLocationText(lat, lon) {
  if (!initialized) return Promise.resolve(`${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`);

  const latitude = Number(lat);
  const longitude = Number(lon);
  if (
    !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    !Number.isFinite(longitude) || longitude < -180 || longitude > 180
  ) {
    return Promise.resolve('Unknown Location');
  }

  // 檢查網格快取
  const gridKey = `${latitude.toFixed(2)}_${longitude.toFixed(2)}`;
  if (gridCache.has(gridKey)) {
    return Promise.resolve(gridCache.get(gridKey));
  }

  return new Promise((resolve) => {
    geocoder.lookUp({ latitude, longitude }, (error, results) => {
      if (error) {
        resolve(`${latitude.toFixed(4)}, ${longitude.toFixed(4)}`);
        return;
      }
      const place = getResult(results);
      const countryCode = place.countryCode || place.country_code;
      const country = countryCode ? countries.getName(countryCode, 'en') : null;
      const locality = place.name || place.city || place.locality;
      const admin1 = place.admin1 || place.admin1Name || place.admin1_name;
      const admin2 = place.admin2 || place.admin2Name || place.admin2_name;

      const parts = [];
      for (const value of [locality, admin2, admin1, country]) {
        if (typeof value === 'string' && value.trim()) {
          const clean = value.trim();
          if (!parts.some((part) => part.toLowerCase() === clean.toLowerCase())) {
            parts.push(clean);
          }
        }
      }

      const formatted = parts.length > 0 ? parts.join(', ') : `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

      // 寫入快取（超過上限時刪除最舊的一筆）
      if (gridCache.size >= MAX_GRID_CACHE) {
        const firstKey = gridCache.keys().next().value;
        gridCache.delete(firstKey);
      }
      gridCache.set(gridKey, formatted);

      resolve(formatted);
    });
  });
}

module.exports = { initGeocoder, lookupLocationText };
