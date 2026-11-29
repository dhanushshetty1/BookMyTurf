import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import prisma from '../core/config/db.js';

dotenv.config();
// Production keeps a strong minimum; local development allows short passwords.
const MIN_PASSWORD_LENGTH = process.env.NODE_ENV === 'production' ? 8 : 6;
const rl = readline.createInterface({ input, output });
try {
  const email = (process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL || (await rl.question('Super admin email: '))).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('A valid account email is required.');
  const password = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD;
  if (password && (password.length < MIN_PASSWORD_LENGTH || password.length > 64 || Buffer.byteLength(password, 'utf8') > 72)) {
    throw new Error(`BOOTSTRAP_SUPER_ADMIN_PASSWORD must contain ${MIN_PASSWORD_LENGTH} to 64 characters.`);
  }
  const adminName = process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim() || 'Platform Administrator';
  if (adminName.length < 2) throw new Error('BOOTSTRAP_SUPER_ADMIN_NAME must contain at least 2 characters.');
  const user = await prisma.$transaction(async (tx) => {
    // The advisory lock returns void; wrap it in a boolean expression so Prisma can decode it.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(684219073) IS NULL AS "lockAcquired"`;
    const current = await tx.user.count({ where: { role: 'SUPER_ADMIN' } });
    if (current) throw new Error('A SUPER_ADMIN already exists; bootstrap is only allowed once.');
    const account = await tx.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, role: true } });
    if (!account && !password) throw new Error('No account exists for that email. Set BOOTSTRAP_SUPER_ADMIN_PASSWORD to create one, or register first.');
    const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
    if (!account) {
      return tx.user.create({ data: {
        name: adminName,
        email,
        passwordHash,
        role: 'SUPER_ADMIN',
        emailVerifiedAt: new Date(),
        isActive: true,
      }, select: { id: true, name: true, email: true, role: true } });
    }
    return tx.user.update({ where: { id: account.id }, data: { role: 'SUPER_ADMIN', isActive: true, emailVerifiedAt: account.emailVerifiedAt || new Date(), ...(passwordHash ? { passwordHash } : {}) }, select: { id: true, name: true, email: true, role: true } });
  });
  console.log(`Provisioned ${user.email} as SUPER_ADMIN. Sign in again to start a session with the new role.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rl.close();
  await prisma.$disconnect();
}
