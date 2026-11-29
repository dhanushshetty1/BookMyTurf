import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { after, beforeEach, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ||= 'test-secret';
process.env.NODE_ENV = 'test';
process.env.RESEND_API_KEY = 'test-key';
process.env.RESEND_FROM_EMAIL = 'TurfArena <no-reply@example.test>';

// Emails are captured here instead of reaching Resend.
const sent = [];
globalThis.fetch = async (_url, options) => {
  sent.push(JSON.parse(options.body));
  return { ok: true, status: 200, json: async () => ({ id: crypto.randomUUID() }) };
};
const codeSentTo = (email) => {
  const mail = sent.filter((m) => m.to[0] === email).at(-1);
  return mail?.text.match(/Your code is (\d{6})/)?.[1];
};

const [{ default: prisma }, auth, admin, { protect }] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/auth/auth.service.js'),
  import('../src/modules/admin/admin.service.js'),
  import('../src/core/middlewares/auth.middleware.js'),
]);

const createdUserIds = new Set();
after(async () => {
  await prisma.adminAction.deleteMany({ where: { actorId: { in: [...createdUserIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});
beforeEach(() => { sent.length = 0; });

const person = async (role = 'USER', { password = 'OldPassword1', ...extra } = {}) => {
  const user = await prisma.user.create({
    data: { name: `Reset test ${role}`, email: `reset-${crypto.randomUUID()}@example.test`, passwordHash: await bcrypt.hash(password, 4), role, emailVerifiedAt: new Date(), ...extra },
  });
  createdUserIds.add(user.id);
  return user;
};

/** Runs the real `protect` middleware with a token; returns the HTTP status it answers with (200 = let through). */
const statusFor = async (token) => {
  let status = 200;
  let body;
  const res = { status(code) { status = code; return this; }, json(payload) { body = payload; return this; } };
  await protect({ headers: { authorization: `Bearer ${token}` } }, res, () => {});
  return { status, body };
};

test('forgot password: same answer for unknown emails, code by email, new password signs in and ends old sessions', async () => {
  const unknown = await auth.requestPasswordReset('nobody-here@example.test');
  const player = await person();
  const known = await auth.requestPasswordReset(`  ${player.email.toUpperCase()} `);
  assert.deepEqual(unknown, known, 'nobody can tell which emails have accounts');
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Someone asked to reset the password/);

  const oldToken = auth.generateToken(player.id, player.role, player.sessionVersion);
  assert.equal((await statusFor(oldToken)).status, 200);

  const code = codeSentTo(player.email);
  const wrong = code === '000000' ? '111111' : '000000';
  await assert.rejects(auth.resetPassword({ email: player.email, code: wrong, newPassword: 'NewPassword1' }), /wrong or has expired/);

  const session = await auth.resetPassword({ email: player.email, code, newPassword: 'NewPassword1' });
  assert.equal(session.id, player.id);
  assert.equal((await statusFor(session.token)).status, 200, 'this device is signed in');
  const ended = await statusFor(oldToken);
  assert.equal(ended.status, 401, 'other devices are signed out');
  assert.equal(ended.body.code, 'SESSION_ENDED');

  await assert.rejects(auth.login(player.email, 'OldPassword1'), /Invalid email or password/);
  assert.equal((await auth.login(player.email, 'NewPassword1')).id, player.id);
  await assert.rejects(auth.resetPassword({ email: player.email, code, newPassword: 'Another1234' }), /wrong or has expired/, 'a code works once');
});

test('forgot password: one code a minute, five wrong tries use the code up, suspended accounts get nothing', async () => {
  const player = await person();
  await auth.requestPasswordReset(player.email);
  await auth.requestPasswordReset(player.email);
  assert.equal(sent.length, 1, 'a second request inside a minute sends nothing');

  const code = codeSentTo(player.email);
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(auth.resetPassword({ email: player.email, code: wrong, newPassword: 'NewPassword1' }));
  }
  await assert.rejects(auth.resetPassword({ email: player.email, code, newPassword: 'NewPassword1' }), /wrong or has expired/, 'the right code no longer works');

  const suspended = await person('USER', { isActive: false });
  await auth.requestPasswordReset(suspended.email);
  assert.equal(codeSentTo(suspended.email), undefined);
});

test('an unverified account that resets its password is verified by the emailed code', async () => {
  const player = await person('USER', { emailVerifiedAt: null });
  await auth.requestPasswordReset(player.email);
  await auth.resetPassword({ email: player.email, code: codeSentTo(player.email), newPassword: 'NewPassword1' });
  const after = await prisma.user.findUnique({ where: { id: player.id }, select: { emailVerifiedAt: true } });
  assert.ok(after.emailVerifiedAt);
});

test('sessions: tokens from before versions still work; changing the password keeps this device and ends the rest', async () => {
  const player = await person();
  const legacyToken = jwt.sign({ id: player.id, role: player.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
  assert.equal((await statusFor(legacyToken)).status, 200, 'existing logins survive the upgrade');

  const result = await auth.changePassword(player.id, 'OldPassword1', 'NewPassword1');
  assert.ok(result.token);
  assert.equal((await statusFor(result.token)).status, 200);
  assert.equal((await statusFor(legacyToken)).status, 401);
});

test('admin: email a reset code, sign out everywhere, temporary password ends sessions; all logged, never on yourself or a super admin', async () => {
  const boss = await person('SUPER_ADMIN');
  const otherBoss = await person('SUPER_ADMIN');
  const owner = await person('OWNER');
  const token = () => prisma.user.findUnique({ where: { id: owner.id } }).then((u) => auth.generateToken(u.id, u.role, u.sessionVersion));
  const lastLog = () => prisma.adminAction.findFirst({ where: { actorId: boss.id }, orderBy: { createdAt: 'desc' } });

  await admin.sendResetCode(boss.id, owner.id);
  assert.match(sent.at(-1).text, /The TurfArena team sent you this code/);
  assert.equal((await lastLog()).action, 'RESET_CODE_SENT');
  assert.doesNotMatch(JSON.stringify(await lastLog()), new RegExp(codeSentTo(owner.email)), 'the code is never logged');
  await assert.rejects(admin.sendResetCode(boss.id, owner.id), /less than a minute ago/);

  let before = await token();
  await admin.signOutEverywhere(boss.id, owner.id);
  assert.equal((await statusFor(before)).status, 401);
  assert.equal((await lastLog()).action, 'SIGNED_OUT_EVERYWHERE');

  before = await token();
  await admin.resetPassword(boss.id, owner.id);
  assert.equal((await statusFor(before)).status, 401, 'a temporary password signs them out too');

  await assert.rejects(admin.signOutEverywhere(boss.id, boss.id), /your own account/);
  await assert.rejects(admin.sendResetCode(boss.id, otherBoss.id), /Super admin accounts/);
});
