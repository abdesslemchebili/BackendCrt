const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  loginBodySchema,
  refreshBodySchema,
  resetPasswordBodySchema,
} = require('../src/validation/authSchemas');

describe('authSchemas', () => {
  it('loginBodySchema accepts valid credentials', () => {
    const r = loginBodySchema.safeParse({ email: 'a@b.co', password: 'secret' });
    assert.equal(r.success, true);
    assert.equal(r.data.email, 'a@b.co');
  });

  it('loginBodySchema rejects invalid email', () => {
    const r = loginBodySchema.safeParse({ email: 'not-an-email', password: 'x' });
    assert.equal(r.success, false);
  });

  it('refreshBodySchema requires refreshToken', () => {
    const r = refreshBodySchema.safeParse({});
    assert.equal(r.success, false);
  });

  it('resetPasswordBodySchema validates password length', () => {
    const r = resetPasswordBodySchema.safeParse({
      email: 'a@b.co',
      token: 'abc',
      newPassword: 'short',
    });
    assert.equal(r.success, false);
  });
});
