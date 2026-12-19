#!/usr/bin/env bash
# ==============================================================================
# FIREWALL, SEGMENTASI JARINGAN & SINKRONISASI WAKTU — AGROMARKET (sec-0.3)
# Tugas 3 Keamanan Siber — Bagian A & Bagian B (NTP/UTC)
#
# - Default deny incoming, hanya izinkan 22/tcp (SSH key-only), 80/tcp, 443/tcp.
# - Port internal 3000 (Next.js) dan 5432 (PostgreSQL) ditolak eksplisit.
# - Mengaktifkan sinkronisasi waktu NTP/chrony zona UTC agar log terpusat selaras.
# ==============================================================================

set -euo pipefail

echo "==> [1/4] Mengaktifkan zona waktu UTC & sinkronisasi NTP (chrony)..."
timedatectl set-timezone UTC
apt-get install -y --no-install-recommends chrony ufw
systemctl enable --now chrony
chronyc tracking | head -n 10 || true

echo "==> [2/4] Menerapkan kebijakan firewall UFW (default deny incoming)..."
ufw --force reset
ufw default deny incoming
ufw default allow outgoing

# Hanya layanan publik / manajemen yang diperlukan
ufw allow 22/tcp  comment 'SSH Key-Only Admin'
ufw allow 80/tcp  comment 'HTTP -> Redirect HTTPS (Nginx)'
ufw allow 443/tcp comment 'HTTPS TLSv1.2/TLSv1.3 (Nginx)'

# Blokir eksplisit port internal (defense-in-depth bila service salah bind)
ufw deny 3000/tcp comment 'Block direct Next.js internal port'
ufw deny 5432/tcp comment 'Block direct PostgreSQL internal port'

ufw --force enable

echo "==> [3/4] Verifikasi aturan firewall aktif..."
ufw status verbose

echo "==> [4/4] Verifikasi socket listening (pastikan 3000 & 5432 tidak 0.0.0.0)..."
ss -tlnp | grep -E ':(22|80|443|3000|5432)\b' || true
echo "SELESAI: Firewall, segmentasi, dan sinkronisasi waktu UTC aktif."
