import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';
import bcrypt from 'bcryptjs';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ||= 'test-secret';

const [{ default: prisma }, authService, validation] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/auth/auth.service.js'),
  import('../src/modules/auth/auth.validation.js'),
]);

const createdUserIds = new Set();
const usedPhones = new Set();

/** A fresh 10-digit number for each test. */
const newPhone = () => {
  const phone = `9${String(crypto.randomInt(0, 1e9)).padStart(9, '0')}`;
  usedPhones.add(phone);
  return phone;
};

const makeUser = async (phone, role = 'USER') => {
  const user = await prisma.user.create({
    data: { name: 'Phone Test', email: `phone-${crypto.randomUUID()}@example.test`, role, phone, passwordHash: await bcrypt.hash('pw-123456', 4), emailVerifiedAt: new Date() },
  });
  createdUserIds.add(user.id);
  return user;
};

/** Requests a code in development and returns it (it is printed, not texted, there). */
const requestCode = async (phone) => {
  const previous = process.env.NODE_ENV;
  const write = process.stderr.write;
  let code = '';
  process.env.NODE_ENV = 'development';
  // The server logger writes warnings to stderr.
  process.stderr.write = (line) => { const m = /code for \*+\d{4}: (\d{6})/.exec(String(line)); if (m) code = m[1]; return true; };
  try {
    await authService.requestPhoneCode(phone);
  } finally {
    process.stderr.write = write;
    process.env.NODE_ENV = previous;
  }
  assert.match(code, /^\d{6}$/);
  return code;
};

const rejects = async (promise, status, pattern) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status, error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
};

const wrongCode = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

after(async () => {
  await prisma.phoneOtp.deleteMany({ where: { phone: { in: [...usedPhones] } } });
  await prisma.user.deleteMany({ where: { OR: [{ id: { in: [...createdUserIds] } }, { phone: { in: [...usedPhones] } }] } });
  await prisma.$disconnect();
});

nodeTest('phone sign-in validation', () => {
  assert.deepEqual(validation.phoneCodeRequestSchema.safeParse({ body: { phone: '+91 98765-43210' } }).data?.body, { phone: '9876543210' });
  assert.equal(validation.phoneCodeRequestSchema.safeParse({ body: { phone: '12345' } }).success, false);
  assert.equal(validation.phoneCodeVerifySchema.safeParse({ body: { phone: '9876543210', code: '12345' } }).success, false);
  assert.equal(validation.phoneSignupSchema.safeParse({ body: { signupProof: 'x'.repeat(20), name: 'A', email: 'a@b.co' } }).success, false);
});

test('outside development, asking for a code says phone sign-in is not available', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await rejects(authService.requestPhoneCode(newPhone()), 503, /not available/);
  } finally {
    process.env.NODE_ENV = previous;
  }
});

test('a player signs in with the code; a wrong or reused code does not work', async () => {
  const phone = newPhone();
  const user = await makeUser(phone);
  const code = await requestCode(phone);
  await rejects(authService.verifyPhoneCode(phone, wrongCode(code)), 400, /wrong or has expired/);
  const { session } = await authService.verifyPhoneCode(phone, code);
  assert.equal(session.id, user.id);
  assert.ok(session.token);
  await rejects(authService.verifyPhoneCode(phone, code), 400);
});

test('five wrong codes use the code up; a new code needs a minute', async () => {
  const phone = newPhone();
  await makeUser(phone);
  const code = await requestCode(phone);
  await rejects(requestCode(phone), 429, /Wait a minute/);
  for (let i = 0; i < 5; i += 1) await rejects(authService.verifyPhoneCode(phone, wrongCode(code)), 400);
  await rejects(authService.verifyPhoneCode(phone, code), 400);
});

test('an expired code does not work', async () => {
  const phone = newPhone();
  await makeUser(phone);
  const code = await requestCode(phone);
  await prisma.phoneOtp.update({ where: { phone }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await rejects(authService.verifyPhoneCode(phone, code), 400);
});

test('a new number finishes with name and email, then signs in by phone next time', async () => {
  const phone = newPhone();
  const { signupProof, session } = await authService.verifyPhoneCode(phone, await requestCode(phone));
  assert.equal(session, undefined);
  assert.ok(signupProof);
  const email = `new-${crypto.randomUUID()}@example.test`;
  const created = await authService.completePhoneSignup({ signupProof, name: ' New Player ', email: email.toUpperCase() });
  createdUserIds.add(created.id);
  assert.equal(created.email, email);
  assert.equal(created.role, 'USER');
  const stored = await prisma.user.findUnique({ where: { id: created.id } });
  assert.equal(stored.phone, phone);
  assert.equal(stored.name, 'New Player');
  // The proof cannot create a second account.
  await rejects(authService.completePhoneSignup({ signupProof, name: 'Again', email: `x-${crypto.randomUUID()}@example.test` }), 409, /already has an account/);
  const again = await authService.verifyPhoneCode(phone, await (async () => {
    await prisma.phoneOtp.deleteMany({ where: { phone } }); // skip the resend cooldown
    return requestCode(phone);
  })());
  assert.equal(again.session.id, created.id);
});

test('signing up with an email already in use, or a forged proof, is refused', async () => {
  const phone = newPhone();
  const taken = await makeUser(newPhone());
  const { signupProof } = await authService.verifyPhoneCode(phone, await requestCode(phone));
  await rejects(authService.completePhoneSignup({ signupProof, name: 'Someone', email: taken.email }), 409, /already exists/);
  await rejects(authService.completePhoneSignup({ signupProof: 'not-a-real-proof-token', name: 'Someone', email: 'z@example.test' }), 400, /expired/);
});

test('owner numbers and numbers on two accounts use email login', async () => {
  const ownerPhone = newPhone();
  await makeUser(ownerPhone, 'OWNER');
  await rejects(authService.verifyPhoneCode(ownerPhone, await requestCode(ownerPhone)), 403, /email and password/);

  const shared = newPhone();
  await makeUser(shared);
  await makeUser(shared);
  await rejects(authService.verifyPhoneCode(shared, await requestCode(shared)), 409, /More than one account/);
});
