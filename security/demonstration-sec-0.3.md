# Panduan Demonstrasi & Checklist Pengumpulan — Tugas 3 (`sec-0.3`)

- **Mata Kuliah**: Keamanan Siber (Pekan 13 — Tugas 3, Sub-CPMK 4 & 5)
- **Produk**: AgroMarket (`v0.3` / `sec-0.3`)
- **Mahasiswa / NIM**: Elisabeth Nainggolan / 105224037
- **Repository**: `https://github.com/Elisabethngl/105224037_PraktikumPemWeb`
- **Penanda Rilis**: `sec-0.3`

---

## 1. Demonstrasi Bagian A (Firewall, Segmentasi, TLS, Secrets, Backup)

1. **Inspeksi konfigurasi segmentasi, port internal tertutup & tanpa secret hardcoded**:
   - Buka [docker-compose.yml](../docker-compose.yml) dan [security/nginx/agromarket.conf](nginx/agromarket.conf).
   - Tunjukkan hanya port `80` (redirect `301` HTTPS) dan `443` (`TLSv1.2`/`TLSv1.3` only) yang memakai `ports:`. Port `3000` & `5432` hanya `expose:` di jaringan `agro-internal-net` (`internal: true`).
   - Tunjukkan seluruh kredensial memakai `${VAR:?...}` tanpa password fallback hardcoded.
2. **Verifikasi firewall & port (saat dijalankan di VM/laptop dengan `nmap`)**:
   ```bash
   nmap -Pn -p 22,80,443,3000,5432 <IP_VM>
   # Diharapkan: 22, 80, 443 open; 3000 dan 5432 filtered/closed
   ```
3. **Verifikasi TLS tanpa protokol usang (saat dijalankan di VM/laptop dengan `openssl`)**:
   ```bash
   openssl s_client -connect <HOST>:443 -tls1_1   # harus gagal/ditolak
   openssl s_client -connect <HOST>:443 -tls1_2   # harus berhasil
   openssl s_client -connect <HOST>:443 -tls1_3   # harus berhasil
   ```
4. **Verifikasi Secrets dengan Gitleaks (`.gitleaks.toml`)**:
   ```bash
   gitleaks detect --config .gitleaks.toml --no-git --verbose   # working tree HEAD bersih (0 temuan)
   gitleaks detect --config .gitleaks.toml --verbose            # audit riwayat penuh (cek temuan historis a4aa519)
   ```
5. **Reproduksi Uji Pemulihan Backup**:
   ```bash
   bash security/backup-restore.sh
   ```
   Bukti hasil nyata PostgreSQL 18.6 (`1.576 detik`, SHA-256 cocok 100%) tercatat pada [laporan-bagian-a.md](laporan-bagian-a.md).

---

## 2. Demonstrasi Bagian B (Logging, 3+ Skenario Deteksi, Tuning, Playbook & Simulasi)

1. **Jalankan demo deteksi replayable (1 perintah)**:
   ```bash
   npm run security:demo
   ```
   - Menampilkan **18 event JSON terstruktur UTC** (`RULE-01` brute-force, `RULE-02` IDOR, `RULE-03` injeksi peran & 403 berulang, `RULE-04` dotfile scan, serta `FP-01` salah klik tunggal).
   - Membandingkan hasil **baseline** (`6 alert: 5 TP, 1 FP — 83.3%`) vs **tuned** (`5 alert: 5 TP, 0 FP — 100.0%`).
2. **Tunjukkan Playbook & Simulasi Insiden**:
   - Playbook dengan peran, diagram decision point, containment, recovery, dan target RTO/RPO: [incident-playbook.md](incident-playbook.md)
   - Kronologi simulasi insiden, evaluasi ketercapaian RTO/RPO, dan 6 perbaikan konkret pascainsiden: [incident-simulation.md](incident-simulation.md)

---

## 3. Daftar Berkas Utama Tugas 3 (`sec-0.3`)

**Bagian A**
- `docker-compose.yml` & `security/docker-compose.hardened.yml`
- `security/nginx/agromarket.conf`
- `security/ufw-segmentation.sh`
- `.gitleaks.toml`
- `security/backup-restore.sh`
- `security/laporan-bagian-a.md`

**Bagian B**
- `lib/security/logger.ts`
- `security/detection-rules.mjs`
- `scripts/security-demo.mjs`
- `security/laporan-bagian-b.md`
- `security/incident-playbook.md`
- `security/incident-simulation.md`
- `security/demonstration-sec-0.3.md`

---

## 4. Catatan Transparansi Lingkungan Uji

Pada host pengembangan Windows yang digunakan saat pengerjaan `sec-0.3`:
- **Dijalankan langsung secara nyata**: `pg_dump` / `pg_restore` / `psql` (PostgreSQL `18.6`), pemeriksaan port listening (`Get-NetTCPConnection`), pemindaian secrets seluruh riwayat Git (skrip Python setara aturan `.gitleaks.toml`), `npm run security:demo`, `npx tsc --noEmit`, `npm run test:run`, dan `npm run test:legacy`.
- **Siap dijalankan di VM Linux/laptop penguji**: `nmap`, `gitleaks`, `openssl`, `ufw`, `chrony`, dan `docker compose` (seluruh berkas konfigurasi & skrip eksekusinya telah tersedia dan disinkronkan pada repositori).
