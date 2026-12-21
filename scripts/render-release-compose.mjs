import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultTemplatePath = path.join(root, 'deploy/compose.deploy.template.yaml');

const SEMVER_TAG_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/;
const PINNED_IMAGE_RE = /^[a-z0-9][a-z0-9./_-]*:[a-zA-Z0-9._-]+@sha256:[a-f0-9]{64}$/;
const COMMIT_RE = /^[a-f0-9]{7,40}$/;

export function validateReleaseInputs({ version, commit, apiImage, keycloakImage, edgeImage }) {
  if (!SEMVER_TAG_RE.test(version || '')) {
    throw new Error(`Invalid release version tag (expected SemVer like v1.0.0 or v1.0.0-rc.1): ${version}`);
  }
  if (!COMMIT_RE.test(commit || '')) {
    throw new Error(`Invalid git commit SHA: ${commit}`);
  }
  for (const [label, ref] of [
    ['apiImage', apiImage],
    ['keycloakImage', keycloakImage],
    ['edgeImage', edgeImage],
  ]) {
    if (!PINNED_IMAGE_RE.test(ref || '')) {
      throw new Error(`${label} must include both an immutable version tag and @sha256 digest: ${ref}`);
    }
    const tagPart = ref.split('@')[0].split(':').at(-1);
    if (tagPart === 'latest') {
      throw new Error(`${label} must not use the mutable :latest tag.`);
    }
  }
}

export function renderReleaseCompose({
  version,
  commit,
  apiImage,
  keycloakImage,
  edgeImage,
  generatedAt = new Date().toISOString(),
  templatePath = defaultTemplatePath,
}) {
  validateReleaseInputs({ version, commit, apiImage, keycloakImage, edgeImage });
  const template = fs.readFileSync(templatePath, 'utf8');
  const replacements = new Map([
    ['__RELEASE_VERSION__', version],
    ['__RELEASE_COMMIT__', commit],
    ['__GENERATED_AT__', generatedAt],
    ['__API_IMAGE__', apiImage],
    ['__KEYCLOAK_IMAGE__', keycloakImage],
    ['__EDGE_IMAGE__', edgeImage],
  ]);

  let rendered = template;
  for (const [token, value] of replacements) {
    rendered = rendered.split(token).join(value);
  }
  const leftover = rendered.match(/__[A-Z0-9_]+__/g);
  if (leftover) {
    throw new Error(`Unreplaced template placeholders remained: ${[...new Set(leftover)].join(', ')}`);
  }

  const composeSha256 = crypto.createHash('sha256').update(rendered).digest('hex');
  const manifest = {
    version,
    prerelease: version.includes('-'),
    commit,
    generatedAt,
    architecture: 'linux/amd64',
    externalPostgres: true,
    images: {
      api: apiImage,
      keycloak: keycloakImage,
      edge: edgeImage,
    },
    composeFile: {
      name: 'compose.deploy.yaml',
      sha256: composeSha256,
    },
  };

  return { rendered, manifest };
}

function parseCliArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key?.startsWith('--') || value === undefined) {
      throw new Error(`Expected --flag value pair near: ${key ?? ''}`);
    }
    parsed[key.slice(2)] = value;
  }
  return parsed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseCliArgs(process.argv.slice(2));
  const { rendered, manifest } = renderReleaseCompose({
    version: args.version,
    commit: args.commit,
    apiImage: args['api-image'],
    keycloakImage: args['keycloak-image'],
    edgeImage: args['edge-image'],
    generatedAt: args['generated-at'],
    templatePath: args.template || defaultTemplatePath,
  });

  if (!args.output) {
    throw new Error('Missing required --output path for rendered compose.deploy.yaml');
  }
  fs.mkdirSync(path.dirname(path.resolve(args.output)), { recursive: true });
  fs.writeFileSync(args.output, rendered, 'utf8');

  if (args.manifest) {
    fs.mkdirSync(path.dirname(path.resolve(args.manifest)), { recursive: true });
    fs.writeFileSync(args.manifest, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }
  console.log(`Rendered release compose for ${manifest.version} (${manifest.composeFile.sha256.slice(0, 12)})`);
}
