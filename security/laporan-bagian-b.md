# Laporan Bagian B — Security Logging, Aturan Deteksi, dan Analisis Peringatan (`sec-0.3`)

- **Mata Kuliah**: Keamanan Siber (Pekan 13 — Tugas 3, Sub-CPMK 4 & 5)
- **Produk**: **AgroMarket** (`v0.3` / `sec-0.3`)
- **Mahasiswa / NIM**: Elisabeth Nainggolan / 105224037

---

## 1. Desain Security Logging Terpusat dan Sinkronisasi Waktu

1. **Sinkronisasi Waktu (NTP / UTC)**:
   - Konfigurasi host VM pada [security/ufw-segmentation.sh](ufw-segmentation.sh) menetapkan zona waktu `UTC` (`timedatectl set-timezone UTC`) dan mengaktifkan **`chrony`** (`systemctl enable --now chrony`, verifikasi dengan `chronyc tracking`).
   - Seluruh container pada [docker-compose.yml](../docker-compose.yml) disetel `TZ: UTC`, sehingga log dari `agromarket-proxy` (Nginx) dan `agromarket-app` (Next.js) menggunakan garis waktu ISO-8601 UTC yang seragam untuk korelasi insiden lintas layanan.
2. **Format Log JSON Terstruktur**:
   - **Lapisan Aplikasi ([lib/security/logger.ts](../lib/security/logger.ts))**: Menghasilkan satu baris JSON per peristiwa keamanan dengan kolom `{ ts, service, env, event, severity, src_ip, actor, role, target, method, path, status, req_id, details }`.
   - **Sanitasi Otomatis Data Sensitif**: Kunci dengan pola `/password|secret|token|cookie|authorization|key/i` disensor otomatis menjadi `"[REDACTED]"` sebelum ditulis ke log.
   - **Lapisan Reverse Proxy ([security/nginx/agromarket.conf](nginx/agromarket.conf))**: `log_format security_json` menulis `ts`, `src_ip`, `method`, `path`, `status`, `req_id`, `tls_proto`, dan `tls_cipher` ke `/var/log/nginx/security.json.log`.
   - **Rotasi Log**: Driver `json-file` pada Docker Compose membatasi `max-size: "10m"` dan `max-file: "5"` agar tidak memenuhi disk (anti-DoS log flooding).

---

## 2. Aturan Deteksi & Skenario Serangan (Replayable)

Mesin deteksi berada di [security/detection-rules.mjs](detection-rules.mjs) dan dapat dipicu ulang kapan saja dengan satu perintah:

```bash
npm run security:demo
```

| ID Aturan | Nama Deteksi | Kondisi Pemicu (Setelah Tuning) | Severity | Rujukan Risiko |
| :---: | :--- | :--- | :---: | :---: |
| **`RULE-01`** | Brute-Force / Credential Stuffing Login | `>= 5` event `auth.login.failed` dari `src_ip` yang sama dalam `60` detik | `HIGH` | `R-04` / `T-09` |
| **`RULE-02`** | IDOR / Object Ownership Probing | `>= 3` event `api.access.denied` (`status: 404`, `PATCH`/`DELETE /api/v1/item/*`) oleh `actor@src_ip` yang sama dalam `120` detik | `HIGH` | `R-02` / `T-07` |
| **`RULE-03`** | Privilege Escalation / Role Injection | `>= 1` `auth.role_injection_attempt` **atau** `>= 2` `api.forbidden` (`403` pada `/api/v1/pengguna`) dalam `60` detik *(baseline awal: `>= 1`)* | `CRITICAL` | `R-03` / `T-10` |
| **`RULE-04`** | Sensitive Dotfile / Secret Scanning | `>= 1` `proxy.blocked_path` ke path `/.env*` atau `/.git*` | `MEDIUM` | `T-08` |

---

## 3. Keluaran Nyata Pengujian Deteksi (`npm run security:demo`)

Seluruh simulasi menggunakan **IP dokumentasi RFC 5737** (`203.0.113.x`, `198.51.100.x`, `192.0.2.x`) dan akun sintetis (`@contoh.test`):

