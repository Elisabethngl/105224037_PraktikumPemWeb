# Laporan Bagian A — Keamanan Jaringan, Perlindungan Data, dan Analisis Risiko (`sec-0.3`)

- **Mata Kuliah**: Keamanan Siber (Pekan 13 — Tugas 3, Sub-CPMK 4 & 5)
- **Produk**: **AgroMarket** (Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)
- **Mahasiswa / NIM**: Elisabeth Nainggolan / 105224037
- **Repository**: `https://github.com/Elisabethngl/105224037_PraktikumPemWeb`
- **Penanda Rilis**: `sec-0.3` (lanjutan dari `sec-0.1`, `sec-0.2`, dan `v0.3`)

---

## 1. Firewall, Segmentasi Jaringan, dan Layanan Internal Tertutup

### 1.1 Arsitektur Segmentasi Dua Jaringan (`docker-compose.yml`)

Arsitektur jaringan diperketat dari satu jaringan bridge (`sec-0.2`) menjadi **segmentasi dua jaringan terpisah** dengan reverse proxy TLS di zona DMZ:

```mermaid
flowchart LR
    Internet["Klien Publik (HTTPS)"] --> UFW["Firewall UFW\nDefault Deny Incoming\nAllow: 22, 80, 443\nDeny: 3000, 5432"]
    UFW --> Proxy["agromarket-proxy (Nginx 1.27)\nDMZ: agro-edge-net + agro-internal-net\nExpose: 80 (301) & 443 (TLS 1.2/1.3)"]
    Proxy -->|"HTTP internal"| App["agromarket-app (Next.js, UID 10001)\nInternal Only: agro-internal-net\nPort 3000 TIDAK dipublikasikan"]
    App -->|"TCP 5432 internal"| DB["agromarket-db (PostgreSQL 18, UID 999)\nInternal Only: agro-internal-net\nPort 5432 TIDAK dipublikasikan"]
```

- **Berkas implementasi**: [docker-compose.yml](../docker-compose.yml), [security/docker-compose.hardened.yml](docker-compose.hardened.yml), [security/ufw-segmentation.sh](ufw-segmentation.sh), dan [security/nginx/agromarket.conf](nginx/agromarket.conf).
- **Aturan Firewall UFW (`security/ufw-segmentation.sh`)**:
  - `default deny incoming`, `default allow outgoing`
  - Diizinkan: `22/tcp` (SSH key-only), `80/tcp` (redirect HTTPS), `443/tcp` (HTTPS TLSv1.2/TLSv1.3)
  - Ditolak eksplisit (*defense-in-depth*): `3000/tcp` dan `5432/tcp`
- **Container Isolation**: `agro-internal-net` memakai `internal: true`; baik `app` (3000) maupun `db` (5432) hanya memakai `expose:` (bukan `ports:`), sehingga tidak dapat dijangkau dari luar VM.

### 1.2 Hasil Pemeriksaan Port Lokal pada Host Pengembangan (Windows)

Pemeriksaan aktual menggunakan `Get-NetTCPConnection -State Listen -LocalAddress 0.0.0.0,"::"`:
- **Port `3000` (Next.js)**: **TIDAK terbuka** pada `0.0.0.0` atau `::` (tertutup).
- **Port `5432` (PostgreSQL 18 lokal)**: Terdeteksi bind bawaan installer Windows pada `0.0.0.0:5432` dan `[::]:5432` (PID `7128`).
  - **Tindak lanjut & catatan transparansi**: Pada lingkungan produksi/VM Linux, layanan DB dijalankan dalam container di jaringan `agro-internal-net` (`internal: true`) tanpa port forwarding dan diblokir UFW (`deny 5432/tcp`). Untuk host pengembangan lokal Windows, disarankan mengubah `listen_addresses = 'localhost'` pada `postgresql.conf` dan memblokir inbound `5432/tcp` pada Windows Defender Firewall.
