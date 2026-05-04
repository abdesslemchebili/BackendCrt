const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

describe('JWT helpers', () => {
  before(() => {
    process.env.JWT_SECRET = 'test-secret-at-least-32-characters-long!!';
    delete require.cache[require.resolve('../src/middleware/auth')];
  });

  it('signAccessToken embeds typ access', () => {
    const { signAccessToken } = require('../src/middleware/auth');
    const t = signAccessToken('507f1f77bcf86cd799439011');
    const p = jwt.decode(t);
    assert.equal(p.typ, 'access');
    assert.equal(p.sub, '507f1f77bcf86cd799439011');
  });

  it('signRefreshToken embeds typ refresh', () => {
    const { signRefreshToken } = require('../src/middleware/auth');
    const t = signRefreshToken('507f1f77bcf86cd799439011');
    const p = jwt.decode(t);
    assert.equal(p.typ, 'refresh');
  });
});
