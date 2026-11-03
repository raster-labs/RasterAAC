// Workspace metadata/evidence verification only. This script does not import user data or run application code.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const exists = relative => fs.existsSync(path.join(root, relative));
const required = ['AGENTS.md', 'README.md', 'docs/MILESTONES.md', 'docs/ARCHITECTURE.md',
  'docs/FEATURE-COVERAGE.md', 'docs/ACCEPTANCE.md', 'docs/BACKEND-HANDOFF.md',
  'docs/WORKING-SETUP.md', 'planning/DECISIONS.md', 'planning/stack.json',
  'planning/project-state.json', 'planning/milestones.json', 'reference/manifest.json', '.codex/config.toml',
  'docs/SECURITY.md', 'docs/IDENTITY.md', 'docs/DEPLOYMENT.md', 'planning/security-baseline.json',
  'planning/version-policy.json', 'planning/agent-skill-registry.json'];
for (const p of required) check(exists(p), `Missing setup file: ${p}`);
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
const register = readJson('planning/milestones.json');
const state = readJson('planning/project-state.json');
const milestones = new Map(register.milestones.map(m => [m.id, m]));
check(milestones.size === register.milestones.length, 'Duplicate milestone IDs');
for (const m of milestones.values()) {
  check(m.steps.length > 0 && m.acceptance.length > 0, `${m.id} lacks steps or acceptance`);
  check(['planned', 'in-progress', 'blocked', 'complete'].includes(m.status), `${m.id} invalid status`);
  for (const d of m.dependencies) check(milestones.has(d), `${m.id} has unknown dependency ${d}`);
}
const visiting = new Set(), visited = new Set();
function visit(id) {
  if (visiting.has(id)) { failures.push(`Dependency cycle at ${id}`); return; }
  if (visited.has(id) || !milestones.has(id)) return;
  visiting.add(id);
  for (const d of milestones.get(id).dependencies) visit(d);
  visiting.delete(id); visited.add(id);
}
for (const id of milestones.keys()) visit(id);
if (state.phase === 'planning-only') {
  check(register.applicationImplementation === 'not-started', 'Planning state contradicts implementation register');
  check(milestones.get('M00')?.status === 'complete', 'Setup milestone is not complete');
  check([...milestones.values()].filter(m => m.id !== 'M00').every(m => m.status === 'planned'), 'An application milestone has started during planning-only setup');
  for (const p of ['apps', 'src', 'public', 'node_modules', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'dist'])
    check(!exists(p), `Unexpected application scaffold/install artifact during planning: ${p}`);
  const pkg = readJson('package.json');
  for (const group of ['dependencies', 'devDependencies', 'optionalDependencies'])
    check(Object.keys(pkg[group] ?? {}).length === 0, `Application packages declared during planning: ${group}`);
}
let references = 0;
for (const f of readJson('reference/manifest.json').files) {
  const absolute = path.resolve(root, f.path);
  check(absolute.startsWith(root + path.sep), `Unsafe reference path: ${f.path}`);
  if (!fs.existsSync(absolute)) { failures.push(`Missing reference: ${f.path}`); continue; }
  check(crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex') === f.sha256,
    `Evidence hash changed: ${f.path}`);
  references++;
}
const roleFiles = fs.readdirSync(path.join(root, '.codex/agents')).filter(n => n.endsWith('.toml'));
const registry = readJson('planning/agent-skill-registry.json');
check(roleFiles.length === registry.agents.length, 'Agent count differs from registry');
for (const rolePath of registry.agents) check(exists(rolePath), `Missing registered role: ${rolePath}`);
check(new Set(registry.agents).size === registry.agents.length, 'Duplicate registered agent');
for (const name of roleFiles) {
  const text = fs.readFileSync(path.join(root, '.codex/agents', name), 'utf8');
  for (const field of ['name', 'description', 'developer_instructions'])
    check(new RegExp(`^${field}\\s*=`, 'm').test(text), `${name} missing ${field}`);
}
const skillDirs = fs.readdirSync(path.join(root, '.agents/skills'), { withFileTypes: true }).filter(d => d.isDirectory());
check(skillDirs.length === registry.skills.length, 'Skill count differs from registry');
for (const skill of registry.skills) check(skillDirs.some(d => d.name === skill), `Missing registered skill: ${skill}`);
check(new Set(registry.skills).size === registry.skills.length, 'Duplicate registered skill');
for (const d of skillDirs) {
  const prefix = `.agents/skills/${d.name}`;
  check(exists(`${prefix}/SKILL.md`) && exists(`${prefix}/agents/openai.yaml`), `Incomplete skill: ${d.name}`);
}
const security = readJson('planning/security-baseline.json');
check(security.backendRuntimeMajor === 26 && security.databaseMajor === 18, 'Selected backend/database differs from baseline');
check(security.identityProvider === 'Keycloak', 'Selected identity baseline differs');
check(security.secretsInBrowser === false && security.reverseEngineeringPreventionGuaranteed === false,
  'Invalid browser security claim');
