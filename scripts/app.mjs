// One-command start for people trying the project: checks Docker and Ollama, creates .env, starts the stack.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
const apiEnvFile = join(root, '.api.env');
const compose = ['compose', '--file', 'docker-compose.app.yml'];
const defaults = {
  EMBEDDING_MODEL: 'bge-m3',
  CHAT_MODEL: 'qwen2.5-coder:7b',
  WEB_PORT: '28731',
};

function fail(message) {
  console.error(`\nError: ${message}`);
  process.exit(1);
}

function run(command, args, env = process.env) {
  return spawnSync(command, args, { cwd: root, stdio: 'inherit', env });
}

function capture(command, args) {
  return spawnSync(command, args, { cwd: root, encoding: 'utf8' });
}

function parseEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    const value = match?.[2].replace(/^(['"])(.*)\1$/, '$2');
    // Empty values fall back to defaults, as in the API config.
    if (value) values[match[1]] = value;
  }
  return values;
}

function writeApiEnvFile(content) {
  const factoryOnly = new Set([
    'FACTORY_DB_PASSWORD',
    'FACTORY_DATABASE_URL',
    'FACTORY_GITHUB_HOSTS',
    'FACTORY_HOST',
    'FACTORY_PORT',
    'FACTORY_TOKEN_FILE',
    'FACTORY_HTTP_TIMEOUT_MS',
    'FACTORY_WORK_DIR',
    'FACTORY_MAX_CONCURRENT_JOBS',
    'FACTORY_MAX_CONCURRENT_GATES',
    'FACTORY_SCHEDULER_INTERVAL_MS',
    'FACTORY_GATE_OUTPUT_LIMIT_BYTES',
    'FACTORY_GIT_TIMEOUT_MS',
    'FACTORY_RUNNER',
    'FACTORY_RUNNER_SOCKET',
    'FACTORY_MCP_ENTRY',
    'FACTORY_RUNTIME_OUTPUT_LIMIT_BYTES',
    'FACTORY_GIT_AUTHOR_NAME',
    'FACTORY_GIT_AUTHOR_EMAIL',
    'FACTORY_WEB_URL',
    'ASSISTANT_API_TOKEN_FILE',
    'ASSISTANT_API_URL',
    'GITHUB_COM_TOKEN',
    'GITHUB_TOOLS_SAP_TOKEN',
    'FACTORY_MODEL_CONNECTIONS',
    'HYPERSPACE_API_KEY',
    'ANTHROPIC_API_KEY',
    'OPENAI_API_KEY',
    'OPENROUTER_API_KEY',
  ]);
  const filtered = content
    .split(/\r?\n/)
    .filter((line) => {
      const key = /^\s*([A-Z0-9_]+)\s*=/.exec(line)?.[1];
      return !key || !factoryOnly.has(key);
    })
    .join('\n')
    .trimEnd();
  writeFileSync(apiEnvFile, `${filtered}\n`, { mode: 0o600 });
  if (process.platform !== 'win32') chmodSync(apiEnvFile, 0o600);
}

function ensureEnvFile() {
  const isNew = !existsSync(envFile);
  const example = isNew
    ? readFileSync(join(root, '.env.example'), 'utf8')
    : readFileSync(envFile, 'utf8');
  const user = 'codebase_ai';
  const password = randomBytes(24).toString('hex');
  const values = parseEnv(example);
  let content = example;
  const url = (port, database) =>
    `postgres://codebase_ai:${password}@127.0.0.1:${port}/${database}`;
  if (isNew) {
    content = content
      .replace(/^POSTGRES_USER=.*$/m, `POSTGRES_USER=${user}`)
      .replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${password}`)
      .replace(
        /^DATABASE_URL=.*$/m,
        `DATABASE_URL=${url(values.POSTGRES_PORT, values.POSTGRES_DB)}`,
      )
      .replace(
        /^TEST_DATABASE_URL=.*$/m,
        `TEST_DATABASE_URL=${url(values.POSTGRES_TEST_PORT, values.POSTGRES_TEST_DB)}`,
      );
  }
  const current = parseEnv(content);
  const additions = [];
  if (!current.FACTORY_DB_PASSWORD) {
    additions.push(`FACTORY_DB_PASSWORD=${randomBytes(24).toString('hex')}`);
  }
  if (!current.FACTORY_DATABASE_URL) {
    const factoryPassword =
      additions[0]?.slice('FACTORY_DB_PASSWORD='.length) ??
      current.FACTORY_DB_PASSWORD;
    additions.push(
      `FACTORY_DATABASE_URL=postgres://factory:${factoryPassword}@127.0.0.1:${current.POSTGRES_PORT || values.POSTGRES_PORT}/factory`,
    );
  }
  if (!current.GITHUB_COM_TOKEN) additions.push('GITHUB_COM_TOKEN=change-me');
  if (!current.GITHUB_TOOLS_SAP_TOKEN) {
    additions.push('GITHUB_TOOLS_SAP_TOKEN=change-me');
  }
  if (additions.length > 0) {
    content = `${content.trimEnd()}\n${additions.join('\n')}\n`;
  }
  if (isNew || additions.length > 0) {
    writeFileSync(envFile, content, { mode: 0o600 });
  }
  writeApiEnvFile(content);
  if (isNew) console.log('Created .env with random database passwords.');
}

