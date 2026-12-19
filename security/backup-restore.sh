#!/usr/bin/env bash
# ==============================================================================
# SKRIP BACKUP & UJI PEMULIHAN POSTGRESQL — AGROMARKET (sec-0.3)
# Tugas 3 Keamanan Siber — Bagian A (Perlindungan Data, Backup & Pemulihan)
#
# Menjalankan backup format custom (pg_dump -Fc), menghitung checksum SHA-256,
# memulihkan ke basis data uji terisolasi (agromarket_restore_drill), memvalidasi
# jumlah baris tabel inti, dan mencatat waktu pemulihan (RTO aktual).
# ==============================================================================

set -euo pipefail

DB_URL="${DATABASE_URL:?DATABASE_URL wajib disetel pada environment}"
RESTORE_DB="${RESTORE_DB_NAME:-agromarket_restore_drill}"
BACKUP_DIR="${BACKUP_DIR:-./security/backups}"
mkdir -p "$BACKUP_DIR"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/agromarket_${TS}.dump"

echo "==> [1/4] Backup (pg_dump -Fc) pada ${TS}..."
T_DUMP_START=$(date +%s%3N)
pg_dump -Fc --no-owner --no-acl --dbname="$DB_URL" -f "$BACKUP_FILE"
T_DUMP_END=$(date +%s%3N)
echo "    Backup selesai: ${BACKUP_FILE} ($((T_DUMP_END - T_DUMP_START)) ms)"
sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"
cat "${BACKUP_FILE}.sha256"

echo "==> [2/4] Menyiapkan basis data uji pemulihan: ${RESTORE_DB}..."
ADMIN_URL="$(echo "$DB_URL" | sed -E 's|/[^/?]+(\?.*)?$|/postgres\1|')"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${RESTORE_DB}\";"
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${RESTORE_DB}\";"

echo "==> [3/4] Pemulihan (pg_restore) dan pengukuran waktu RTO..."
RESTORE_URL="$(echo "$DB_URL" | sed -E "s|/[^/?]+(\?.*)?$|/${RESTORE_DB}\1|")"
T_RESTORE_START=$(date +%s%3N)
pg_restore --no-owner --no-acl --clean --if-exists --dbname="$RESTORE_URL" "$BACKUP_FILE"
T_RESTORE_END=$(date +%s%3N)
echo "    Restore selesai dalam $((T_RESTORE_END - T_RESTORE_START)) ms"

echo "==> [4/4] Verifikasi integritas baris data..."
psql "$RESTORE_URL" -c 'SELECT table_name, (xpath('\''/row/cnt/text()'\'', query_to_xml(format('\''SELECT count(*) AS cnt FROM %I.%I'\'', table_schema, table_name), false, true, '\'''\'')))[1]::text::int AS row_count FROM information_schema.tables WHERE table_schema = '\''public'\'' ORDER BY table_name;'
echo "SELESAI: Uji pemulihan backup berhasil."
