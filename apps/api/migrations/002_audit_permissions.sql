-- The API can append/read audit events. Retention/deletion belongs to a separately authorized operator.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_events FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'avaz_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON audit_events FROM avaz_app;
  END IF;
END
$$;
