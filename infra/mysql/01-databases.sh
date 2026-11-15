#!/bin/bash
set -euo pipefail
# Runs only when initializing this project's NEW MySQL volume.
for service in CORE MANHEIM COPART IAA ANALYTICS; do
  variable="${service}_DB_PASSWORD"
  password="${!variable}"
  if [[ ! "$password" =~ ^[a-fA-F0-9]{64}$ ]]; then
    echo "Invalid generated password format for $variable" >&2
    exit 1
  fi
  name="$(printf '%s' "$service" | tr '[:upper:]' '[:lower:]')"
  MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS auto1_${name} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'auto1_${name}'@'%' IDENTIFIED BY '${password}';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
ON auto1_${name}.* TO 'auto1_${name}'@'%';
SQL
done