```text
=== AGROMARKET SECURITY LOGGING & ALERT DETECTION DEMO (sec-0.3) ===
Total Event Log (UTC ISO-8601) : 18
Rentang Waktu                  : 2026-12-19T15:00:00.000Z s/d 2026-12-19T15:02:12.000Z

--- [1] BASELINE (SEBELUM PENYETELAN ATURAN) ---
Statistik: {"total":6,"tp":5,"fp":1,"precision":"83.3%"}
  [TRUE POSITIVE ] RULE-01 (HIGH) | 5 percobaan login gagal beruntun dari IP 203.0.113.45 dalam 60 detik | req_ids=req-bf-01,req-bf-02,req-bf-03,req-bf-04,req-bf-05
  [TRUE POSITIVE ] RULE-02 (HIGH) | 3 percobaan mutasi objek di luar kepemilikan oleh uji-b (198.51.100.12) | req_ids=req-idor-01,req-idor-02,req-idor-03
  [TRUE POSITIVE ] RULE-03 (CRITICAL) | Percobaan injeksi field role=ADMIN terdeteksi saat pendaftaran dari 192.0.2.88 | req_ids=req-inj-01
  [FALSE POSITIVE] RULE-03 (CRITICAL) | 1 akses terlarang (403) ke /api/v1/pengguna oleh uji-a (198.51.100.5) | req_ids=req-fp-01
  [TRUE POSITIVE ] RULE-03 (CRITICAL) | 1 akses terlarang (403) ke /api/v1/pengguna oleh penyusup@contoh.test (192.0.2.88) | req_ids=req-priv-01
  [TRUE POSITIVE ] RULE-04 (MEDIUM) | 1 percobaan pemindaian berkas rahasia (/.env) dari 203.0.113.99 | req_ids=req-scan-01

--- [2] TUNED (SESUDAH PENYETELAN ATURAN) ---
Statistik: {"total":5,"tp":5,"fp":0,"precision":"100.0%"}
  [TRUE POSITIVE ] RULE-01 (HIGH) | 5 percobaan login gagal beruntun dari IP 203.0.113.45 dalam 60 detik | req_ids=req-bf-01,req-bf-02,req-bf-03,req-bf-04,req-bf-05
  [TRUE POSITIVE ] RULE-02 (HIGH) | 3 percobaan mutasi objek di luar kepemilikan oleh uji-b (198.51.100.12) | req_ids=req-idor-01,req-idor-02,req-idor-03
  [TRUE POSITIVE ] RULE-03 (CRITICAL) | Percobaan injeksi field role=ADMIN terdeteksi saat pendaftaran dari 192.0.2.88 | req_ids=req-inj-01
  [TRUE POSITIVE ] RULE-03 (CRITICAL) | 2 akses terlarang (403) ke /api/v1/pengguna oleh penyusup@contoh.test (192.0.2.88) | req_ids=req-priv-01,req-priv-02
  [TRUE POSITIVE ] RULE-04 (MEDIUM) | 1 percobaan pemindaian berkas rahasia (/.env) dari 203.0.113.99 | req_ids=req-scan-01
```

---

## 4. Analisis Peringatan (Triage True Positive vs False Positive & Penyetelan)

| Alert | Sumber / Bukti Log (`req_id`) | Klasifikasi | Alasan Analisis Berdasarkan Bukti Log | Tindakan / Penyetelan Aturan |
| :---: | :--- | :---: | :--- | :--- |
| **`RULE-01`** | `203.0.113.45` (`req-bf-01` s/d `req-bf-05`) | **TRUE POSITIVE** | 6x `POST /api/auth/sign-in/email` gagal (`401`) ke `admin@contoh.test` dalam 18 detik — pola *credential stuffing* jelas. | Pertahankan ambang `>= 5` dalam `60s`; integrasikan pemblokiran IP sementara (`429`/UFW). |
| **`RULE-02`** | `uji-b` / `198.51.100.12` (`req-idor-01` s/d `req-idor-03`) | **TRUE POSITIVE** | 4x `DELETE /api/v1/item/1..4` sekuensial mendapat `404` dalam 24 detik — enumerasi & percobaan hapus objek milik orang lain. | Pertahankan ambang `>= 3` dalam `120s`; eskalasi ke playbook penahanan sesi. |
| **`RULE-03` (inj)** | `penyusup@contoh.test` / `192.0.2.88` (`req-inj-01`) | **TRUE POSITIVE** | Payload pendaftaran menyisipkan `"role":"ADMIN"` (dinetralkan ke `PENGGUNA` oleh `input: false`). | Pertahankan deteksi instan (`>= 1`) karena tidak pernah terjadi pada alur UI sah. |
| **`RULE-03` (403 berulang)** | `penyusup@contoh.test` / `192.0.2.88` (`req-priv-01`, `req-priv-02`) | **TRUE POSITIVE** | 3x akses paksa `GET /api/v1/pengguna` (`403`) dalam 10 detik setelah injeksi peran gagal. | Terdeteksi pada mode `tuned` (`>= 2` dalam `60s`). |
| **`RULE-03` (403 tunggal)** | `uji-a` / `198.51.100.5` (`req-fp-01`) | **FALSE POSITIVE** | Didahului pembacaan katalog normal `GET /api/v1/item` (`200`), hanya **1x** `403` salah klik/bookmark lalu berhenti. | **TUNING**: naikkan ambang `api.forbidden` dari `>= 1` menjadi **`>= 2` dalam `60s`** agar tidak menimbulkan *alert fatigue*. |
| **`RULE-04`** | `203.0.113.99` (`req-scan-01`) | **TRUE POSITIVE** | Permintaan langsung ke `/.env` dan `/.git/config` — ciri khas bot pemindai kredensial publik. | Pertahankan ambang `>= 1`; blokir path `/.` di Nginx (`deny all; return 404`). |

### Dampak Penyetelan Aturan (Tuning)

| Metrik | Baseline (Sebelum Tuning) | Tuned (Sesudah Tuning) | Perubahan |
| :--- | :---: | :---: | :---: |
| Total Alert | `6` | `5` | `-1` noise alert |
| True Positive (TP) | `5` | `5` | Tetap (`0` serangan terlewat / *false negative*) |
| False Positive (FP) | `1` | `0` | **`-100%` FP** |
| **Precision** | **`83.3%`** | **`100.0%`** | **`+16.7%`** |
