import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { allowedPeer, ipv4Number, privateIPv4, readConfiguration } from './ip-access-bridge.mjs';

// These tests use temporary files only. They do not start listeners, inspect the
// host's interfaces, invoke Docker/launchctl, or read the installed deployment.
const configuration = {
  version: 1,
  bindIP: '172.17.0.229',
  httpsPort: 9443,
  setupPort: 9089,
  targetPort: 19443,
};

function fixture(t) {
  // macOS /var is an alias; use its canonical path so alias tests are intentional.
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pixie-ip-guards-')));
  fs.chmodSync(root, 0o700);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, 'deployment');
  fs.mkdirSync(directory, { mode: 0o700 });
  const file = path.join(directory, 'config.json');
  const write = (value = configuration) => {
    fs.writeFileSync(file, JSON.stringify(value), { mode: 0o600 });
    fs.chmodSync(file, 0o600);
  };
  write();
  return { root, directory, file, write };
}

test('IPv4 parsing is canonical and private ranges have exact boundaries', () => {
  assert.equal(ipv4Number('0.0.0.0'), 0);
  assert.equal(ipv4Number('255.255.255.255'), 0xffffffff);
  for (const value of ['01.2.3.4', '172.17.0.0229', '127.1', '0xac1100e5', '172.17.0.256', '172.17.0.-1', '172.17.0.229\n', ' 172.17.0.229', '::ffff:172.17.0.229', '', undefined, null, 123]) {
    assert.throws(() => ipv4Number(value), undefined, String(value));
    assert.equal(privateIPv4(value), false, String(value));
  }
  for (const value of ['10.0.0.0', '10.255.255.255', '172.16.0.0', '172.31.255.255', '192.168.0.0', '192.168.255.255']) {
    assert.equal(privateIPv4(value), true, value);
  }
  for (const value of ['9.255.255.255', '11.0.0.0', '172.15.255.255', '172.32.0.0', '192.167.255.255', '192.169.0.0', '127.0.0.1', '169.254.1.2', '8.8.8.8']) {
    assert.equal(privateIPv4(value), false, value);
  }
});

test('peer filter uses the selected interface subnet rather than all private addresses', () => {
  const accepts = peer => allowedPeer(peer, '172.17.0.229', '255.255.252.0');
  for (const peer of ['172.17.0.1', '172.17.0.229', '172.17.3.254', '::ffff:172.17.2.3']) {
    assert.equal(accepts(peer), true, peer);
  }
  for (const peer of ['172.16.255.254', '172.17.4.1', '10.0.0.1', '192.168.1.1', '127.0.0.1', '8.8.8.8', '::1', '::ffff:172.17.4.1', '172.17.00.1', '172.17.0.1:9443', undefined]) {
    assert.equal(accepts(peer), false, String(peer));
  }
  assert.equal(allowedPeer('172.17.0.1', 'invalid', '255.255.252.0'), false);
  assert.equal(allowedPeer('172.17.0.1', '172.17.0.229', 'invalid'), false);
});

test('configuration accepts only the fixed deployment version, private IP and ports', t => {
  const { file, write } = fixture(t);
  assert.deepEqual(readConfiguration(file), configuration);
  for (const change of [
    { version: 2 }, { version: '1' }, { bindIP: '8.8.8.8' }, { bindIP: '127.0.0.1' },
    { bindIP: '172.017.0.229' }, { bindIP: 'aac.example.test' },
    { httpsPort: 443 }, { setupPort: 80 }, { targetPort: 8180 }, { targetPort: '19443' },
  ]) {
    write({ ...configuration, ...change });
    assert.throws(() => readConfiguration(file), /Unexpected IP configuration/, JSON.stringify(change));
  }
  for (const field of Object.keys(configuration)) {
    const value = { ...configuration };
    delete value[field];
    write(value);
    assert.throws(() => readConfiguration(file), undefined, `missing ${field}`);
  }
  fs.writeFileSync(file, '{invalid json', { mode: 0o600 });
  assert.throws(() => readConfiguration(file), SyntaxError);
});

test('configuration rejects permissive modes, excessive size and non-files', t => {
  const { file, write } = fixture(t);
  fs.chmodSync(file, 0o644);
  assert.throws(() => readConfiguration(file), /private regular IP configuration/);
  write();
  fs.writeFileSync(file, JSON.stringify(configuration).padEnd(4097, ' '));
  assert.throws(() => readConfiguration(file), /private regular IP configuration/);
  fs.unlinkSync(file);
  fs.mkdirSync(file, { mode: 0o700 });
  assert.throws(() => readConfiguration(file), /private regular IP configuration/);
});

test('configuration rejects symbolic and hard-link file aliases', t => {
  const { directory, file } = fixture(t);
  const original = path.join(directory, 'original.json');
  fs.renameSync(file, original);
  fs.symlinkSync(original, file);
  assert.throws(() => readConfiguration(file), /private regular IP configuration/);
  fs.unlinkSync(file);
  fs.linkSync(original, file);
  assert.throws(() => readConfiguration(file), /private regular IP configuration/);
  assert.deepEqual(JSON.parse(fs.readFileSync(original, 'utf8')), configuration);
});

test('configuration rejects accessible or directly aliased deployment directories', t => {
  const { root, directory, file } = fixture(t);
  fs.chmodSync(directory, 0o755);
  assert.throws(() => readConfiguration(file), /owned private deployment directory/);
  fs.chmodSync(directory, 0o700);
  const alias = path.join(root, 'alias');
  fs.symlinkSync(directory, alias, 'dir');
  assert.throws(() => readConfiguration(path.join(alias, 'config.json')), /owned private deployment directory/);
  assert.deepEqual(readConfiguration(file), configuration);
});

test('canonical-parent check also rejects an alias in an ancestor directory', t => {
  const { root, file } = fixture(t);
  const alias = path.join(root, 'ancestor-alias');
  fs.symlinkSync(root, alias, 'dir');
  assert.throws(() => readConfiguration(path.join(alias, 'deployment/config.json')), /owned private deployment directory/);
  assert.deepEqual(readConfiguration(file), configuration);
});
