# Incident Response Playbook — AgroMarket (`sec-0.3`)

- **Produk**: AgroMarket (`v0.3` / `sec-0.3`)
- **Acuan**: NIST SP 800-61 Rev. 2 (PICERL) & Register Risiko [risk-register.md](../risk-register.md)
- **Target Pemulihan Layanan**:
  - **RTO (*Recovery Time Objective*)**: **`<= 15 menit`** untuk layanan inti (`/katalog`, `/api/v1/item`, `/api/auth/*`) dan **`<= 5 menit`** untuk pemulihan basis data dari arsip backup lokal.
  - **RPO (*Recovery Point Objective*)**: **`<= 24 jam`** (backup terjadwal harian `pg_dump -Fc` dengan checksum SHA-256).

---

## 1. Peran dan Tanggung Jawab

| Peran | Tanggung Jawab Utama |
| :--- | :--- |
| **Incident Commander (IC)** | Memimpin koordinasi insiden, mengambil keputusan eskalasi/shutdown di setiap *decision point*, dan menandatangani laporan pascainsiden. |
| **Security Analyst (SecOps)** | Memantau log JSON UTC & alert (`RULE-01`–`RULE-04`), melakukan triage TP/FP, mengidentifikasi IOC (`src_ip`, `actor`, `req_id`), serta menjaga integritas bukti log. |
| **Backend / Infrastructure Lead** | Menjalankan penahanan teknis (blokir IP di UFW/Nginx, cabut sesi di tabel `session`, rotasi kunci/secret), memulihkan DB dari backup (`pg_restore`), dan memverifikasi kesehatan layanan. |
| **Communications / Product Owner** | Mengoordinasikan pemberitahuan pengguna jika ada dampak ketersediaan/PII (kepatuhan UU PDP `<= 3×24 jam` bila terjadi kebocoran data pribadi) serta dokumentasi status insiden. |

---

## 2. Alur Keputusan (*Decision Points*) Penanganan Insiden

```mermaid
flowchart TD
    A["Alert Diterima\n(RULE-01..RULE-04)"] --> B{"DP-1: Triage Log UTC\nTrue Positive?"}
    B -->|"Tidak (FP)"| C["Tutup Alert & Catat\nEvaluasi Tuning Aturan"]
    B -->|"Ya (TP)"| D{"DP-2: Severity CRITICAL atau\nIndikasi Akses Data / Admin?"}
    D -->|"Ya (mis. RULE-03 / kompromi)"| E["Penahanan Darurat:\n1. Blokir IP UFW/Nginx\n2. Cabut Sesi DB (DELETE session)\n3. Rotasi Secret bila perlu"]
    D -->|"Tidak (HIGH/MEDIUM)"| F["Penahanan Terarah:\nRate limit / Blokir IP sementara\nPantau IOC 30 menit"]
    E --> G{"DP-3: Apakah Data DB\nRusak / Termanipulasi?"}
    F --> H["Eradikasi & Verifikasi\nUji Smoke API & Auth"]
    G -->|"Ya"| I["Pemulihan DB:\npg_restore dari backup tervalidasi SHA-256\nVerifikasi row count"]
    G -->|"Tidak"| H
    I --> H
    H --> J{"DP-4: Layanan Sehat &\nTidak Ada IOC Aktif?"}
    J -->|"Tidak"| E
    J -->|"Ya"| K["Tutup Insiden &\nPost-Incident Review (RTO/RPO)"]
```

---

## 3. Langkah Operasional per Fase (PICERL)

### 3.1 Preparation (Persiapan)
- Zona waktu `UTC` + `chrony` NTP aktif di host VM; `TZ=UTC` di seluruh container.
- Backup harian `pg_dump -Fc` + file `.sha256` disimpan terpisah dari volume DB utama ([backup-restore.sh](backup-restore.sh)).
- `npm run security:demo` siap memverifikasi aturan deteksi; `npx tsx prisma/jadikan-admin.ts` tersedia untuk pemulihan akses admin sah.

### 3.2 Identification (Deteksi & Triage)
- Korelasikan `req_id`, `src_ip`, `actor`, dan `ts` antara log Nginx (`/var/log/nginx/security.json.log`) dan log aplikasi (`logSecurityEvent`).
- Klasifikasikan **True Positive** vs **False Positive** menggunakan bukti minimal 2 baris log atau urutan pola serangan.
- **DP-1**: Jika FP, tutup dan catat kandidat tuning. Jika TP, naikkan tiket insiden dan catat **T0 (waktu deteksi)** UTC.

### 3.3 Containment (Penahanan)
- **Brute-Force (`RULE-01`)**: Blokir sementara `src_ip` (`ufw insert 1 deny from <SRC_IP> to any`) atau perketat `limit_req` Nginx.
- **IDOR Probing (`RULE-02`)**: Cabut seluruh sesi aktif `actor` terkait (`DELETE FROM "session" WHERE "userId" = '<USER_ID>';`) dan pantau apakah ada mutasi yang sempat lolos.
- **Eskalasi Peran / Injeksi (`RULE-03`)**: Bekukan akun pelaku, audit seluruh baris tabel `"user"` dengan `role = 'ADMIN'`, dan pastikan hanya email resmi yang memiliki peran `ADMIN`.
- **Dotfile Scan (`RULE-04`)**: Pastikan Nginx mengembalikan `404`, verifikasi tidak ada berkas `.env`/`.git` yang terekspos di web root.

### 3.4 Eradication (Pemberantasan)
- Jika terjadi indikasi kebocoran secret/kredensial: rotasi segera `BETTER_AUTH_SECRET`, `AGROMARKET_MASTER_KEY`, dan password DB PostgreSQL di `.env` (di luar Git), lalu restart container stack.
- Jika ditemukan celah kode/aturan otorisasi: perbaiki di branch hotfix, jalankan `npm run test:run` (41+ tes) dan `npm run test:legacy` (35 tes).
- Bersihkan sesi yatim/lama dan periksa integritas file konfigurasi Nginx/Compose.

### 3.5 Recovery (Pemulihan)
- Jika integritas DB terdampak (**DP-3 = Ya**):
  1. Verifikasi checksum SHA-256 arsip backup terakhir (`sha256sum -c <file>.sha256`).
  2. Pulihkan DB dengan `pg_restore --no-owner --no-acl --clean --if-exists`.
  3. Verifikasi kecocokan jumlah baris tabel inti (`Item`, `Ulasan`, `user`, `account`, `session`).
- Jalankan *smoke test* pascapemulihan: `GET /api/v1/item` (`200`), `GET /api/v1/pengguna` tanpa sesi (`401`), dan login admin sah.
- Catat **T_recover (waktu layanan pulih)** UTC dan hitung **RTO aktual = `T_recover - T0`**.

### 3.6 Lessons Learned (Evaluasi Pascainsiden)
- Lakukan evaluasi dalam `<= 48 jam` setelah insiden ditutup.
- Nilai apakah **RTO** dan **RPO** tercapai, evaluasi efektivitas aturan deteksi (`TP`/`FP`), perbarui `risk-register.md`, dan tetapkan action item berbatas waktu.
