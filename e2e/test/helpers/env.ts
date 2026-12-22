import path from 'node:path';

// Loads e2e/.env (gitignored) if present; Node 20+ has this built in, so no extra dependency.
try {
  process.loadEnvFile(path.resolve(__dirname, '../../.env'));
} catch {
  // No .env file: defaults below apply.
}

export const e2eEnv = {
  password: process.env.E2E_PASSWORD ?? 'Secret123',
  emailDomain: process.env.E2E_EMAIL_DOMAIN ?? 'example.com',
};

/** Unique e-mail per call so repeated runs never collide with existing users. */
export const uniqueEmail = (prefix = 'qa'): string =>
  `${prefix}.${Date.now()}@${e2eEnv.emailDomain}`;
