ALTER TABLE app_accounts ADD COLUMN sharing_code text NOT NULL DEFAULT ('AAC-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)));
ALTER TABLE app_accounts ADD COLUMN identity_pending boolean NOT NULL DEFAULT false;
ALTER TABLE app_accounts ADD COLUMN login_not_before timestamptz NOT NULL DEFAULT to_timestamp(0);
CREATE UNIQUE INDEX app_accounts_sharing_code_idx ON app_accounts(sharing_code);
ALTER TABLE sessions ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX sessions_public_id_idx ON sessions(id);
CREATE TABLE profile_invitations (
  id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES app_accounts(id),
  recipient_id uuid NOT NULL REFERENCES app_accounts(id),
  role text NOT NULL CHECK(role IN ('caregiver','communicator','auditor')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX profile_invitation_recipient_idx ON profile_invitations(recipient_id,expires_at);
CREATE TABLE ownership_transfers (
  id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  from_id uuid NOT NULL REFERENCES app_accounts(id),
  recipient_id uuid NOT NULL REFERENCES app_accounts(id),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX ownership_transfer_recipient_idx ON ownership_transfers(recipient_id,expires_at);
CREATE TABLE identity_jobs (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES app_accounts(id),
  kind text NOT NULL CHECK(kind IN ('logout','disable','session','credential_delete')),
  issuer text NOT NULL,
  subject text NOT NULL,
  oidc_sid text,
  credential_id text,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  failed boolean NOT NULL DEFAULT false
);
CREATE INDEX identity_jobs_pending_idx ON identity_jobs(next_attempt_at) WHERE completed_at IS NULL AND NOT failed;
