import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';
import bcrypt from 'bcryptjs';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ||= 'test-secret';

const [{ default: prisma }, authService, adminService, validation] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/auth/auth.service.js'),
  import('../src/modules/admin/admin.service.js'),
  import('../src/modules/auth/auth.validation.js'),
]);

const createdUserIds = new Set();
const PASSWORD = 'first-password-1';

const makeUser = async (role = 'USER') => {
  const email = `account-${crypto.randomUUID()}@example.test`;
  const user = await prisma.user.create({
    data: { name: 'Account Test', email, role, phone: '9876543210', passwordHash: await bcrypt.hash(PASSWORD, 4), emailVerifiedAt: new Date() },
  });
  createdUserIds.add(user.id);
  return user;
};

const rejects = async (promise, status, pattern) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status, error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
};

after(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

nodeTest('profile and password validation', () => {
  const profile = validation.updateProfileSchema.safeParse({ body: { name: '  Ravi Kumar ', phone: '+91 98765-43210' } });
  assert.equal(profile.success, true);
  assert.deepEqual(profile.data.body, { name: 'Ravi Kumar', phone: '9876543210' });
  assert.equal(validation.updateProfileSchema.safeParse({ body: {} }).success, false, 'nothing to update');
  assert.equal(validation.updateProfileSchema.safeParse({ body: { email: 'x@y.z' } }).success, false, 'email is not editable');
  assert.equal(validation.updateProfileSchema.safeParse({ body: { phone: '12345' } }).success, false);
  assert.equal(validation.changePasswordSchema.safeParse({ body: { currentPassword: 'same-pass-1', newPassword: 'same-pass-1' } }).success, false);
  assert.equal(validation.changePasswordSchema.safeParse({ body: { currentPassword: 'old', newPassword: 'short' } }).success, false);
});

test('a player updates their name and phone; the profile shows when they joined', async () => {
  const user = await makeUser();
  const profile = await authService.updateProfile(user.id, { name: 'New Name', phone: '9123456780' });
  assert.equal(profile.name, 'New Name');
  assert.equal(profile.phone, '9123456780');
  assert.equal(profile.email, user.email);
  assert.ok(profile.createdAt instanceof Date);
});

test('changing the password needs the current one', async () => {
  const user = await makeUser();
  await rejects(authService.changePassword(user.id, 'wrong-password', 'second-password-2'), 400, /not correct/);
  await authService.changePassword(user.id, PASSWORD, 'second-password-2');
  await rejects(authService.login(user.email, PASSWORD), 401);
  const session = await authService.login(user.email, 'second-password-2');
  assert.equal(session.id, user.id);
});

test('a player deletes their own account with their password; it is anonymised and cannot log in', async () => {
  const user = await makeUser();
  await rejects(authService.deleteOwnAccount(user.id, 'wrong-password'), 400, /not correct/);
  await authService.deleteOwnAccount(user.id, PASSWORD);
  const after = await prisma.user.findUnique({ where: { id: user.id } });
  assert.equal(after.isActive, false);
  assert.ok(after.deletedAt);
  assert.equal(after.name, 'Deleted account');
  assert.equal(after.phone, null);
  assert.notEqual(after.email, user.email);
  await rejects(authService.login(user.email, PASSWORD), 401);
  await rejects(authService.deleteOwnAccount(user.id, PASSWORD), 400); // the old password no longer matches
});

test('owners cannot delete themselves in the app; admins still can delete them', async () => {
  const owner = await makeUser('OWNER');
  await rejects(authService.deleteOwnAccount(owner.id, PASSWORD), 400, /through support/);
  const admin = await makeUser('SUPER_ADMIN');
  const result = await adminService.deleteAccount(admin.id, owner.id);
  assert.equal(result.account.id, owner.id);
  assert.ok(result.account.deletedAt);
  await rejects(adminService.deleteAccount(admin.id, admin.id), 400, /your own account/);
});