function checkDocker() {
  const info = capture('docker', ['info']);
  if (info.error) {
    fail(
      'Docker is not installed. Get it from https://docs.docker.com/get-docker/',
    );
  }
  if (info.status !== 0)
    fail('Docker is installed but not running. Start Docker and try again.');
}

const withTag = (model) => (model.includes(':') ? model : `${model}:latest`);

function checkOllama(env) {
  const list = capture('ollama', ['list']);
  if (list.error) {
    fail('Ollama is not installed. Get it from https://ollama.com/download');
  }
  if (list.status !== 0)
    fail('Ollama is installed but not running. Start Ollama and try again.');

  const installed = list.stdout
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(/\s+/)[0])
    .filter(Boolean);
  const required = [env.EMBEDDING_MODEL, env.CHAT_MODEL];
  const missing = required.filter(
    (model) => !installed.includes(withTag(model)),
  );
  if (missing.length === 0) return;

  console.error('\nThese Ollama models are missing:');
  for (const model of missing) console.error(`  ollama pull ${model}`);
  if (installed.length > 0) {
    console.error(
      `\nInstalled models: ${installed.join(', ')}. To use one of them for chat, set CHAT_MODEL in .env.`,
    );
  }
  fail('Pull the models above, then run npm start again.');
}

function up() {
  checkDocker();
  ensureEnvFile();
  const fileEnv = parseEnv(readFileSync(envFile, 'utf8'));
  const env = { ...defaults, ...fileEnv };
  checkOllama(env);

  const sourcesDir =
    process.env.SOURCES_DIR || fileEnv.SOURCES_DIR || homedir();
  console.log(
    'Building and starting the containers. The first run takes a few minutes.',
  );
  const started = run('docker', [...compose, 'up', '-d', '--build', '--wait'], {
    ...process.env,
    SOURCES_DIR: sourcesDir,
  });
  if (started.status !== 0)
    fail('The stack did not start. See the output above or run npm run logs.');

  console.log(`
Codebase AI Assistant is running at http://localhost:${env.WEB_PORT}

Register any repository or document folder under ${sourcesDir}
by pasting its path, for example ${join(sourcesDir, 'projects', 'my-repo')}

Stop it with npm stop. Follow the logs with npm run logs.`);
}

// Keeps an older .env and the generated .api.env in step with the compose file.
function syncEnvFiles() {
  if (existsSync(envFile)) ensureEnvFile();
}

const commands = {
  up,
  down: () => {
    syncEnvFiles();
    return run('docker', [...compose, 'down']);
  },
  logs: () => {
    syncEnvFiles();
    return run('docker', [
      ...compose,
      'logs',
      '--follow',
      'api',
      'factory',
      'web',
    ]);
  },
};

const command = commands[process.argv[2]];
if (!command)
  fail(`Usage: node scripts/app.mjs <${Object.keys(commands).join('|')}>`);
process.exitCode = command()?.status ?? 0;
