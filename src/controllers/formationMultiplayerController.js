const { HttpError } = require('../utils/httpError');
const { asyncHandler } = require('../utils/asyncHandler');
const { QUIZ_CORRECT_INDICES_BY_CATEGORY } = require('../data/formationQuizCorrectIndices');
const { displayChoiceToOriginalIndex } = require('../utils/quizChoiceShuffle');
const { pickSessionQuestionIndices } = require('../utils/quizSessionPick');

const CHOICES_PER_QUESTION = 4;
const EXPECTED_POOL = 50;
const SESSION_ROUNDS = 10;

/** @type {Map<string, object>} */
const rooms = new Map();

const MAX_PLAYERS_GROUP = 12;
const MAX_PLAYERS_DUEL = 2;
const MIN_PLAYERS_TO_START = 2;
const DEFAULT_QUESTION_MS = 12_000;
const REVEAL_MS = 8_000;

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i += 1) {
    s += chars[Math.floor(Math.random() * chars.length)];
  }
  if (rooms.has(s)) return generateCode();
  return s;
}

function getDisplayName(user) {
  return (user?.fullName && String(user.fullName).trim()) || 'Bénévole';
}

/** Champs optionnels pour afficher la photo dans l’app (GET /users/:id/avatar). */
function avatarPayloadFromUser(user) {
  if (!user) return { avatarUrl: null, avatarStoredName: null };
  const id = user._id?.toString?.() ?? user.id ?? null;
  const stored = user.avatarStoredName ?? null;
  const avatarUrl = stored && id ? `/users/${id}/avatar` : null;
  return { avatarUrl, avatarStoredName: stored };
}

function roomToClient(room, { userId, now }) {
  const players = room.players.map((p) => ({
    userId: p.userId,
    displayName: p.displayName,
    ready: !!p.ready,
    score: p.score,
    avatarUrl: p.avatarUrl ?? null,
    avatarStoredName: p.avatarStoredName ?? null,
  }));
  const payload = {
    code: room.code,
    mode: room.mode ?? 'group',
    maxPlayers: room.maxPlayers ?? MAX_PLAYERS_GROUP,
    categoryId: room.categoryId,
    hostUserId: room.hostUserId,
    status: room.status,
    questionIndex: room.questionIndex,
    questionCount: room.correctIndices?.length ?? 0,
    playQuestionIndices: room.playQuestionIndices ?? null,
    questionStartedAt: room.questionStartedAt,
    perQuestionMs: room.perQuestionMs,
    revealEndsAt: room.revealEndsAt,
    players,
    serverNow: now,
    lastReveal: room.lastReveal,
    finalLeaderboard: room.finalLeaderboard,
    youAreHost: userId === room.hostUserId,
  };
  return payload;
}

function finalizeQuestion(room, now) {
  const idx = room.questionIndex;
  const correct = room.correctIndices[idx];
  const n = room.choiceCount || CHOICES_PER_QUESTION;
  const leaderboard = [];
  for (const p of room.players) {
    const r = room.currentAnswers[p.userId];
    let choiceDisplay = r != null ? r.choiceIndex : null;
    let elapsedMs = r != null ? r.elapsedMs : room.perQuestionMs;
    if (choiceDisplay == null) {
      elapsedMs = room.perQuestionMs;
    }
    const pickedOriginal =
      choiceDisplay == null ? null : displayChoiceToOriginalIndex(room, idx, choiceDisplay, n);
    const isCorrect = pickedOriginal === correct;
    const base = isCorrect ? 100 : 0;
    const maxBonus = 50;
    const timeLeft = Math.max(0, room.perQuestionMs - Math.min(elapsedMs, room.perQuestionMs));
    const bonus = isCorrect ? Math.round((timeLeft / room.perQuestionMs) * maxBonus) : 0;
    const pts = base + bonus;
    p.score += pts;
    leaderboard.push({
      userId: p.userId,
      displayName: p.displayName,
      choiceIndex: choiceDisplay,
      isCorrect,
      pointsThisRound: pts,
      score: p.score,
      avatarUrl: p.avatarUrl ?? null,
      avatarStoredName: p.avatarStoredName ?? null,
    });
  }
  leaderboard.sort((a, b) => b.score - a.score);
  room.lastReveal = {
    questionIndex: idx,
    correctIndex: correct,
    leaderboard: leaderboard.map((row, i) => ({ ...row, rank: i + 1 })),
  };
  room.status = 'reveal';
  room.revealEndsAt = now + room.revealDurationMs;
  room.currentAnswers = {};
}

