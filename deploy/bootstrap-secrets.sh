#!/usr/bin/env bash
set -euo pipefail

# One-time idempotent server secret generator for external-PostgreSQL deployments.
# Runs directly on the server with standard bash + openssl (no Git or Node.js required).
# Never prints secret values and never overwrites existing secret files.

umask 077

ENV_FILE=".env"
WITH_BOOTSTRAP_ADMIN="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="${2:?Missing path for --env-file}"
      shift 2
      ;;
    --with-bootstrap-admin)
      WITH_BOOTSTRAP_ADMIN="true"
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./bootstrap-secrets.sh [--env-file .env] [--with-bootstrap-admin]

Generates private mode-0600 secret files in SECRETS_DIR (without overwriting existing files)
and creates CERTS_DIR for optional TLS certificates (postgres-ca.crt, server.crt, server.key).
Reads DB_HOST, DB_PORT, APP_DB_NAME, DB_SSLMODE, DB_JDBC_SSL_PARAMS, SECRETS_DIR, and CERTS_DIR
from the specified .env file.
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Environment file not found: $ENV_FILE (copy .env.deploy.example to .env first)." >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl is required to generate cryptographic secrets." >&2
  exit 1
fi

# Safely parse simple KEY=VALUE lines from ENV_FILE without executing arbitrary shell code.
while IFS= read -r raw_line || [[ -n "$raw_line" ]]; do
  line="${raw_line%$'\r'}"
  [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
  if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
    key="${BASH_REMATCH[1]}"
    val="${BASH_REMATCH[2]}"
    if [[ "$val" =~ ^\"(.*)\"$ ]]; then
      val="${BASH_REMATCH[1]}"
    elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
      val="${BASH_REMATCH[1]}"
    fi
    case "$key" in
      SECRETS_DIR|CERTS_DIR|DB_HOST|DB_PORT|APP_DB_NAME|DB_SSLMODE|DB_JDBC_SSL_PARAMS|ALLOW_INSECURE_DB_TLS)
        printf -v "$key" '%s' "$val"
        ;;
    esac
  fi
done < "$ENV_FILE"

SECRETS_DIR="${SECRETS_DIR:-/etc/avaz/secrets}"
CERTS_DIR="${CERTS_DIR:-/etc/avaz/certs}"
DB_HOST="${DB_HOST:?Set DB_HOST in $ENV_FILE}"
DB_PORT="${DB_PORT:-5432}"
APP_DB_NAME="${APP_DB_NAME:-avaz}"
DB_SSLMODE="${DB_SSLMODE:-require}"
DB_JDBC_SSL_PARAMS="${DB_JDBC_SSL_PARAMS:-}"
ALLOW_INSECURE_DB_TLS="${ALLOW_INSECURE_DB_TLS:-false}"

case "$DB_HOST" in
  postgres|localhost|127.0.0.1|::1)
    echo "DB_HOST cannot be $DB_HOST; use host.docker.internal (same-host Postgres) or the external DB server address." >&2
    exit 1
    ;;
esac

case "$DB_SSLMODE" in
  verify-full|verify-ca|require) ;;
  disable)
    if [[ "$ALLOW_INSECURE_DB_TLS" != "true" ]]; then
      echo "DB_SSLMODE=disable requires ALLOW_INSECURE_DB_TLS=true." >&2
      exit 1
    fi
    ;;
  *)
    echo "Unsupported DB_SSLMODE: $DB_SSLMODE" >&2
    exit 1
    ;;
esac

if [[ -L "$SECRETS_DIR" || -L "$CERTS_DIR" ]]; then
  echo "SECRETS_DIR and CERTS_DIR must be real directories, not symlinks." >&2
  exit 1
fi

mkdir -p "$SECRETS_DIR" "$CERTS_DIR"
chmod 700 "$SECRETS_DIR"
chmod 750 "$CERTS_DIR"

ensure_secret() {
  local name="$1"
  local encoding="$2"
  local file="${SECRETS_DIR}/${name}"
  if [[ -L "$file" ]]; then
    echo "Refusing to use symlink secret file: $file" >&2
    exit 1
  fi
  if [[ -f "$file" ]]; then
    chmod 600 "$file"
    return 0
  fi
  local value
  if [[ "$encoding" == "base64" ]]; then
    value="$(openssl rand -base64 32 | tr -d '\n')"
  else
    value="$(openssl rand -hex 32 | tr -d '\n')"
  fi
  (set -o noclobber; printf '%s\n' "$value" > "$file")
  chmod 600 "$file"
}

ensure_secret "app_password" "hex"
ensure_secret "app_migration_password" "hex"
ensure_secret "keycloak_password" "hex"
ensure_secret "keycloak_migration_password" "hex"
ensure_secret "oidc_client_secret" "hex"
ensure_secret "identity_lifecycle_client_secret" "hex"
ensure_secret "session_encryption_key" "base64"

if [[ "$WITH_BOOTSTRAP_ADMIN" == "true" ]]; then
  ensure_secret "keycloak_admin_password" "hex"
fi

# Build node-postgres (pg v8+) compatible SSL query parameters matching DB_SSLMODE.
build_pg_query() {
  local query=""
  if [[ "$DB_SSLMODE" == "require" ]]; then
    query="uselibpqcompat=true&sslmode=require"
  else
    query="sslmode=${DB_SSLMODE}"
  fi
  if [[ "$DB_JDBC_SSL_PARAMS" == *"/run/certs/postgres-ca.crt"* ]]; then
    query="${query}&sslrootcert=/run/certs/postgres-ca.crt"
  fi
  printf '%s' "$query"
}

# RFC 3986 percent-encoding so operator-supplied passwords with special characters remain valid URIs.
urlencode() {
  local LC_ALL=C str="$1" out="" i ch hex
  for ((i = 0; i < ${#str}; i++)); do
    ch="${str:i:1}"
    case "$ch" in
      [a-zA-Z0-9.~_-]) out+="$ch" ;;
      *) printf -v hex '%%%02X' "'$ch"; out+="$hex" ;;
    esac
  done
  printf '%s' "$out"
}

write_db_url() {
  local filename="$1"
  local role="$2"
  local pass_file="$3"
  local target="${SECRETS_DIR}/${filename}"
  if [[ -L "$target" ]]; then
    echo "Refusing to use symlink secret file: $target" >&2
    exit 1
  fi
  if [[ -f "$target" ]]; then
    chmod 600 "$target"
    return 0
  fi
  local password encoded_password query
  password="$(tr -d '\r\n' < "${SECRETS_DIR}/${pass_file}")"
  encoded_password="$(urlencode "$password")"
  query="$(build_pg_query)"
  (set -o noclobber; printf 'postgresql://%s:%s@%s:%s/%s?%s\n' "$role" "$encoded_password" "$DB_HOST" "$DB_PORT" "$APP_DB_NAME" "$query" > "$target")
  chmod 600 "$target"
}

write_db_url "app_database_url" "avaz_app" "app_password"
write_db_url "app_migration_url" "avaz_migrator" "app_migration_password"

echo "Secrets initialized in ${SECRETS_DIR} (mode 0700/0600) and certs directory ready at ${CERTS_DIR}."
echo "Existing secret files were preserved; values withheld."
