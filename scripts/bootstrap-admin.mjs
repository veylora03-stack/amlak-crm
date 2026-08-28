// ── Bootstrap the first ADMIN account from environment variables ──
// BUG-003: a fresh production deploy (docker-compose) runs only `prisma migrate
// deploy`, leaving ZERO users — so nobody can log in. And the only seed uses
// hardcoded dev passwords (`admin123`) committed to the repo.
//
// This script creates the initial ADMIN only when there are no users yet, using
// strong password requirements sourced from the environment, and forces a
// password change on first logon (mustChangePassword=true).
//
// Plain ESM so it runs under `node` in the Docker runner (no bun/tsx required).
//
// Usage:
//   INITIAL_ADMIN_EMAIL="admin@example.com" \
//   INITIAL_ADMIN_PASSWORD="A-very-Str0ng.9X!admin" \
//   node scripts/bootstrap-admin.mjs

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function fail(msg) {
  console.error(`❌ [bootstrap-admin] ${msg}`);
  process.exit(1);
}

function validatePassword(password) {
  if (password.length < 12) fail('INITIAL_ADMIN_PASSWORD must be at least 12 characters.');
  if (!/[A-Z]/.test(password)) fail('INITIAL_ADMIN_PASSWORD must include an uppercase letter.');
  if (!/[a-z]/.test(password)) fail('INITIAL_ADMIN_PASSWORD must include a lowercase letter.');
  if (!/[0-9]/.test(password)) fail('INITIAL_ADMIN_PASSWORD must include a digit.');
  if (!/[^A-Za-z0-9]/.test(password)) fail('INITIAL_ADMIN_PASSWORD must include a symbol.');
}

async function main() {
  const email = (process.env.INITIAL_ADMIN_EMAIL || '').trim();
  const password = process.env.INITIAL_ADMIN_PASSWORD || '';
  const name = (process.env.INITIAL_ADMIN_NAME || 'مدیر سیستم').trim();

  if (!email) fail('INITIAL_ADMIN_EMAIL is required (e.g. admin@example.com).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(`INITIAL_ADMIN_EMAIL is not a valid email: "${email}"`);
  if (!password) fail('INITIAL_ADMIN_PASSWORD is required.');
  validatePassword(password);

  const userCount = await prisma.user.count();
  if (userCount > 0) {
    console.log(`ℹ️  [bootstrap-admin] DB already has ${userCount} user(s). Skipping (no duplicate admin created).`);
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`ℹ️  [bootstrap-admin] A user with email ${email} already exists. Skipping.`);
    return;
  }

  const hashed = await bcrypt.hash(password, 12);
  const admin = await prisma.user.create({
    data: {
      email,
      password: hashed,
      name,
      role: 'ADMIN',
      isActive: true,
      mustChangePassword: true,
    },
    select: { id: true, email: true, name: true, role: true, mustChangePassword: true },
  });

  console.log(`✅ [bootstrap-admin] Created initial ADMIN: ${admin.email} (id=${admin.id})`);
  console.log('   The user will be forced to change this password on first logon.');
}

main()
  .catch(err => {
    console.error('❌ [bootstrap-admin] Failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