function nextQuestionOrFinish(room, now) {
  const next = room.questionIndex + 1;
  if (next >= room.correctIndices.length) {
    room.status = 'finished';
    room.revealEndsAt = null;
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    room.finalLeaderboard = sorted.map((p, i) => ({
      rank: i + 1,
      userId: p.userId,
      displayName: p.displayName,
      score: p.score,
      avatarUrl: p.avatarUrl ?? null,
      avatarStoredName: p.avatarStoredName ?? null,
    }));
    return;
  }
  room.questionIndex = next;
  room.questionStartedAt = now;
  room.status = 'playing';
  room.revealEndsAt = null;
  room.lastReveal = null;
  room.currentAnswers = {};
}

function advanceRoomIfNeeded(room, now) {
  if (room.status === 'playing') {
    const end = room.questionStartedAt + room.perQuestionMs;
    if (now >= end) {
      finalizeQuestion(room, now);
    }
  } else if (room.status === 'reveal' && room.revealEndsAt != null && now >= room.revealEndsAt) {
    nextQuestionOrFinish(room, now);
  }
}

const createRoom = asyncHandler(async (req, res) => {
  const categoryId = String(req.body?.categoryId ?? '').trim();
  const indices = QUIZ_CORRECT_INDICES_BY_CATEGORY[categoryId];
  if (!indices || indices.length !== EXPECTED_POOL) {
    throw new HttpError(400, 'Catégorie de quiz invalide.');
  }
  const rawMode = String(req.body?.mode ?? 'group').toLowerCase();
  const mode = rawMode === 'duel' ? 'duel' : 'group';
  const maxPlayers = mode === 'duel' ? MAX_PLAYERS_DUEL : MAX_PLAYERS_GROUP;
  const code = generateCode();
  const hostUserId = req.userId;
  const room = {
    code,
    mode,
    maxPlayers,
    categoryId,
    hostUserId,
    players: [
      {
        userId: hostUserId,
        displayName: getDisplayName(req.user),
        ready: false,
        score: 0,
        ...avatarPayloadFromUser(req.user),
      },
    ],
    status: 'lobby',
    questionIndex: 0,
    questionStartedAt: null,
    perQuestionMs: DEFAULT_QUESTION_MS,
    revealDurationMs: REVEAL_MS,
    playQuestionIndices: null,
    correctIndices: null,
    choiceCount: CHOICES_PER_QUESTION,
    currentAnswers: {},
    lastReveal: null,
    finalLeaderboard: null,
    revealEndsAt: null,
  };
  rooms.set(code, room);
  res.status(201).json(roomToClient(room, { userId: hostUserId, now: Date.now() }));
});

const joinRoom = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? '')
    .trim()
    .toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    throw new HttpError(404, 'Salle introuvable ou code expiré.');
  }
  if (room.status !== 'lobby') {
    throw new HttpError(400, 'La partie a déjà commencé.');
  }
  if (room.players.some((p) => p.userId === req.userId)) {
    return res.json(roomToClient(room, { userId: req.userId, now: Date.now() }));
  }
  const cap = room.maxPlayers ?? MAX_PLAYERS_GROUP;
  if (room.players.length >= cap) {
    const msg =
      (room.mode ?? 'group') === 'duel'
        ? 'Ce duel est complet (2 joueurs maximum).'
        : 'Salle complète.';
    throw new HttpError(400, msg);
  }
  room.players.push({
    userId: req.userId,
    displayName: getDisplayName(req.user),
    ready: false,
    score: 0,
    ...avatarPayloadFromUser(req.user),
  });
  res.json(roomToClient(room, { userId: req.userId, now: Date.now() }));
});

const setReady = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? '')
    .trim()
    .toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new HttpError(404, 'Salle introuvable.');
  const ready = !!req.body?.ready;
  const p = room.players.find((x) => x.userId === req.userId);
  if (!p) throw new HttpError(403, 'Vous n’êtes pas dans cette salle.');
  p.ready = ready;
  const now = Date.now();
  advanceRoomIfNeeded(room, now);
  res.json(roomToClient(room, { userId: req.userId, now }));
});

