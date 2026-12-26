#!/usr/bin/env node
/**
 * Runs all of Prism in one container: Postgres, Redis, the app, https and the
 * nightly backup. Everything that has to be kept is under /data, so the whole
 * install is one container and one volume.
 *
 *   prism                       start (the image's command)
 *   prism reset-pin ...         scripts/reset-pin.js on this install's database
 *   prism backup                write a backup now
 *
 * If the database, Redis or the app stops, the rest is shut down and the
 * container exits, so Docker's restart policy starts it whole again.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA = '/data';
const APP = '/app';
const PG_DATA = path.join(DATA, 'postgres');
const SECRETS = path.join(DATA, 'secrets.env');
const LAST_VERSION = path.join(DATA, '.last-version');
const BACKUPS = path.join(DATA, 'backups');
const CERTS = path.join(DATA, 'certs');

const log = (text) => console.log(`[prism] ${text}`);

/** uid and gid of an account in this image. */
function account(name) {
  const [, , uid, gid] = fs.readFileSync('/etc/passwd', 'utf8').split('\n')
    .map((line) => line.split(':')).find((fields) => fields[0] === name);
  return { uid: Number(uid), gid: Number(gid) };
}
const POSTGRES = account('postgres');
const REDIS = account('redis');
const NEXTJS = account('nextjs');

function folder(dir, owner, mode = 0o755) {
  fs.mkdirSync(dir, { recursive: true });
  fs.chownSync(dir, owner.uid, owner.gid);
  fs.chmodSync(dir, mode);
}

/**
 * Passwords and keys: made on the first start and kept in /data/secrets.env.
 * One passed with -e wins, except the database password, which has to match
 * the database that is already there.
 */
function loadSecrets() {
  const before = fs.existsSync(SECRETS) ? fs.readFileSync(SECRETS, 'utf8') : '';
  const saved = Object.fromEntries(before.split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const secrets = {};
  for (const name of ['DB_PASSWORD', 'SESSION_SECRET', 'PIN_ENCRYPTION_KEY', 'ENCRYPTION_KEY']) {
    const given = name === 'DB_PASSWORD' ? undefined : process.env[name];
    secrets[name] = given || saved[name] || randomBytes(32).toString('hex');
  }
  const text = Object.entries(secrets).map(([k, v]) => `${k}=${v}\n`).join('');
  // `prism backup` and `prism reset-pin` come through here too, beside the
  // running Prism, so the file is only written when something changed.
  if (text !== before) {
    fs.writeFileSync(`${SECRETS}.new`, text, { mode: 0o600 });
    fs.renameSync(`${SECRETS}.new`, SECRETS);
  }
  return secrets;
}

const secrets = loadSecrets();
const env = {
  ...process.env,
  ...secrets,
  DATABASE_URL: `postgresql://prism:${secrets.DB_PASSWORD}@127.0.0.1:5432/prism`,
  REDIS_URL: 'redis://127.0.0.1:6379',
  PRISM_DATA_ROOT: DATA,
  PGHOST: '127.0.0.1',
  PGUSER: 'prism',
  PGDATABASE: 'prism',
  PGPASSWORD: secrets.DB_PASSWORD,
};

/** Runs a command to its end and throws if it fails. */
function run(command, args, options = {}) {
  execFileSync(command, args, { env, cwd: APP, stdio: ['ignore', 'inherit', 'inherit'], ...options });
}

const query = (sql, database = 'prism') => execFileSync('psql', ['-d', database, '-tAc', sql], { env }).toString().trim();

const parts = [];
let stopping = false;

/** Starts a part of Prism. Unless it is optional, Prism stops when it does. */
function start(name, command, args, owner, { stopSignal = 'SIGTERM', optional = false } = {}) {
  const child = spawn(command, args, { cwd: APP, env, stdio: ['ignore', 'inherit', 'inherit'], ...owner });
  const gone = new Promise((resolve) => {
    child.on('error', (error) => { log(`${name} could not start: ${error.message}`); resolve(); });
    child.on('exit', (code, signal) => {
      if (!stopping) log(`${name} stopped (${signal ?? code})`);
      resolve();
    });
  });
  parts.push({ child, gone, stopSignal });
  if (!optional) void gone.then(() => stop(1));
}

/** Stops the parts in the reverse order, the database last. */
async function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const part of parts.reverse()) {
    if (part.child.exitCode === null && part.child.signalCode === null) part.child.kill(part.stopSignal);
    const slow = setTimeout(() => part.child.kill('SIGKILL'), 5000);
    await part.gone;
    clearTimeout(slow);
  }
  process.exit(code);
}

