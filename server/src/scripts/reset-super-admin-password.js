import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import prisma from '../core/config/db.js';

dotenv.config();

// Production keeps a strong minimum; local development allows short passwords.
const MIN_PASSWORD_LENGTH = process.env.NODE_ENV === 'production' ? 8 : 6;

const configuredEmail = (process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const newPassword = process.env.SUPER_ADMIN_RECOVERY_PASSWORD || '';
const passwordConfirmation = process.env.SUPER_ADMIN_RECOVERY_PASSWORD_CONFIRM || '';

try {
  if (!/^\S+@\S+\.\S+$/.test(configuredEmail)) {
    throw new Error('Set BOOTSTRAP_SUPER_ADMIN_EMAIL to the super-admin email first.');
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 64 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    throw new Error(`SUPER_ADMIN_RECOVERY_PASSWORD must contain ${MIN_PASSWORD_LENGTH} to 64 characters.`);
  }
  if (newPassword !== passwordConfirmation) {
    throw new Error('The recovery password entries do not match.');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(684219073) IS NULL AS "lockAcquired"`;
    const accounts = await tx.user.findMany({
      where: { role: 'SUPER_ADMIN' },
      select: { id: true, email: true, isActive: true, deletedAt: true },
    });
    if (accounts.length !== 1) {
      throw new Error(`Expected exactly one SUPER_ADMIN account; found ${accounts.length}.`);
    }

    const account = accounts[0];
    if (account.email.toLowerCase() !== configuredEmail) {
      throw new Error('The configured bootstrap email does not match the existing SUPER_ADMIN account.');
    }
    if (!account.isActive || account.deletedAt) {
      throw new Error('The SUPER_ADMIN account is inactive or deleted; refusing to reset its password.');
    }

    return tx.user.update({ where: { id: account.id }, data: { passwordHash }, select: { id: true } });
  });

  console.log(`Password reset successfully for the configured SUPER_ADMIN account (${result.id}).`);
} catch (error) {
  console.error(error.message || 'Could not reset the super-admin password.');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
