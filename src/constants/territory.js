/**
 * Zone d’intervention principale : Radès & gouvernorat de Ben Arous (Tunisie).
 * Boîte englobante approximative (WGS84) — à affiner avec un polygone officiel si besoin.
 */
const CRT_ZONE = {
  label: 'Radès — Ben Arous',
  minLat: 36.52,
  maxLat: 36.92,
  minLng: 10.02,
  maxLng: 10.48,
};

/** Registre familles CRT : valeurs imposées (alignées sur l’app mobile). */
const CRT_FAMILY_DIRECTORY_GOVERNORATE = 'ben_arous';
const CRT_FAMILY_DIRECTORY_DELEGATION = 'rades';

module.exports = {
  CRT_ZONE,
  CRT_FAMILY_DIRECTORY_GOVERNORATE,
  CRT_FAMILY_DIRECTORY_DELEGATION,
};
