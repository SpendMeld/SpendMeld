-- Only the official PostgreSQL image runs this on first boot of a fresh volume.
\set ON_ERROR_STOP on
\ir /opt/spendmeld/relay/setup.sql
\getenv password RELAY_PASSWORD
alter role sm_relay password :'password';