const startGame = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? '')
    .trim()
    .toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new HttpError(404, 'Salle introuvable.');
  if (room.hostUserId !== req.userId) {
    throw new HttpError(403, 'Seul l’hôte peut lancer la partie.');
  }
  if (room.status !== 'lobby') {
    throw new HttpError(400, 'La partie est déjà lancée.');
  }
  if (room.players.length < MIN_PLAYERS_TO_START) {
    throw new HttpError(400, `Au moins ${MIN_PLAYERS_TO_START} joueurs sont nécessaires.`);
  }
  const full = QUIZ_CORRECT_INDICES_BY_CATEGORY[room.categoryId];
  if (!full || full.length !== EXPECTED_POOL) {
    throw new HttpError(500, 'Configuration de quiz incomplète.');
  }
  const now = Date.now();
  room.playQuestionIndices = pickSessionQuestionIndices(`${room.code}|${room.categoryId}`, EXPECTED_POOL, SESSION_ROUNDS);
  room.correctIndices = room.playQuestionIndices.map((catalogIdx) => full[catalogIdx]);
  room.status = 'playing';
  room.questionIndex = 0;
  room.questionStartedAt = now;
  room.currentAnswers = {};
  room.lastReveal = null;
  res.json(roomToClient(room, { userId: req.userId, now }));
});

const getRoom = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? '')
    .trim()
    .toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new HttpError(404, 'Salle introuvable.');
  if (!room.players.some((p) => p.userId === req.userId)) {
    throw new HttpError(403, 'Accès à la salle refusé.');
  }
  const now = Date.now();
  advanceRoomIfNeeded(room, now);
  res.json(roomToClient(room, { userId: req.userId, now }));
});

const submitAnswer = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? '')
    .trim()
    .toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new HttpError(404, 'Salle introuvable.');
  const choiceIndex = Number(req.body?.choiceIndex);
  const clientElapsedMs = Number(req.body?.clientElapsedMs ?? 0);
  if (!Number.isFinite(choiceIndex) || choiceIndex < 0 || choiceIndex >= CHOICES_PER_QUESTION) {
    throw new HttpError(400, 'Réponse invalide.');
  }
  if (room.status !== 'playing') {
    throw new HttpError(400, 'Pas de question en cours.');
  }
  const now = Date.now();
  advanceRoomIfNeeded(room, now);
  if (room.status !== 'playing') {
    return res.json(roomToClient(room, { userId: req.userId, now }));
  }
  const deadline = room.questionStartedAt + room.perQuestionMs;
  if (now > deadline) {
    return res.json(roomToClient(room, { userId: req.userId, now }));
  }
  if (room.currentAnswers[req.userId]) {
    return res.json(roomToClient(room, { userId: req.userId, now }));
  }
  const elapsed = Math.min(
    Math.max(0, Number.isFinite(clientElapsedMs) ? clientElapsedMs : now - room.questionStartedAt),
    room.perQuestionMs,
  );
  room.currentAnswers[req.userId] = { choiceIndex, elapsedMs: elapsed };

  const allAnswered = room.players.every((p) => room.currentAnswers[p.userId]);
  if (allAnswered) {
    finalizeQuestion(room, now);
  }

  res.json(roomToClient(room, { userId: req.userId, now: Date.now() }));
});

/** Avance manuelle depuis l’écran « révélation » (hôte uniquement). */
const advanceReveal = asyncHandler(async (req, res) => {
  const code = String(req.params.code ?? '')
    .trim()
    .toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new HttpError(404, 'Salle introuvable.');
  if (room.hostUserId !== req.userId) {
    throw new HttpError(403, 'Réservé à l’hôte.');
  }
  if (room.status !== 'reveal') {
    throw new HttpError(400, 'Pas en phase de résultats.');
  }
  const now = Date.now();
  nextQuestionOrFinish(room, now);
  res.json(roomToClient(room, { userId: req.userId, now }));
});

module.exports = {
  createRoom,
  joinRoom,
  setReady,
  startGame,
  getRoom,
  submitAnswer,
  advanceReveal,
};
