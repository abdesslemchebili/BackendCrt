const { CRT_ZONE } = require('../constants/territory');

function isPointInCrtZone(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= CRT_ZONE.minLat &&
    lat <= CRT_ZONE.maxLat &&
    lng >= CRT_ZONE.minLng &&
    lng <= CRT_ZONE.maxLng
  );
}

module.exports = { isPointInCrtZone, CRT_ZONE };
