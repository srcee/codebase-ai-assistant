-- As a Postgres init script this skips when FACTORY_DB_PASSWORD is empty;
-- `--set=require_factory=1` (npm run factory:db:provision) makes that an error.
\getenv factory_password FACTORY_DB_PASSWORD
\if :{?factory_password}
SELECT length(:'factory_password') > 0 AS factory_password_set \gset
\else
\set factory_password_set false
\endif

\if :factory_password_set
DO $$
BEGIN
  IF current_database() = 'factory' OR current_user = 'factory' THEN
    RAISE EXCEPTION 'assistant database and role must not be named factory';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_database
    WHERE datdba = (SELECT oid FROM pg_roles WHERE rolname = 'factory')
      AND datname <> 'factory'
  ) THEN
    RAISE EXCEPTION 'factory role must not own the assistant database';
  END IF;
END
$$;

SELECT format('CREATE ROLE factory LOGIN PASSWORD %L', :'factory_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'factory')
\gexec
SELECT format('ALTER ROLE factory WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS', :'factory_password')
\gexec
SELECT format('REVOKE %I FROM factory', role.rolname)
FROM pg_auth_members AS membership
JOIN pg_roles AS role ON role.oid = membership.roleid
WHERE membership.member = (SELECT oid FROM pg_roles WHERE rolname = 'factory')
\gexec
SELECT format('CREATE DATABASE factory OWNER factory')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'factory')
\gexec
SELECT format('REVOKE ALL PRIVILEGES ON DATABASE %I FROM factory', current_database())
\gexec
SELECT format('REVOKE ALL PRIVILEGES ON DATABASE %I FROM PUBLIC', current_database())
\gexec
SELECT format('REVOKE ALL PRIVILEGES ON DATABASE %I FROM PUBLIC', 'factory')
\gexec
\elif :{?require_factory}
DO $$ BEGIN RAISE EXCEPTION 'FACTORY_DB_PASSWORD is not set'; END $$;
\else
\echo 'FACTORY_DB_PASSWORD is not set; skipping the factory database.'
\endif