async function waitFor(name, ready) {
  for (let i = 0; i < 300 && !stopping; i++) {
    if (ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${name} did not start`);
}

async function startDatabase() {
  folder('/run/postgresql', POSTGRES);
  const mine = execFileSync('postgres', ['--version']).toString().match(/ (\d+)/)[1];
  if (!fs.existsSync(PG_DATA)) {
    log('First start: creating the database');
    // Made beside its final place, so a start that was cut short begins again.
    const fresh = `${PG_DATA}.new`;
    fs.rmSync(fresh, { recursive: true, force: true });
    folder(fresh, POSTGRES, 0o700);
    const passwordFile = '/run/postgresql/password';
    fs.writeFileSync(passwordFile, secrets.DB_PASSWORD, { mode: 0o600 });
    fs.chownSync(passwordFile, POSTGRES.uid, POSTGRES.gid);
    run('initdb', ['-D', fresh, '-U', 'prism', `--pwfile=${passwordFile}`, '--auth=scram-sha-256',
      '--encoding=UTF8', '--no-locale'], { ...POSTGRES, stdio: ['ignore', 'ignore', 'inherit'] });
    fs.rmSync(passwordFile);
    fs.renameSync(fresh, PG_DATA);
  }
  const theirs = fs.readFileSync(path.join(PG_DATA, 'PG_VERSION'), 'utf8').trim();
  if (theirs !== mine) {
    throw new Error(`the database in /data is from Postgres ${theirs} and this image has ${mine}. Nothing was changed`);
  }

  start('The database', 'postgres', ['-D', PG_DATA, '-c', 'listen_addresses=127.0.0.1', '-c', 'shared_buffers=64MB',
    '-c', 'max_connections=60'], POSTGRES, { stopSignal: 'SIGINT' });
  await waitFor('The database', () => spawnSync('pg_isready', ['-q', '-d', 'postgres'], { env }).status === 0);
  if (query("SELECT 1 FROM pg_database WHERE datname = 'prism'", 'postgres') !== '1') run('createdb', ['prism']);
}

/** Creates the tables on an empty database, then brings any database up to this version. */
function updateTables(version) {
  const load = (...files) =>
    run('psql', ['-q', '-o', '/dev/null', '-v', 'ON_ERROR_STOP=1', '--single-transaction', ...files.flatMap((f) => ['-f', f])],
      { env: { ...env, PGOPTIONS: '-c client_min_messages=warning' } });
  const empty = query("SELECT to_regclass('public.users') IS NULL") === 't';
  if (empty) load('db-init/01-init.sql', 'db-init/02-schema.sql');
  else if (fs.existsSync(LAST_VERSION) && fs.readFileSync(LAST_VERSION, 'utf8') !== version) {
    log(`Updating to ${version}. Backing up first`);
    backup();
  }
  run('node', ['scripts/migrate.js']);
  if (empty && process.env.PRISM_DEMO_SEED === 'true') {
    log('Adding the made-up demo family (every PIN is 1234)');
    load('db-init/demo/seed.sql');
  }
  fs.writeFileSync(LAST_VERSION, version);
}

/** Writes a backup that Settings > Backups lists, and removes the nightly ones past their time. */
function backup() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const day = (d) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
  const file = path.join(BACKUPS, `prism_${day(now)}_${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.sql.gz`);
  // pg_dump writes to a hidden name first: a backup in the list is a whole one.
  const partial = path.join(BACKUPS, '.partial');
  run('pg_dump', ['--no-owner', '--no-acl', '--compress=gzip', '-f', partial], NEXTJS);
  fs.renameSync(partial, file);
  log(`Backup written: ${path.basename(file)}`);

  const days = Number(process.env.RETENTION_DAYS) || 7;
  const oldest = day(new Date(now.getTime() - days * 86_400_000));
  for (const name of fs.readdirSync(BACKUPS)) {
    const made = name.match(/^prism_(\d{8})_\d{6}\.sql\.gz$/)?.[1];
    if (made && made < oldest) fs.rmSync(path.join(BACKUPS, name));
  }
}

/** Backs up once a day in the hour BACKUP_HOUR (3 unless set), in the container's time zone. */
function backUpNightly() {
  const hour = Number(process.env.BACKUP_HOUR ?? 3);
  let lastDay = '';
  setInterval(() => {
    const now = new Date();
    if (now.getHours() !== hour || now.toDateString() === lastDay) return;
    lastDay = now.toDateString();
    try {
      backup();
    } catch (error) {
      log(`The nightly backup failed: ${error.message}`);
    }
  }, 5 * 60_000).unref();
}

/**
 * https on port 443, with a certificate made on the first start. Prism still
 * runs on port 3000 if this fails, for example on a certificate of your own.
 */
function startHttps() {
  const crt = path.join(CERTS, 'prism.crt');
  const key = path.join(CERTS, 'prism.key');
  fs.mkdirSync(CERTS, { recursive: true });
  if (!fs.existsSync(crt) && !fs.existsSync(key)) {
    // 825 days is the longest Apple devices accept.
    run('openssl', ['req', '-x509', '-nodes', '-days', '825', '-newkey', 'rsa:2048', '-subj', '/CN=localhost',
      '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', key, '-out', crt], { stdio: 'ignore' });
    fs.chmodSync(key, 0o600);
  }
  start('https', 'nginx', ['-g', 'daemon off;'], {}, { optional: true });
}

async function main() {
  const version = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version;
  for (const name of ['backups', 'photos', 'avatars', 'recipe-images']) folder(path.join(DATA, name), NEXTJS);
  folder(path.join(DATA, 'redis'), REDIS, 0o700);

  await startDatabase();
  start('Redis', 'redis-server', ['--bind', '127.0.0.1', '--dir', path.join(DATA, 'redis'), '--appendonly', 'yes',
    '--maxmemory', '256mb', '--maxmemory-policy', 'allkeys-lru', '--loglevel', 'warning'], REDIS);
  updateTables(version);
  if (stopping) return;
  start('The app', 'node', ['server.js'], NEXTJS);
  try {
    startHttps();
  } catch (error) {
    log(`https is off: ${error.message}`);
  }
  backUpNightly();
  log(`Prism ${version} is starting on port 3000, and on 443 for https`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'reset-pin') {
  process.exit(spawnSync('node', ['scripts/reset-pin.js', ...rest], { cwd: APP, env, stdio: 'inherit' }).status ?? 1);
} else if (command === 'backup') {
  backup();
} else if (command) {
  console.error('Usage: prism [reset-pin | backup]');
  process.exit(2);
} else {
  process.on('SIGTERM', () => void stop(0));
  process.on('SIGINT', () => void stop(0));
  main().catch((error) => {
    log(`Prism could not start: ${error.message}`);
    void stop(1);
  });
}
