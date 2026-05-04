/**
 * Zones autorisées pour les fiches familles (Radès / Ben Arous, périmètre CRT).
 * Clés stables pour stockage ; libellés affichés dans l’app.
 */
const FAMILY_RADES_ZONES = [
  /** Fiche terrain sans quartier CRT précis — saisie autorisée, suivi par l’équipe. */
  { id: 'unspecified', label: 'Non classé / à préciser (terrain)' },
  { id: 'rades_medina', label: 'Radès Médina — centre / vieille ville (mrah)' },
  { id: 'rades_meliane', label: 'Radès Méliane — résidentiel, près de la gare' },
  { id: 'rades_foret', label: 'Radès Forêt' },
  { id: 'el_malleha', label: 'El Malleha' },
  { id: 'zir', label: 'Zone industrielle de Radès (ZIR / zogb)' },
  { id: 'rades_hay_chetla', label: 'Radès Hay Chetla' },
  { id: 'noubou', label: 'Noubou' },
  { id: 'cite_olympique_rades', label: 'Cité olympique de Radès — autour du stade' },
  { id: 'rades_montjil', label: 'Radès Montjil' },
  { id: 'rades_echat_plage', label: 'Radès Echat / Radès Plage (chat)' },
  { id: 'rades_oulija', label: 'Radès Oulija' },
];

const FAMILY_RADES_ZONE_IDS = FAMILY_RADES_ZONES.map((z) => z.id);

const ZONE_BY_ID = Object.fromEntries(FAMILY_RADES_ZONES.map((z) => [z.id, z]));

function getFamilyRadesZoneLabel(id) {
  if (id == null || id === '') return '';
  return ZONE_BY_ID[String(id)]?.label ?? String(id);
}

function isValidFamilyRadesZone(value) {
  return typeof value === 'string' && FAMILY_RADES_ZONE_IDS.includes(value);
}

/** Fiches terrain dans le périmètre Radès / Ben Arous : quartier CRT obligatoire (hors « non classé »). */
function isTerritoryFamilyRadesZone(value) {
  return typeof value === 'string' && value !== 'unspecified' && FAMILY_RADES_ZONE_IDS.includes(value);
}

module.exports = {
  FAMILY_RADES_ZONES,
  FAMILY_RADES_ZONE_IDS,
  getFamilyRadesZoneLabel,
  isValidFamilyRadesZone,
  isTerritoryFamilyRadesZone,
};