- **Catatan alat uji**: `nmap`, `docker`, dan `openssl` belum terpasang di host Windows ini; perintah verifikasi siap pakai saat demonstrasi di VM/laptop tersedia pada [demonstration-sec-0.3.md](demonstration-sec-0.3.md).

---

## 2. Hardening TLS Tanpa Protokol Usang

Konfigurasi reverse proxy [security/nginx/agromarket.conf](nginx/agromarket.conf) menerapkan:
- **Redirect paksa**: Seluruh trafik HTTP (`80`) dikembalikan `301` ke `https://$host$request_uri`.
- **Protokol diizinkan**: Hanya **`TLSv1.2`** dan **`TLSv1.3`** (`SSLv2`, `SSLv3`, `TLSv1.0`, `TLSv1.1` dimatikan secara eksplisit).
- **Cipher modern AEAD**: `ECDHE-ECDSA/RSA-AES256-GCM-SHA384`, `ECDHE-ECDSA/RSA-CHACHA20-POLY1305`, `ECDHE-ECDSA/RSA-AES128-GCM-SHA256`, `ssl_session_tickets off`.
- **HSTS & Security Headers**: `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, dan `server_tokens off`.
- **Rate Limiting Proxy**: `auth_limit` (`10r/m`, burst `5`) pada `/api/auth/` dan `api_limit` (`60r/m`, burst `20`) pada `/api/v1/` (respons `429`).
- **Kunci TLS di luar repo**: Dipasang melalui volume read-only `${TLS_CERT_DIR:-./certs}:/etc/nginx/certs:ro`.

---

## 3. Audit & Pengelolaan Secrets pada Repositori dan Riwayat Git

Pemindaian menyeluruh dijalankan pada **seluruh riwayat commit Git** dan **working tree** menggunakan skrip pemindai pola secrets dan dikodifikasi dalam konfigurasi **[.gitleaks.toml](../.gitleaks.toml)**:

| Cakupan Pindaian | Temuan Sebelum Perbaikan (`v0.3`) | Tindakan Perbaikan (`sec-0.3`) | Temuan Sesudah Perbaikan |
| :--- | :---: | :--- | :---: |
| Berkas rahasia `.env`, `.env.local`, `.env.test` di riwayat Git | **0** (Bersih) | Pertahankan `.gitignore` `.env*` + `!.env.example` | **0** (Bersih) |
| Kunci privat / AWS / GitHub Token / `BETTER_AUTH_SECRET` / `AGROMARKET_MASTER_KEY` | **0** (Bersih) | Tambahkan aturan kustom di `.gitleaks.toml` | **0** (Bersih) |
| Fallback password & hash demo pada `docker-compose.yml` dan `security/docker-compose.hardened.yml` (asal commit `a4aa519` pada `sec-0.2`) | **8 temuan** (`DB_PASSWORD:-RahasiaAgro2026!Db`, `DATABASE_URL` hardcoded, `DEMO_HASH_SALT`/`DEMO_PASSWORD_HASH` fallback) | Seluruh fallback dihapus dan diganti variabel wajib **`${VAR:?...}`**; ditambahkan nama variabel kosong di `.env.example` | **HEAD: 0 temuan (Bersih)** |

> **Transparansi Riwayat Git (`a4aa519`)**: Karena commit `a4aa519` (dari `sec-0.2`) telah dipublikasikan sebelumnya, nilai fallback dummy `RahasiaAgro2026!Db` masih tercatat pada objek commit historis. Kita **tidak** melakukan `git push --force` sepihak agar tidak merusak referensi tag `sec-0.2`/`v0.2`/`v0.3`. Prosedur remediasi produksi tercatat sebagai risiko residual: rotasi seluruh kredensial DB & hash demo, lalu bersihkan riwayat memakai `git-filter-repo` dan verifikasi ulang dengan `gitleaks detect --config .gitleaks.toml --verbose`.

---

## 4. Klasifikasi Data dan Kontrol Perlindungan

| Kelas Data | Contoh Data AgroMarket | Dampak Jika Bocor/Rusak | Kontrol Perlindungan Sesuai Kelas |
| :--- | :--- | :--- | :--- |
| **Publik** | Katalog sarana tani (`Item.judul`, `kategori`, `deskripsi`, `tersedia`), ulasan produk, suhu Open-Meteo | Rendah | Cache publik (`"use cache"` tag `"item"`), DTO publik tanpa `pemilikId` (`serialisasiItem`), integritas `onDelete: Restrict` |
| **Internal** | Metadata migrasi (`_prisma_migrations`), log akses terstruktur JSON (IP tersanitasi, `req_id`), SBOM | Sedang | Hanya dapat diakses admin/operator, rotasi log Docker (`10m × 5`), akses endpoint `/api/v1/pengguna` khusus `ADMIN` |
| **Rahasia / PII** | Data pemesan (`/order`: nama, nomor WA, alamat lahan), email pengguna (`user.email`) | Tinggi (UU PDP) | AEAD **AES-256-GCM + AAD** (`lib/agroCrypto.ts`), HTTPS TLS 1.2/1.3, RBAC & `cakupanItem` (`404` anti-IDOR), larangan pencatatan PII di log |
| **Sangat Rahasia** | Kata sandi (`account.password`), `session.token`, `BETTER_AUTH_SECRET`, `AGROMARKET_MASTER_KEY`, kredensial DB, TLS privkey | Kritis | Hash lambat **scrypt** dengan salt unik per pengguna, HKDF (RFC 5869), cookie `HttpOnly; SameSite=Lax; Secure`, `.env` di luar Git, `logSecurityEvent` auto-redact |

---

## 5. Bukti Uji Pemulihan Backup PostgreSQL 18.6 (Waktu Tercatat)

Pengujian nyata dijalankan terhadap PostgreSQL `18.6` lokal menggunakan `pg_dump -Fc` dan `pg_restore` ke basis data uji terisolasi **`agromarket_restore_drill`** (prosedur tersedia di [security/backup-restore.sh](backup-restore.sh)). Kredensial disensor dan berkas dump sementara dihapus setelah verifikasi integritas:

| Metrik Uji Pemulihan | Nilai Aktual Tercatat |
| :--- | :--- |
| Waktu mulai (UTC) | `2026-12-19T15:15:11.068794+00:00` |
| Basis data sumber | `produk` (PostgreSQL 18.6) |
| Ukuran arsip backup (`-Fc`) | **`17,822 bytes`** (`agromarket_20261219T151511Z.dump`) |
| Checksum SHA-256 backup | `e3152d4f2439e9f7a22b2956c2ca47f6d8928d59fcc48614d02ef5cc2fc26686` |
| Durasi backup (`pg_dump`) | **`454.6 ms`** |
| Durasi persiapan DB target (`CREATE DATABASE`) | **`856.1 ms`** |
| Durasi pemulihan (`pg_restore`) | **`719.6 ms`** |
| **Total Waktu Pemulihan (RTO Aktual)** | **`1,575.7 ms` (`1.576 detik`)** |
| Jumlah baris tabel sumber | `Item: 7, Ulasan: 6, _prisma_migrations: 2, account: 4, session: 6, user: 4, verification: 0` |
| Jumlah baris tabel hasil restore | `Item: 7, Ulasan: 6, _prisma_migrations: 2, account: 4, session: 6, user: 4, verification: 0` |
| Status integritas | **PASS (100% cocok)** |
| Waktu selesai & pembersihan (UTC) | `2026-12-19T15:15:13.556552+00:00` (`DROP DATABASE agromarket_restore_drill` selesai) |

---

## 6. Analisis Perbandingan Risiko Sebelum–Sesudah (`R-01` s/d `R-05`)

Merujuk langsung ke register risiko [risk-register.md](../risk-register.md) (`sec-0.1` → `sec-0.2` → **`sec-0.3`**):

| ID Risiko & Ancaman | Skor Sebelum (`sec-0.1`) | Kontrol Baru (`sec-0.2`–`sec-0.3` & `v0.3`) | Skor Sesudah (`sec-0.3`) | Risiko Tersisa & Alasan |
| :--- | :---: | :--- | :---: | :--- |
| **`R-01` / `T-03`** — Manipulasi harga/kuantitas & mutasi katalog tak sah | **16 (Tinggi)** (`L=4 × I=4`) | Validasi server **Zod**, RBAC `lib/otorisasi.ts`, `cakupanItem` (`404` anti-IDOR), rate limit Nginx `/api/v1/` (`60r/m`), **41/41 tes Vitest lulus** | **4 (Rendah)** (`L=1 × I=4`) | Sisi `/order` masih perlu penyatuan kalkulasi harga DB penuh saat Final Project (menurunkan potensi bypass jika rute checkout diperluas). |
| **`R-02` / `T-07`, `T-08`** — Kebocoran PII petani, DB terekspose, & secrets | **15 (Tinggi)** (`L=3 × I=5`) | Segmentasi 2 jaringan (`agro-internal-net` `internal: true`), `ufw deny 5432/3000`, TLS 1.2/1.3 + HSTS, DTO tanpa `pemilikId`, hapus fallback password dari Compose HEAD, AEAD AES-256-GCM + backup teruji (`1.576s`) | **6 (Sedang)** (`L=2 × I=3`) | **Risiko residual**: (1) commit historis `a4aa519` masih memuat fallback dummy `RahasiaAgro2026!Db` (perlu `git-filter-repo` + rotasi kredensial); (2) DB lokal Windows masih bind `0.0.0.0:5432`; (3) enkripsi AEAD belum terhubung penuh ke kolom order di PostgreSQL. |
| **`R-03` / `T-01`, `T-10`** — Eskalasi peran & produk palsu | **15 (Tinggi)** (`L=3 × I=5`) | Better Auth `role` `input: false`, promosi admin hanya via server CLI, HMAC-SHA256 lisensi produk (`lib/agroCrypto.ts`), `RULE-03` deteksi injeksi `role=ADMIN` & akses paksa `403` | **5 (Rendah)** (`L=1 × I=5`) | Belum ada MFA untuk akun `ADMIN` dan verifikasi email pendaftaran masih `false` (ditargetkan pada Final Project). |
| **`R-04` / `T-09`** — Brute-force & DoS resource `scrypt` | **12 (Tinggi)** (`L=4 × I=3`) | Batas panjang kata sandi `8–128` karakter, rate limiting Nginx `auth_limit` (`10r/m`, burst `5`), deteksi `RULE-01` (≥5 gagal login/60s) | **6 (Sedang)** (`L=2 × I=3`) | Rate limiting saat ini baru dikonfigurasi pada layer reverse proxy Nginx; belum terpasang di layer aplikasi Node.js jika dijalankan tanpa proxy. |
| **`R-05` / `T-06`** — Penyangkalan transaksi & jejak audit | **9 (Sedang)** (`L=3 × I=3`) | Logger keamanan JSON terstruktur UTC (`lib/security/logger.ts`), log akses Nginx JSON UTC + `X-Request-ID`, `chrony` NTP sync, playbook & simulasi insiden | **4 (Rendah)** (`L=2 × I=2`) | Log masih berbasis stdout/berkas lokal; belum dikirim ke SIEM/penyimpanan *append-only* terpisah untuk proteksi *anti-tampering* log. |

### Ringkasan Penurunan Risiko
- **4 risiko turun signifikan** (`R-01`: 16 → 4, `R-02`: 15 → 6, `R-03`: 15 → 5, `R-04`: 12 → 6, `R-05`: 9 → 4).
- **Tidak ada risiko berstatus Tinggi/Kritis tersisa** pada HEAD `sec-0.3`, dan setiap risiko residual (Sedang: `R-02` & `R-04`) memiliki alasan teknis yang terukur serta rencana tindak lanjut jelas untuk Final Project.
