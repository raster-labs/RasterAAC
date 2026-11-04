import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { allowedPeer, ipv4Number, parsePrivateSubnet, privateIPv4, readConfiguration } from './ip-access-bridge.mjs';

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

test('private CIDR parser accepts exact RFC1918 ranges and canonical narrow subnets', () => {
  for (const [cidr, network, mask] of [
    ['10.0.0.0/8', 0x0a000000, 0xff000000],
    ['172.16.0.0/12', 0xac100000, 0xfff00000],
    ['192.168.0.0/16', 0xc0a80000, 0xffff0000],
    ['172.16.0.0/21', 0xac100000, 0xfffff800],
    ['172.17.0.0/22', 0xac110000, 0xfffffc00],
    ['192.168.255.254/31', 0xc0a8fffe, 0xfffffffe],
    ['10.255.255.255/32', 0x0affffff, 0xffffffff],
  ]) assert.deepEqual(parsePrivateSubnet(cidr), { network, mask }, cidr);
});

test('private CIDR parser rejects host bits, noncanonical syntax and public-spanning ranges', () => {
  for (const cidr of [
    '172.16.0.1/21', '172.16.1.0/21', '172.16.7.255/21', '192.168.1.0/16',
    '172.016.0.0/21', '172.16.0.0/021', '172.16.0.0/+21', '172.16.0.0/21.0',
    '172.16.0.0/255.255.248.0', '172.16.0.0/33', '172.16.0.0/-1', '172.16.0.0/',
    '172.16.0.0/21\n', ' 172.16.0.0/21', '172.16.0.0/21/21', '172.16.0.0',
    '0.0.0.0/0', '10.0.0.0/7', '172.0.0.0/11', '192.168.0.0/15',
    '8.8.8.8/32', '172.15.0.0/16', '172.32.0.0/16', '127.0.0.0/8', '169.254.0.0/16',
    '::1/128', 'fd00::/8', '::ffff:172.16.0.0/117', '', null, undefined, 21, {}, [],
  ]) assert.throws(() => parsePrivateSubnet(cidr), undefined, String(cidr));
});

test('authorized routed /21 includes every address and mapped peer while preserving the existing /22', () => {
  const accepts = peer => allowedPeer(peer, '172.17.0.229', '255.255.252.0', ['172.16.0.0/21']);
  for (let offset = 0; offset < 2048; offset++) {
    const peer = `172.16.${Math.floor(offset / 256)}.${offset % 256}`;
    assert.equal(accepts(peer), true, peer);
    assert.equal(accepts(`::ffff:${peer}`), true, `mapped ${peer}`);
  }
  for (let offset = 0; offset < 1024; offset++) {
    const peer = `172.17.${Math.floor(offset / 256)}.${offset % 256}`;
    assert.equal(accepts(peer), true, `original subnet ${peer}`);
  }
  for (const peer of [
    '172.15.255.255', '172.16.8.0', '172.16.255.255', '172.17.4.0',
    '10.0.0.1', '192.168.1.1', '172.31.255.255', '8.8.8.8', '127.0.0.1',
    '::ffff:172.16.8.0', '::1', 'fd00::1', '2001:db8::1', '::ffff:ac10:1',
    '172.16.00.1', '172.16.0.1:9443', '172.16.0.1\n', '', null, undefined,
  ]) assert.equal(accepts(peer), false, String(peer));
  assert.equal(allowedPeer('172.16.0.1', '172.17.0.229', '255.255.252.0'), false, 'no implicit routed permission');
  assert.equal(allowedPeer('172.16.0.1', '172.17.0.229', '255.255.252.0', []), false, 'empty list preserves old policy');
  assert.equal(allowedPeer('172.16.0.1', 'invalid', '255.255.252.0', ['172.16.0.0/21']), false);
  assert.equal(allowedPeer('172.16.0.1', '172.17.0.229', 'invalid', ['172.16.0.0/21']), false);
});

test('invalid optional permissions fail closed for both local and routed peers', () => {
  const invalidLists = [
    null, false, '172.16.0.0/21', {}, [null], [''],
    ['172.16.0.0/21', '172.16.0.0/21'],
    ['172.16.0.0/21', '172.16.0.1/21'],
    ['172.16.0.0/21', '8.8.8.8/32'], ['0.0.0.0/0'], ['172.0.0.0/11'],
    Array.from({ length: 17 }, (_, i) => `10.0.${i}.0/24`),
  ];
  for (const permissions of invalidLists) {
    for (const peer of ['172.17.0.229', '172.17.3.255', '172.16.0.1', '::ffff:172.16.7.255']) {
      assert.equal(allowedPeer(peer, '172.17.0.229', '255.255.252.0', permissions), false, `${peer}: ${JSON.stringify(permissions)}`);
    }
  }
});

test('configuration optional subnet list is explicit, canonical, private and bounded to 16 distinct entries', t => {
  const { file, write } = fixture(t);
  for (const subnets of [[], ['172.16.0.0/21'], Array.from({ length: 16 }, (_, i) => `10.0.${i}.0/24`)]) {
    const value = { ...configuration, allowedClientSubnets: subnets };
    write(value);
    assert.deepEqual(readConfiguration(file), value);
    assert.equal(allowedPeer('172.17.0.1', value.bindIP, '255.255.252.0', subnets), true);
  }
  const sixteen = Array.from({ length: 16 }, (_, i) => `10.0.${i}.0/24`);
  assert.equal(allowedPeer('10.0.15.255', configuration.bindIP, '255.255.252.0', sixteen), true);
  assert.equal(allowedPeer('10.0.16.0', configuration.bindIP, '255.255.252.0', sixteen), false);
  for (const subnets of [
    null, true, '172.16.0.0/21', {}, [null], [21], [''],
    ['172.16.0.0/21', '172.16.0.0/21'], ['172.16.0.0/21', '172.16.0.1/21'],
    ['172.16.0.0/021'], ['172.16.0.0/21 '], ['172.016.0.0/21'],
    ['0.0.0.0/0'], ['10.0.0.0/7'], ['172.0.0.0/11'], ['192.168.0.0/15'],
    ['8.8.8.8/32'], ['127.0.0.1/32'], ['fd00::/8'],
    Array.from({ length: 17 }, (_, i) => `10.0.${i}.0/24`),
  ]) {
    write({ ...configuration, allowedClientSubnets: subnets });
    assert.throws(() => readConfiguration(file), undefined, JSON.stringify(subnets));
  }
  write();
  assert.deepEqual(readConfiguration(file), configuration, 'absent list remains backward compatible');
});

test('routed subnet permission does not relax private configuration file and directory ownership modes', t => {
  const { file, directory, write } = fixture(t);
  const value = { ...configuration, allowedClientSubnets: ['172.16.0.0/21'] };
  write(value);
  fs.chmodSync(file, 0o640);
  assert.throws(() => readConfiguration(file), /private regular IP configuration/);
  write(value);
  fs.chmodSync(directory, 0o750);
  assert.throws(() => readConfiguration(file), /owned private deployment directory/);
  fs.chmodSync(directory, 0o700);
  assert.deepEqual(readConfiguration(file), value);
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
