const { z } = require('zod');

const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.'),
  password: z.string().min(1, 'Mot de passe requis.'),
});

const refreshBodySchema = z.object({
  refreshToken: z.string().trim().min(10, 'Jeton de rafraîchissement requis.'),
});

const resetPasswordBodySchema = z.object({
  email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.'),
  token: z.string().trim().min(1, 'Code de réinitialisation requis.'),
  newPassword: z.string().min(8, 'Le nouveau mot de passe doit contenir au moins 8 caractères.'),
});

const firstLoginPasswordBodySchema = z.object({
  newPassword: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères.'),
});

module.exports = {
  loginBodySchema,
  refreshBodySchema,
  resetPasswordBodySchema,
  firstLoginPasswordBodySchema,
};
