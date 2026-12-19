# Laporan Simulasi Insiden & Evaluasi Pascainsiden — AgroMarket (`sec-0.3`)

- **Jenis Latihan**: Tabletop + Live Detection & DB Restore Drill (berbasis bukti eksekusi nyata)
- **Tanggal Pelaksanaan**: `19 Desember 2026` (`UTC: 2026-12-19T15:00Z – 15:15Z`)
- **Skenario**: Serangan terkoordinasi percobaan eskalasi peran (`role=ADMIN`) + akses paksa endpoint admin (`RULE-03`) disertai brute-force login (`RULE-01`) dan probing IDOR (`RULE-02`), diikuti simulasi pemulihan DB dari arsip backup sebagai uji kesiapan **DP-3**.
- **Referensi Playbook**: [incident-playbook.md](incident-playbook.md)

---

## 1. Kronologi Simulasi Insiden (Deteksi hingga Pemulihan)

| Waktu (UTC) | Fase | Aktivitas & Bukti Nyata | Keputusan / Peran |
| :--- | :--- | :--- | :--- |
| `15:00:05Z` | Normal / Noise | Pengguna sah `uji-a` (`198.51.100.5`) 1x salah klik `GET /api/v1/pengguna` (`403`, `req-fp-01`). Pada mode baseline memicu FP; pada mode **tuned tidak memicu alert**. | SecOps: **DP-1 → False Positive** (diabaikan setelah tuning) |
| `15:00:10Z` – `15:00:25Z` | Identification (`T0`) | `203.0.113.45` melakukan 6x login gagal ke `admin@contoh.test` → **`RULE-01` (`HIGH`, TP)** (`req-bf-01..05`). | SecOps → IC: Eskalasi insiden `INC-2026-001` |
| `15:00:40Z` – `15:01:04Z` | Identification | `uji-b` (`198.51.100.12`) mencoba `DELETE /api/v1/item/1..4` milik `uji-a` (`404`) → **`RULE-02` (`HIGH`, TP)** (`req-idor-01..03`). | SecOps: IOC `uji-b` & IP ditambahkan ke daftar pantau |
| `15:01:30Z` – `15:01:45Z` | Identification | `penyusup@contoh.test` (`192.0.2.88`) menyisipkan `role=ADMIN` (`req-inj-01`) lalu 3x mengakses `/api/v1/pengguna` (`403`, `req-priv-01..03`) → **`RULE-03` (`CRITICAL`, TP)**. | IC: **DP-2 → Severity CRITICAL**, aktifkan penahanan darurat |
| `15:01:55Z` | Containment | 1) Blokir IP `203.0.113.45`, `198.51.100.12`, dan `192.0.2.88` (UFW / Nginx deny).<br>2) Cabut sesi DB akun terkait (`DELETE FROM "session"`).<br>3) Audit peran admin (`SELECT email, role FROM "user" WHERE role = 'ADMIN'`). | Infra Lead: Tidak ada akun tak sah menjadi `ADMIN` (proteksi `input: false` bekerja) |
| `15:02:10Z` | Eradication | Verifikasi tidak ada berkas rahasia yang terbaca dari probing `/.env` & `/.git/config` (`RULE-04` — `404`). Verifikasi hasil scan working tree `HEAD` **0 temuan secrets** dan seluruh 41 tes Vitest lulus. | Infra Lead + SecOps: Tidak ada kompromi data produksi |
| `15:15:11.068Z` – `15:15:13.556Z` | Recovery Drill (**DP-3**) | Uji pemulihan penuh basis data `produk` (PostgreSQL 18.6) dari backup `pg_dump -Fc` (`17,822 bytes`, SHA-256 `e3152d4f...f6d8928d59fcc48614d02ef5cc2fc26686`) ke DB uji `agromarket_restore_drill` (`DROP` + `CREATE` + `pg_restore` + verifikasi baris). | Infra Lead: **Total waktu pemulihan DB = `1.576 detik`**, kecocokan baris **100%** |
| `15:15:14Z` | Closure | **DP-4 → Layanan sehat, 0 IOC aktif, 0 kehilangan data**. Insiden ditutup dan berlanjut ke *post-incident review*. | IC: Tutup `INC-2026-001` |

