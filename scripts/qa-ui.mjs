#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const BACKEND_PORT = 5001;
const FRONTEND_PORT = 5173;
const BASE_URL = `http://127.0.0.1:${FRONTEND_PORT}`;
const QA_USER = 'qa.audit';
const QA_EMAIL = 'qa.audit@empresa.com';
const QA_PASS = '@QaAudit2026!';

function spawnBg(cmd, args, env = {}) {
  return spawn(cmd, args, {
    stdio: 'pipe',
    env: { ...process.env, ...env },
  });
}

function runForeground(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit' });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else
        reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function waitForHttp(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {
      // retry
    }
    await delay(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const backend = spawnBg(
    'pnpm',
    ['--dir', 'backend', 'exec', 'tsx', 'src/main.ts'],
    {
      DATABASE_URL: '',
      REDIS_URL: '',
      ADMIN_EMAILS: QA_EMAIL,
      SESSION_SECRET: 'dev-segredo-local-com-mais-de-32-caracteres',
      PORT: String(BACKEND_PORT),
    },
  );
  const frontend = spawnBg('pnpm', [
    '--dir',
    'frontend',
    'exec',
    'vite',
    '--port',
    String(FRONTEND_PORT),
    '--host',
    '127.0.0.1',
  ]);

  try {
    await Promise.all([
      waitForHttp(`http://127.0.0.1:${BACKEND_PORT}/api/server`),
      waitForHttp(BASE_URL),
    ]);

    await fetch(`http://127.0.0.1:${BACKEND_PORT}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: QA_EMAIL,
        nickname: QA_USER,
        fullName: 'QA Audit',
        role: 'Master',
        password: QA_PASS,
        acceptedTerms: true,
        emailMarketingOptIn: false,
      }),
    });

    await runForeground('node', [
      '.agents/skills/pwa-mobile-qa/scripts/mobile-audit.mjs',
      BASE_URL,
      '/',
      '--login-user',
      QA_USER,
      '--login-pass',
      QA_PASS,
      '--assert',
    ]);

    await runForeground('node', [
      '.agents/skills/responsive-web-qa/scripts/desktop-audit.mjs',
      BASE_URL,
      '/',
      '--login-user',
      QA_USER,
      '--login-pass',
      QA_PASS,
      '--assert',
    ]);
  } finally {
    backend.kill('SIGTERM');
    frontend.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
