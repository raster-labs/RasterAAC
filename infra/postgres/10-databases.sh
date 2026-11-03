#!/usr/bin/env bash
set -euo pipefail
# psql variables use SQL literal quoting; no credential enters command arguments.
export APP_PASSWORD="$(cat /run/secrets/app_password)"
export APP_MIGRATION_PASSWORD="$(cat /run/secrets/app_migration_password)"
export KEYCLOAK_PASSWORD="$(cat /run/secrets/keycloak_password)"
export KEYCLOAK_MIGRATION_PASSWORD="$(cat /run/secrets/keycloak_migration_password)"
psql --username "$POSTGRES_USER" --dbname postgres --no-psqlrc -v ON_ERROR_STOP=1 <<'SQL'
\getenv app_password APP_PASSWORD
\getenv app_migration_password APP_MIGRATION_PASSWORD
\getenv keycloak_password KEYCLOAK_PASSWORD
\getenv keycloak_migration_password KEYCLOAK_MIGRATION_PASSWORD
CREATE ROLE avaz_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_migration_password';
CREATE ROLE avaz_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
CREATE ROLE keycloak_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'keycloak_migration_password';
CREATE ROLE keycloak_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'keycloak_password';
CREATE DATABASE avaz OWNER avaz_migrator;
CREATE DATABASE keycloak OWNER keycloak_migrator;
REVOKE CONNECT, TEMPORARY ON DATABASE avaz FROM PUBLIC;
REVOKE CONNECT, TEMPORARY ON DATABASE keycloak FROM PUBLIC;
GRANT CONNECT ON DATABASE avaz TO avaz_app, avaz_migrator;
GRANT CONNECT ON DATABASE keycloak TO keycloak_app, keycloak_migrator;
\connect avaz
ALTER SCHEMA public OWNER TO avaz_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO avaz_app;
ALTER DEFAULT PRIVILEGES FOR ROLE avaz_migrator IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO avaz_app;
ALTER DEFAULT PRIVILEGES FOR ROLE avaz_migrator IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO avaz_app;
ALTER DEFAULT PRIVILEGES FOR ROLE avaz_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
\connect keycloak
ALTER SCHEMA public OWNER TO keycloak_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO keycloak_app;
ALTER DEFAULT PRIVILEGES FOR ROLE keycloak_migrator IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO keycloak_app;
ALTER DEFAULT PRIVILEGES FOR ROLE keycloak_migrator IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO keycloak_app;
ALTER DEFAULT PRIVILEGES FOR ROLE keycloak_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
unset APP_PASSWORD APP_MIGRATION_PASSWORD KEYCLOAK_PASSWORD KEYCLOAK_MIGRATION_PASSWORD

