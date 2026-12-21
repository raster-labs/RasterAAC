#!/usr/bin/env bash
set -euo pipefail

# Idempotent external PostgreSQL 18 role, database, and least-privilege grant initializer.
# Reads role passwords from SECRETS_DIR via environment variables (\getenv in psql) so no
# password ever appears in command arguments or shell history.
#
# Examples:
#   Same-host bare-metal Postgres (run as root/sudo):
#     sudo ./init-external-postgres.sh --secrets-dir /etc/avaz/secrets --sudo-postgres
#
#   Remote PostgreSQL admin connection:
#     PGHOST=db.internal.example PGPORT=5432 PGUSER=postgres PGSSLMODE=verify-full \
#       ./init-external-postgres.sh --secrets-dir /etc/avaz/secrets

SECRETS_DIR="/etc/avaz/secrets"
APP_DB_NAME="avaz"
KEYCLOAK_DB_NAME="keycloak"
USE_SUDO_POSTGRES="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --secrets-dir)
      SECRETS_DIR="${2:?Missing path for --secrets-dir}"
      shift 2
      ;;
    --app-db)
      APP_DB_NAME="${2:?Missing name for --app-db}"
      shift 2
      ;;
    --keycloak-db)
      KEYCLOAK_DB_NAME="${2:?Missing name for --keycloak-db}"
      shift 2
      ;;
    --sudo-postgres)
      USE_SUDO_POSTGRES="true"
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./init-external-postgres.sh [--secrets-dir /etc/avaz/secrets] [--app-db avaz] [--keycloak-db keycloak] [--sudo-postgres]

Creates (or updates passwords for) the 4 least-privilege roles:
  - avaz_migrator (owner/DDL for APP_DB_NAME)
  - avaz_app      (runtime DML only for APP_DB_NAME)
  - keycloak_migrator (owner/DDL for KEYCLOAK_DB_NAME)
  - keycloak_app      (runtime DML only for KEYCLOAK_DB_NAME)
And initializes both databases with isolated PUBLIC revocation and default privileges.
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

for db_name in "$APP_DB_NAME" "$KEYCLOAK_DB_NAME"; do
  if [[ ! "$db_name" =~ ^[a-zA-Z0-9_]{1,63}$ ]]; then
    echo "Invalid PostgreSQL database identifier: $db_name" >&2
    exit 1
  fi
done

if [[ "$APP_DB_NAME" == "$KEYCLOAK_DB_NAME" ]]; then
  echo "Application and Keycloak databases must be separate." >&2
  exit 1
fi

read_secret() {
  local file="${SECRETS_DIR}/$1"
  if [[ ! -f "$file" || -L "$file" ]]; then
    echo "Missing or invalid secret file: $file" >&2
    exit 1
  fi
  tr -d '\r\n' < "$file"
}

export APP_PASSWORD="$(read_secret app_password)"
export APP_MIGRATION_PASSWORD="$(read_secret app_migration_password)"
export KEYCLOAK_PASSWORD="$(read_secret keycloak_password)"
export KEYCLOAK_MIGRATION_PASSWORD="$(read_secret keycloak_migration_password)"

cleanup() {
  unset APP_PASSWORD APP_MIGRATION_PASSWORD KEYCLOAK_PASSWORD KEYCLOAK_MIGRATION_PASSWORD
}
trap cleanup EXIT

PSQL_CMD=(psql --dbname postgres --no-psqlrc -v ON_ERROR_STOP=1 -v "app_db=${APP_DB_NAME}" -v "keycloak_db=${KEYCLOAK_DB_NAME}")
if [[ "$USE_SUDO_POSTGRES" == "true" ]]; then
  PSQL_CMD=(sudo --preserve-env=APP_PASSWORD,APP_MIGRATION_PASSWORD,KEYCLOAK_PASSWORD,KEYCLOAK_MIGRATION_PASSWORD -u postgres "${PSQL_CMD[@]}")
fi

"${PSQL_CMD[@]}" <<'SQL'
\getenv app_password APP_PASSWORD
\getenv app_migration_password APP_MIGRATION_PASSWORD
\getenv keycloak_password KEYCLOAK_PASSWORD
\getenv keycloak_migration_password KEYCLOAK_MIGRATION_PASSWORD

SELECT 'CREATE ROLE avaz_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avaz_migrator')\gexec
ALTER ROLE avaz_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_migration_password';

SELECT 'CREATE ROLE avaz_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avaz_app')\gexec
ALTER ROLE avaz_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';

SELECT 'CREATE ROLE keycloak_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keycloak_migrator')\gexec
ALTER ROLE keycloak_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'keycloak_migration_password';

SELECT 'CREATE ROLE keycloak_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keycloak_app')\gexec
ALTER ROLE keycloak_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'keycloak_password';

SELECT format('CREATE DATABASE %I OWNER avaz_migrator', :'app_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'app_db')\gexec
ALTER DATABASE :"app_db" OWNER TO avaz_migrator;

SELECT format('CREATE DATABASE %I OWNER keycloak_migrator', :'keycloak_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'keycloak_db')\gexec
ALTER DATABASE :"keycloak_db" OWNER TO keycloak_migrator;

REVOKE CONNECT, TEMPORARY ON DATABASE :"app_db" FROM PUBLIC;
REVOKE CONNECT, TEMPORARY ON DATABASE :"keycloak_db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"app_db" TO avaz_app, avaz_migrator;
GRANT CONNECT ON DATABASE :"keycloak_db" TO keycloak_app, keycloak_migrator;

\connect :"app_db"
ALTER SCHEMA public OWNER TO avaz_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO avaz_app;
ALTER DEFAULT PRIVILEGES FOR ROLE avaz_migrator IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO avaz_app;
ALTER DEFAULT PRIVILEGES FOR ROLE avaz_migrator IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO avaz_app;
ALTER DEFAULT PRIVILEGES FOR ROLE avaz_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

\connect :"keycloak_db"
ALTER SCHEMA public OWNER TO keycloak_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO keycloak_app;
ALTER DEFAULT PRIVILEGES FOR ROLE keycloak_migrator IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO keycloak_app;
ALTER DEFAULT PRIVILEGES FOR ROLE keycloak_migrator IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO keycloak_app;
ALTER DEFAULT PRIVILEGES FOR ROLE keycloak_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL

echo "External PostgreSQL databases (${APP_DB_NAME}, ${KEYCLOAK_DB_NAME}) and least-privilege roles initialized."
