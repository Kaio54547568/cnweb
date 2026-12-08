#!/usr/bin/env node
// Chạy các lệnh của dịch vụ transcript trên Windows, macOS và Linux (thay cho `cd backend && VAR=x python3 …`).
//   node scripts/run.mjs <setup|serve|serve:redis|worker|seed|test> [tham số thêm]
// Python: biến PYTHON nếu có, rồi backend/.venv, rồi `python` (Windows) hoặc `python3` (macOS/Linux).
// Nếu có file apps/transcript/.env thì nạp vào trước khi chạy (biến đã đặt sẵn trong shell được giữ nguyên).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const backend = join(root, "backend");
const isWin = process.platform === "win32";

const envFile = join(root, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const venvPython = isWin ? join(backend, ".venv", "Scripts", "python.exe") : join(backend, ".venv", "bin", "python");
const python = process.env.PYTHON || (existsSync(venvPython) ? venvPython : isWin ? "python" : "python3");
const port = process.env.TRANSCRIPT_PORT || "8000";
const redis = { QUEUE_BACKEND: "redis", REDIS_URL: process.env.REDIS_URL || "redis://127.0.0.1:6380" };

const tasks = {
  setup: { args: ["-m", "pip", "install", "-r", "requirements.txt"] },
  serve: { args: ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", port] },
  "serve:redis": { args: ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", port], env: redis },
  worker: { args: ["-m", "app.worker", "--concurrency", "1"], env: redis },
  seed: { args: [join("..", "scripts", "seed_demo.py")] },
  test: { args: ["-m", "pytest", "-q", "tests"] },
};

const [name, ...extra] = process.argv.slice(2);
const task = tasks[name];
if (!task) {
  console.error(`Dùng: node scripts/run.mjs <${Object.keys(tasks).join("|")}>`);
  process.exit(1);
}
const result = spawnSync(python, [...task.args, ...extra], {
  cwd: backend,
  stdio: "inherit",
  env: { ...process.env, ...task.env },
});
if (result.error) {
  console.error(`Không chạy được "${python}": ${result.error.message}. Cài Python ≥ 3.10 hoặc đặt biến PYTHON.`);
  process.exit(1);
}
process.exit(result.status ?? 1);
