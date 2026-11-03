CREATE TABLE IF NOT EXISTS app_accounts (
  id uuid PRIMARY KEY,
  issuer text NOT NULL,
  subject text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  UNIQUE(issuer, subject)
);
CREATE TABLE profiles (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES app_accounts(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES app_accounts(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','caregiver','communicator','auditor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(profile_id,account_id)
);
CREATE INDEX memberships_account_idx ON memberships(account_id);
CREATE TABLE profile_snapshots (
  profile_id uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  snapshot jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mutations (
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  mutation_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES app_accounts(id),
  payload_hash text NOT NULL,
  revision integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(profile_id,mutation_id)
);
CREATE TABLE backups (
  id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES app_accounts(id),
  label text NOT NULL,
  revision integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX backups_profile_idx ON backups(profile_id,created_at DESC);
CREATE TABLE media (
  id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES app_accounts(id),
  mime_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 8388608),
  sha256 text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_profile_idx ON media(profile_id);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES app_accounts(id) ON DELETE CASCADE,
  issuer text NOT NULL,
  subject text NOT NULL,
  oidc_sid text,
  csrf_token text NOT NULL,
  encrypted_tokens text NOT NULL,
  auth_time bigint NOT NULL,
  access_expires_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_identity_idx ON sessions(issuer,subject);
CREATE INDEX sessions_sid_idx ON sessions(issuer,oidc_sid);
CREATE TABLE login_transactions (
  state_hash text PRIMARY KEY,
  binding_hash text NOT NULL,
  encrypted_payload text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE logout_replays (
  issuer text NOT NULL,
  jti text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(issuer,jti)
);
CREATE TABLE audit_events (
  id uuid PRIMARY KEY,
  actor_id uuid,
  profile_id uuid,
  action text NOT NULL,
  resource_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_profile_idx ON audit_events(profile_id,created_at DESC);