---

## 2. Evaluasi Ketercapaian RTO dan RPO

| Indikator | Target Playbook | Hasil Aktual Simulasi | Penilaian | Catatan Evaluasi |
| :--- | :---: | :---: | :---: | :--- |
| **RTO (Pemulihan Database)** | `<= 5 menit` (`300 s`) | **`1.576 detik`** (`856.1 ms` prep + `719.6 ms` restore) | **TERCAPAI (190× lebih cepat)** | Ukuran DB uji saat ini masih kecil (`17.8 KB`). Perlu uji ulang saat data tumbuh ke ratusan MB di Final Project. |
| **RTO (End-to-End Insiden)** | `<= 15 menit` | **`~15 menit 4 detik`** *(termasuk jeda antara simulasi deteksi & drill DB)* | **BATAS TARGET (Perlu Otomasi)** | Jika penahanan IP/sesi dijalankan otomatis via Fail2ban/webhook, estimasi RTO turun ke `< 3 menit`. |
| **RPO (Kehilangan Data)** | `<= 24 jam` | **`0 baris hilang`** (snapshot langsung sebelum restore, SHA-256 100% cocok) | **TERCAPAI** | Perlu penjadwalan otomatis `cron` backup harian + penyimpanan *off-site* terenkripsi agar RPO tetap `<= 24 jam` di produksi. |
| **Efektivitas Deteksi** | `TP = 100%`, `FP = 0` | Baseline: `5 TP, 1 FP (83.3%)` → **Tuned: `5 TP, 0 FP (100.0%)`** | **TERCAPAI** | Penyetelan `RULE-03` (`threshold >= 2` untuk `403`) menghilangkan *alert fatigue* tanpa melewatkan satu pun serangan. |

---

## 3. Temuan & Perbaikan Konkret Pascainsiden (Action Items)

| No | Temuan dari Simulasi | Perbaikan Konkret yang Direkomendasikan | Prioritas | Target |
| :---: | :--- | :--- | :---: | :---: |
| **1** | Fallback password demo (`RahasiaAgro2026!Db`) masih tercatat di riwayat Git commit `a4aa519` (`sec-0.2`). | Rotasi kredensial produksi, lalu bersihkan riwayat memakai `git-filter-repo` dan konfirmasi bersih dengan `gitleaks detect --config .gitleaks.toml`. *(Di HEAD `sec-0.3`, fallback sudah dihapus.)* | **Tinggi** | Final Project |
| **2** | PostgreSQL 18 lokal Windows mendengarkan di `0.0.0.0:5432` (bawaan installer). | Ubah `listen_addresses = 'localhost'` pada environment lokal dan selalu jalankan DB di balik `agro-internal-net` (`internal: true`) pada server Linux. | **Tinggi** | Final Project |
| **3** | Penahanan brute-force (`RULE-01`) masih mengandalkan eksekusi manual IC/Infra Lead. | Integrasikan **Fail2ban** membaca `/var/log/nginx/security.json.log` + *rate limiting* di level aplikasi Node.js (jika berjalan tanpa proxy). | **Sedang** | Final Project |
| **4** | Log keamanan JSON masih tertulis ke stdout/berkas lokal tanpa penyimpanan *immutable*. | Kirim log terstruktur ke *centralized log shipper* (Loki/Grafana/ELK) atau tabel audit *append-only* untuk mencegah penghapusan jejak oleh penyerang. | **Sedang** | Final Project |
| **5** | Uji backup masih manual dan belum terenkripsi di lokasi terpisah (*off-site*). | Jadwalkan `security/backup-restore.sh` lewat cron harian UTC dengan enkripsi arsip backup (AES-256-GCM / `age` / `gpg`) ke storage eksternal. | **Sedang** | Final Project |
| **6** | Belum ada MFA untuk akun `ADMIN` dan audit `trustedOrigins` domain HTTPS. | Tambahkan plugin 2FA/MFA Better Auth untuk peran `ADMIN` dan aktifkan HSTS/CSP nonce saat rilis produksi HTTPS. | **Rendah** | Final Project |