check(milestones.get('S01')?.dependencies.includes('M01') && milestones.get('B01')?.dependencies.includes('S01') &&
  milestones.get('B02')?.dependencies.includes('B01') && milestones.get('M02')?.dependencies.includes('B02'),
  'Security/backend/identity must precede React foundation');
if (state.phase === 'planning-only') {
  check(!security.implementationStarted && !security.docker.provisioned && !state.backendProvisioned &&
    !state.identityProvisioned && !state.containersStarted && !state.databaseCreated,
    'Planning state contradicts provisioned application infrastructure');
  for (const p of ['Dockerfile', 'Containerfile', 'compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml', 'infra', 'backend', 'server'])
    check(!exists(p), `Unexpected runtime implementation during planning: ${p}`);
}
const coverageText = fs.readFileSync(path.join(root, 'docs/FEATURE-COVERAGE.md'), 'utf8');
const acceptanceText = fs.readFileSync(path.join(root, 'docs/ACCEPTANCE.md'), 'utf8');
const featureIds = [...coverageText.matchAll(/^\| (F\d+) \|/gm)].map(m => m[1]);
check(new Set(featureIds).size === featureIds.length, 'Duplicate feature ID');
const gateRefs = new Set([...coverageText.matchAll(/\bA(?:S|B)?\d{2}\b/g)].map(m => m[0]));
const definedGates = new Set([...acceptanceText.matchAll(/^### (A(?:S|B)?\d{2}) /gm)].map(m => m[1]));
for (const gate of gateRefs) check(definedGates.has(gate), `Undefined acceptance gate: ${gate}`);
const securityText = fs.readFileSync(path.join(root, 'docs/SECURITY.md'), 'utf8');
for (const id of new Set([...coverageText.matchAll(/\bSEC\d{2}\b/g)].map(m => m[0])))
  check(securityText.includes(id), `Undefined security gate: ${id}`);
// Check only authored planning documentation links; upstream evidence keeps its original context.
const authoredMarkdown = ['README.md', 'AGENTS.md', ...fs.readdirSync(path.join(root, 'docs')).filter(n => n.endsWith('.md')).map(n => `docs/${n}`)];
for (const p of authoredMarkdown) {
  const text = fs.readFileSync(path.join(root, p), 'utf8');
  for (const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1];
    if (/^(https?:|#)/.test(target)) continue;
    const local = decodeURIComponent(target.split('#')[0]).replace(/:\d+$/, '');
    check(fs.existsSync(path.resolve(root, path.dirname(p), local)), `Broken document link in ${p}: ${target}`);
  }
}
if (failures.length) { console.error(failures.map(x => `FAIL: ${x}`).join('\n')); process.exit(1); }
console.log(JSON.stringify({ result: 'passed', scope: 'workspace metadata/evidence only', milestones: milestones.size,
  evidenceHashesVerified: references, projectAgents: roleFiles.length, projectSkills: skillDirs.length,
  applicationImplementation: state.applicationImplementation, featureRows: featureIds.length, acceptanceGates: definedGates.size,
  limitations: ['Agent TOML parsed separately during setup; runtime discovery needs a session in this repository.',
    'This metadata command does not establish application tests, security or device parity.'] }, null, 2));
