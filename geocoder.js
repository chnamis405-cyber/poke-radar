'use strict';

const path = require('node:path');
const geocoder = require('local-reverse-geocoder');
const countries = require('i18n-iso-countries');

countries.registerLocale(require('i18n-iso-countries/langs/en.json'));

let initialization;
let initialized = false;

function initGeocoder() {
  if (initialized) return Promise.resolve();
  if (initialization) return initialization;

  initialization = new Promise((resolve, reject) => {
    geocoder.init({
      citiesFileOverride: 'cities1000',
      load: { admin1: true, admin2: true, admin3And4: false, alternateNames: false },
      dumpDirectory: path.resolve(__dirname, 'geo-cache')
    }, (error) => {
      if (error) { initialization = undefined; reject(error); return; }
      initialized = true;
      resolve();
    });
  });
  return initialization;
}

function getResult(results) {
  return (Array.isArray(results) ? results[0] : results) || {};
}

function lookupLocationText(lat, lon) {
  if (!initialized) return Promise.reject(new Error('Geocoder has not been initialized'));

  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return Promise.reject(new TypeError('Latitude or longitude is out of range'));
  }

  return new Promise((resolve, reject) => {
    geocoder.lookUp({ latitude, longitude }, (error, results) => {
      if (error) { reject(error); return; }

      const place = getResult(results);
      const countryCode = place.countryCode || place.country_code;
      const country = countryCode ? countries.getName(countryCode, 'en') : null;
      const locality = place.name || place.city || place.locality;
      const admin1 = place.admin1 || place.admin1Name || place.admin1_name;
      const admin2 = place.admin2 || place.admin2Name || place.admin2_name;
      const parts = [];

      for (const value of [admin2, admin1, locality, country]) {
        if (typeof value === 'string' && value.trim()) {
          const clean = value.trim();
          if (!parts.some((part) => part.toLowerCase() === clean.toLowerCase())) parts.push(clean);
        }
      }
      resolve(parts.join(', '));
    });
  });
}

module.exports = { initGeocoder, lookupLocationText };
