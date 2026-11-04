export const secretNames = ['postgres_password','app_password','app_migration_password','keycloak_password','keycloak_migration_password','keycloak_admin_password','oidc_client_secret','identity_lifecycle_client_secret','session_encryption_key','app_database_url','app_migration_url'];
export const mounts = {
  postgres: { uid: 999, files: ['postgres_password','app_password','app_migration_password','keycloak_password','keycloak_migration_password'] },
  api: { uid: 1000, files: ['app_database_url','oidc_client_secret','identity_lifecycle_client_secret','session_encryption_key'] },
  migration: { uid: 1000, files: ['app_migration_url'] },
  keycloak: { uid: 1000, files: ['keycloak_password','oidc_client_secret','identity_lifecycle_client_secret'] },
  identityMigration: { uid: 1000, files: ['keycloak_migration_password','keycloak_admin_password','oidc_client_secret','identity_lifecycle_client_secret'] },
};

