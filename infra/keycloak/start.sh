#!/usr/bin/env bash
set -euo pipefail
umask 077
export AVAZ_CLIENT_SECRET="$(cat /run/secrets/oidc_client_secret)"
export AVAZ_LIFECYCLE_SECRET="$(cat /run/secrets/identity_lifecycle_client_secret)"
export AVAZ_SMTP_FROM="${AVAZ_SMTP_FROM:-no-reply@example.invalid}"
if [[ "${AVAZ_MIGRATION_ONLY:-false}" == true ]]; then
  export KCRAW_DB_PASSWORD="$(cat /run/secrets/keycloak_migration_password)"
  if [[ "${AVAZ_BOOTSTRAP_LOCAL_ADMIN:-false}" == true ]]; then
    export KC_BOOTSTRAP_ADMIN_USERNAME=local-admin
    export KC_BOOTSTRAP_ADMIN_PASSWORD="$(cat /run/secrets/keycloak_admin_password)"
  fi
  mkdir -p /opt/keycloak/data/import
  cp /opt/avaz/avaz-realm.json /opt/keycloak/data/import/avaz-realm.json
  /opt/keycloak/bin/kc.sh start --optimized --import-realm --spi-connections-jpa--quarkus--migration-strategy=update &
  child=$!
  trap 'kill -TERM "$child" 2>/dev/null || true' TERM INT EXIT
  for ((i=0; i<180; i++)); do
    if ! kill -0 "$child" 2>/dev/null; then wait "$child"; exit 1; fi
    if /bin/bash /opt/avaz/health.sh 2>/dev/null; then
      kill -TERM "$child"
      wait "$child" || [[ "$?" == 143 ]]
      trap - EXIT
      echo 'Identity migration and realm import completed.'
      exit 0
    fi
    sleep 2
  done
  echo 'Identity migration readiness timed out.' >&2
  exit 1
fi
export KCRAW_DB_PASSWORD="$(cat /run/secrets/keycloak_password)"
exec /opt/keycloak/bin/kc.sh start --optimized --spi-connections-jpa--quarkus--migration-strategy=validate

