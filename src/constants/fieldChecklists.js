/** Modèles de check-lists terrain par type de campagne (modifiables sur la campagne). */
const DEFAULT_BY_TYPE = {
  aid_campaign: [
    { id: 'm1', label: 'Matériel secours / colis chargé', category: 'material', done: false, note: '' },
    { id: 'm2', label: 'Liste de présence papier / tablette', category: 'material', done: false, note: '' },
    { id: 'v1', label: 'Véhicule(s) validé(s) et assuré(s)', category: 'vehicle', done: false, note: '' },
    { id: 'c1', label: 'Contact local / point de distribution confirmé', category: 'contact', done: false, note: '' },
    { id: 'c2', label: 'Coordination téléphonique testée', category: 'contact', done: false, note: '' },
  ],
  volunteer_trip: [
    { id: 'm1', label: 'Trousse premiers secours', category: 'material', done: false, note: '' },
    { id: 'v1', label: 'Transport et horaires validés', category: 'vehicle', done: false, note: '' },
    { id: 'c1', label: 'Liste participants finale', category: 'contact', done: false, note: '' },
  ],
  awareness_event: [
    { id: 'm1', label: 'Supports de sensibilisation', category: 'material', done: false, note: '' },
    { id: 'c1', label: 'Contacts médias / autorités locales', category: 'contact', done: false, note: '' },
  ],
  emergency_response: [
    { id: 'm1', label: 'Kit d’urgence et stocks', category: 'material', done: false, note: '' },
    { id: 'v1', label: 'Véhicules et accès terrain', category: 'vehicle', done: false, note: '' },
    { id: 'c1', label: 'Point focal opérationnel', category: 'contact', done: false, note: '' },
  ],
  other: [
    { id: 'm1', label: 'Matériel vérifié', category: 'material', done: false, note: '' },
    { id: 'c1', label: 'Contacts utiles', category: 'contact', done: false, note: '' },
  ],
};

function checklistForCampaignType(type) {
  const list = DEFAULT_BY_TYPE[type] ?? DEFAULT_BY_TYPE.other;
  return list.map((row, i) => ({ ...row, id: `${type || 'camp'}-${row.id || i}` }));
}

module.exports = { DEFAULT_BY_TYPE, checklistForCampaignType };
