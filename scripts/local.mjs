// Windows launcher for the isolated database prepared on this workstation.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(import.meta.dirname, '..');
const dir = join(process.env.LOCALAPPDATA, 'cnweb', 'dev');
const marker = join(dir, 'running.pid');
const docker = (...args) => execFileSync('docker.exe', args, { windowsHide: true, encoding: 'utf8' });
const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && child.pid) {
      // The Next dev CLI also owns a separate compiler/server process.
      try { execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }); }
      catch { child.kill(); }
    }
  }
}

function launch(app, args, env) {
  const child = spawn(process.execPath, args, {
    cwd: join(root, 'apps', app), env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true,
  });
  children.push(child);
  child.on('error', () => stop(1));
  child.on('exit', code => {
    if (!stopping) {
      console.error(app, args[0], 'exited', code);
      stop(1);
    }
  });
}

function running() {
  if (!existsSync(marker)) return false;
  const pid = Number(readFileSync(marker, 'utf8'));
  if (!Number.isSafeInteger(pid) || pid < 1) throw Error('Invalid local PID file');
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}

async function start() {
  mkdirSync(dir, { recursive: true });
  if (process.argv.includes('--stop')) {
    if (existsSync(marker)) unlinkSync(marker);
    return;
  }
  if (running()) {
    console.log('Already started. http://localhost:3000');
    return;
  }
  if (existsSync(marker)) unlinkSync(marker);
  const python = ['apps/api/.venv', 'backend/.venv'].map(p => join(root, p, 'Scripts/python.exe')).find(existsSync);
  if (!python || !existsSync(join(dir, 'db.dpapi'))) throw Error('Missing local Python or database configuration. See scripts/README.md.');
  if (!existsSync(join(root, 'apps/api/dist/api.js'))) throw Error('Run pnpm --filter @cnweb/api build first.');
  writeFileSync(marker, String(process.pid), { flag: 'wx' });
  process.on('exit', () => {
    if (existsSync(marker) && readFileSync(marker, 'utf8') === String(process.pid)) unlinkSync(marker);
  });
  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));
  docker('desktop', 'start', '--timeout', '120');
  docker('start', 'cnweb-dev-db', 'cnweb-dev-redis');
  for (let i = 0; i < 30; i++) {
    try {
      docker('exec', 'cnweb-dev-db', 'pg_isready', '-q', '-U', 'cnweb', '-d', 'cnweb_local');
      if (docker('exec', 'cnweb-dev-redis', 'redis-cli', 'ping').trim() === 'PONG') break;
    } catch { /* still starting */ }
    if (i === 29) throw Error('PostgreSQL or Redis did not become ready.');
    await delay(1000);
  }
  // Let Windows PowerShell discover its own modules even when started from PowerShell 7.
  const shellEnv = { ...process.env };
  for (const key of Object.keys(shellEnv)) if (key.toLowerCase() === 'psmodulepath') delete shellEnv[key];
  const password = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $key = Get-Content -Raw -LiteralPath (Join-Path $env:LOCALAPPDATA 'cnweb\\dev\\db.dpapi') | ConvertTo-SecureString; [Net.NetworkCredential]::new('', $key).Password"
  ], { env: shellEnv, encoding: 'utf8', windowsHide: true }).trim();
  if (!/^[0-9a-f]{64}$/i.test(password)) throw Error('Invalid local DB credential.');
  const key = randomBytes(32).toString('hex');
  const backend = {
    DATABASE_URL: 'postgresql://cnweb:' + password + '@127.0.0.1:55432/cnweb_local?connect_timeout=5',
    REDIS_URL: 'redis://127.0.0.1:6380/0', PYTHON_BIN: python, PORT: '3001',
    BACKEND_ASSERTION_KEY: key, CNWEB_LOCAL_ONLY: '1',
  };
  if (stopping || !existsSync(marker)) return;
  launch('api', ['dist/api.js'], backend);
  launch('api', ['dist/worker.js'], backend);
  launch('web', ['node_modules/next/dist/bin/next', 'dev', '--hostname', 'localhost', '--port', '3000'], {
    NEXT_TELEMETRY_DISABLED: '1', AUTH_URL: 'http://localhost:3000', BACKEND_URL: 'http://127.0.0.1:3001',
    AUTH_SECRET: randomBytes(32).toString('hex'), BACKEND_ASSERTION_KEY: key,
    CNWEB_PUBLIC_CATALOG: process.argv.includes('--offline-catalog') ? '0' : '1',
  });
  setInterval(() => {
    if (!existsSync(marker) || readFileSync(marker, 'utf8') !== String(process.pid)) stop(0);
  }, 1000).unref();
}

start().catch(error => { console.error(error.message); stop(1); });
