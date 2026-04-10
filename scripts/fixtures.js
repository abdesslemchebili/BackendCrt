/**
 * Seed fixtures aligned with crtRades/src/services/mockData.js (IDs remapped at seed time).
 */
const { ROLES } = require('../src/constants/roles');

const users = [
  {
    key: 'u-pres',
    fullName: 'Mehdi Ben Ammar',
    email: 'president@crt.tn',
    role: ROLES.PRESIDENT,
    phone: '+216 70 100 200',
    formations: [],
  },
  {
    key: 'u-jeun',
    fullName: 'Inès Bouazizi',
    email: 'jeunesse@crt.tn',
    role: ROLES.RESPONSABLE_JEUNESSE,
    phone: '+216 98 200 300',
    formations: [
      {
        id: 'fm-jeun-1',
        title: 'Animation jeunesse & encadrement',
        date: '2025-04-10',
        organisme: 'CRT',
      },
    ],
  },
  {
    key: 'u1',
    fullName: 'Amira Ben Salah',
    email: 'amira@crt.tn',
    role: ROLES.RESPONSABLE_SOCIALE,
    phone: '+216 74 000 001',
    formations: [
      {
        id: 'fm-u1-1',
        title: 'Coordination de projet social — module avancé',
        date: '2024-09-15',
        organisme: 'CRT / FICR',
      },
    ],
  },
  {
    key: 'u2',
    fullName: 'Youssef Trabelsi',
    email: 'youssef@crt.tn',
    role: ROLES.VOLONTAIRE_ACTIF,
    phone: '+216 98 112 233',
    formations: [
      {
        id: 'fm-u2-1',
        title: 'PSC1 — premiers secours civiques',
        date: '2025-05-12',
        organisme: 'CRT / Croissant-Rouge',
      },
    ],
  },
  {
    key: 'u3',
    fullName: 'Sami Khelifi',
    email: 'sami@crt.tn',
    role: ROLES.VICE_PRESIDENT,
    phone: '+216 71 445 667',
    isAdmin: true,
    formations: [],
  },
  {
    key: 'u4',
    fullName: 'Leïla Mansour',
    email: 'leila@crt.tn',
    role: ROLES.VOLONTAIRE_ACTIF,
    phone: '+216 92 554 001',
    formations: [
      {
        id: 'fm-u4-1',
        title: 'Sensibilisation en milieu scolaire',
        date: '2025-11-05',
        organisme: 'CRT Jeunesse',
      },
    ],
  },
];

module.exports = { users };
