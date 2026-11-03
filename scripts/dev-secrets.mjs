import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { secretNames } from '../infra/secrets/spec.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = path.join(root, '.local', 'dev-secrets');
for (const p of [path.join(root, '.local'), directory]) {
  if (fs.existsSync(p) && (!fs.lstatSync(p).isDirectory() || fs.lstatSync(p).isSymbolicLink())) throw new Error('Secret directory must be a real directory');
  fs.mkdirSync(p, { recursive: true, mode: 0o700 });
  fs.chmodSync(p, 0o700);
}
function ensure(name, create) {
  const p = path.join(directory, name);
  if (fs.existsSync(p)) {
    const stat = fs.lstatSync(p);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error('Unsafe secret file');
    const value = fs.readFileSync(p, 'utf8').trim();
    if (!value || value.includes('\n')) throw new Error('Invalid existing secret');
    fs.chmodSync(p, 0o600);
    return value;
  }
  const value = create();
  fs.writeFileSync(p, value + '\n', { flag: 'wx', mode: 0o600 });
  return value;
}
const values = {};
for (const name of secretNames.filter(x => !x.endsWith('_url'))) values[name] = ensure(name, () => crypto.randomBytes(32).toString(name === 'session_encryption_key' ? 'base64' : 'hex'));
for (const [name, role, password] of [
  ['app_database_url','avaz_app','app_password'],
  ['app_migration_url','avaz_migrator','app_migration_password'],
]) {
  const expected = 'postgresql://' + role + ':' + encodeURIComponent(values[password]) + '@postgres:5432/avaz';
  const actual = ensure(name, () => expected);
  if (actual !== expected) throw new Error('Existing database URL does not match secrets; reconcile credentials explicitly');
}
console.log('Development secrets ready in .local/dev-secrets (values withheld; existing secrets retained).');

