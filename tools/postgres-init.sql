\set ON_ERROR_STOP on
\set app_password `cat /run/secrets/dawaghar_app_password`
CREATE ROLE dawaghar_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
GRANT CONNECT, CREATE ON DATABASE dawaghar TO dawaghar_app;
CREATE SCHEMA dawaghar AUTHORIZATION dawaghar_app;
CREATE SCHEMA dawaghar_public AUTHORIZATION dawaghar_app;
CREATE EXTENSION pg_trgm WITH SCHEMA dawaghar_public;
CREATE EXTENSION vector WITH SCHEMA dawaghar_public;
