# Dokumentasi Keamanan Aplikasi — AgroMarket (v0.3)

- **Produk**: AgroMarket — Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI
- **Mahasiswa / NIM**: Elisabeth Nainggolan / 105224037
- **Repositori**: `https://github.com/Elisabethngl/105224037_PraktikumPemWeb`
- **Versi / Tag**: `v0.3` (Milestone 3 — Integrasi API, Autentikasi, Otorisasi, dan Keamanan Aplikasi)

Dokumen ini mendokumentasikan arsitektur autentikasi, matriks hak akses berbasis peran (RBAC), kontrol kepemilikan data, konfigurasi keamanan layanan, pemetaan **7 kategori OWASP Top 10:2025**, bukti pengujian keamanan (menggunakan data sintetis), serta keterbatasan dan risiko residual untuk **Final Project**.

---

## 1. Arsitektur Autentikasi dan Pengelolaan Sesi

1. **Mekanisme Autentikasi**: Menggunakan **Better Auth `1.7.30`** (`lib/auth.ts`, `app/api/auth/[...all]/route.ts`, dan Server Actions pada `app/(auth)/actions.ts`) dengan provider email dan kata sandi.
2. **Penyimpanan Kredensial**: Kata sandi di-hash menggunakan **scrypt** bawaan Better Auth dengan *salt* unik per pengguna (batas panjang `8–128` karakter). Kata sandi tidak pernah disimpan atau dicatat dalam bentuk teks asli.
3. **Strategi Sesi**: *Database-backed session* pada tabel PostgreSQL `session` melalui `prismaAdapter(prisma, { provider: "postgresql" })`. Masa berlaku bawaan adalah **7 hari** (`Max-Age=604800`), dan sesi dicabut seketika di sisi server saat pengguna memanggil `signOut`.
4. **Atribut Cookie Sesi**: Cookie `better-auth.session_token` dipasang dengan atribut `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`, serta `Secure` otomatis saat berjalan pada lingkungan produksi HTTPS (`nextCookies()` ditempatkan sebagai plugin terakhir di `lib/auth.ts`).
5. **Pencegahan Injeksi Peran saat Pendaftaran**:
   - Pada `lib/auth.ts`, `user.additionalFields.role` disetel `input: false` dengan `defaultValue: "PENGGUNA"`.
   - Pada `app/(auth)/actions.ts`, `SkemaDaftar` hanya menerima `name`, `email`, dan `password`.
   - Pada `lib/dal.ts`, `ambilSesi()` memetakan nilai selain `"ADMIN"` ke peran terendah `"PENGGUNA"`.
   - Promosi akun `ADMIN` hanya dapat dilakukan di sisi server melalui `npx tsx prisma/jadikan-admin.ts <email>`.
6. **Pesan Galat Netral**: Login gagal selalu mengembalikan `"Email atau kata sandi salah."` baik saat validasi Zod gagal maupun saat kredensial tidak cocok, sehingga mencegah enumerasi email terdaftar.

---

## 2. Matriks Hak Akses (RBAC) dan Kontrol Kepemilikan

Kebijakan otorisasi mengikuti prinsip *deny by default* dan *least privilege* pada `lib/otorisasi.ts`.

### 2.1 Matriks Izin `resource:aksi` × Peran

| Aksi / Izin (`resource:aksi`) | Tamu | `PENGGUNA` | `ADMIN` | Penegakan di Server |
| :--- | :---: | :---: | :---: | :--- |
| Melihat katalog publik (`/katalog`, `GET /api/v1/item`, `GET /api/v1/item/{id}`, `GET /api/v1/item/{id}/ulasan`) | Ya | Ya | Ya | Data publik; `serialisasiItem` menghapus `pemilikId` dari respons API |
| Melihat cuaca sekitar (`/katalog`, `GET /api/v1/cuaca`) | Ya | Ya | Ya | Server-side fetch ke Open-Meteo (`server-only`, timeout 3s, fallback `503`) |
| Membuat item baru (`item:buat`) | Tidak (`401`) | Ya | Ya | `POST /api/v1/item`, `buatItem`, `tambahItem`; `pemilikId` selalu dari `p.id` sesi |
| Mengubah / menghapus item milik sendiri | Tidak (`401`) | Ya | Ya | `PATCH`/`DELETE /api/v1/item/{id}`, `ubahItem`, `hapusItem` dengan `cakupanItem(p)` |
| Mengubah / menghapus item milik pengguna lain (`item:kelola-semua`) | Tidak (`401`) | Tidak (`404`) | Ya | Kueri menyertakan `{ id, ...cakupanItem(p) }` agar keberadaan ID tidak bocor |
| Melihat daftar pengguna (`pengguna:lihat`) | Tidak (`401`) | Tidak (`403`) | Ya | `GET /api/v1/pengguna` mengembalikan DTO minimal `{ id, name, email, role }` |
| Mengubah peran pengguna (`pengguna:ubah-peran`) | Tidak (`401`) | Tidak (`403`) | Ya | Khusus `ADMIN` (promosi awal via skrip server `prisma/jadikan-admin.ts`) |
| Menulis ulasan produk (`tambahUlasan`) | Tidak (ditolak) | Ya | Ya | Server Action `tambahUlasan` memeriksa `ambilSesi()` dan `skemaId` |
| Menghapus ulasan (`hapusUlasan` / `item:kelola-semua`) | Tidak (ditolak) | Tidak (ditolak) | Ya | Server Action `hapusUlasan` memeriksa `ambilSesi()`, `boleh(p, "item:kelola-semua")`, dan `skemaId` |

### 2.2 Penegakan Kepemilikan Data (`cakupanItem(p)`)

- Model `Item` memiliki kolom `pemilikId` (`String?`, relasi ke `User.id`, `onDelete: Cascade`, `@@index([pemilikId])`). Item lama dari Milestone 2 (`pemilikId = null`) hanya dapat dikelola oleh `ADMIN`.
- Fungsi `cakupanItem(p)` di `lib/otorisasi.ts` mengembalikan `{}` untuk `ADMIN` (`item:kelola-semua`) dan `{ pemilikId: p.id }` untuk `PENGGUNA`.
- Pada `DELETE /api/v1/item/{id}`, pemeriksaan `findFirst({ where: { id, ...cakupanItem(p) } })` dijalankan **sebelum** pengecekan relasi `ulasan` (`409 Conflict`), sehingga akses IDOR ke item berulasan milik pengguna lain tetap menghasilkan `404 Not Found`.
- Pada Server Action `hapusItem` (`app/katalog/actions.ts`), penghapusan ulasan dan item dijalankan dalam `prisma.$transaction` dengan filter relasional `item: { id, ...cakupanItem(p) }`.

### 2.3 Peran `proxy.ts` vs Verifikasi Server

- `proxy.ts` hanya melakukan pengalihan optimistik berbasis keberadaan cookie (`getSessionCookie(request)`) untuk `/dasbor/:path*` dan `/admin/:path*` (mitigasi UX tanpa kueri database).
- Pengamanan sebenarnya selalu berada di **DAL** (`lib/dal.ts` → `ambilSesi()` / `sesiWajib()`), **Route Handlers**, dan **Server Actions**.

---

## 3. Konfigurasi Keamanan Layanan dan Pengelolaan Rahasia

- **Environment Variables & `.gitignore`**: Seluruh berkas `.env*` diabaikan Git (kecuali `.env.example` yang hanya memuat nama variabel kosong: `DATABASE_URL`, `CUACA_API_URL`, `CUACA_API_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AGROMARKET_MASTER_KEY`, dan variabel demo). Tidak ada kredensial, token, atau kunci rahasia hardcoded di repositori.
- **Isolasi Kode Server**: Modul sensitif (`lib/prisma.ts`, `lib/dal.ts`, `lib/layanan/item.ts`, `lib/eksternal/cuaca.ts`, `lib/sesi.ts`) memakai `import "server-only"` agar gagal di-build bila terimpor ke Client Component.
- **Header Keamanan HTTP (`next.config.ts`)**:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `X-DNS-Prefetch-Control: off`
- **Hardening Container & VM (dari `sec-0.2`)**: Non-root user (`UID 10001`), `cap_drop: ALL`, read-only root filesystem pada `Dockerfile`/`docker-compose.yml`, Trivy 0 CRITICAL (`image-scan-after.txt`), SBOM CycloneDX (`sbom.cdx.json`), dan Lynis 78/100 (`lynis-after.txt`).

---

## 4. Pemetaan Risiko OWASP Top 10:2025 dan Kontrol Mitigasi

Daftar berikut memetakan **7 kategori OWASP Top 10:2025** yang paling relevan dengan **AgroMarket**:

| Kode OWASP Top 10:2025 | Ancaman Spesifik AgroMarket | Kontrol Mitigasi & Alasan Pemilihan | Bukti Implementasi |
| :--- | :--- | :--- | :--- |
| **A01:2025 – Broken Access Control** *(termasuk SSRF)* | Pengguna lain menghapus/mengubah item milik penjual lain (IDOR), `PENGGUNA` mengakses daftar pengguna (`GET /api/v1/pengguna`), bypass `proxy.ts` dengan cookie palsu, atau SSRF melalui URL API eksternal. | RBAC *deny by default* (`IZIN`), `cakupanItem(p)` pada setiap kueri mutasi dengan status `404` (mencegah *object enumeration*), verifikasi sesi ulang di DAL, dan URL layanan cuaca hanya dibaca dari `process.env.CUACA_API_URL` di sisi server. | `lib/otorisasi.ts`, `lib/dal.ts`, `app/api/v1/item/[id]/route.ts`, `app/api/v1/pengguna/route.ts`, `app/dasbor/actions.ts`, `app/katalog/actions.ts`, `lib/eksternal/cuaca.ts` |
| **A02:2025 – Security Misconfiguration** | Kebocoran kunci rahasia/env di GitHub, MIME-sniffing/clickjacking akibat tidak adanya security headers, atau eksekusi container sebagai `root`. | Seluruh `.env*` di-gitignore dengan template `.env.example` kosong; penambahan header keamanan HTTP di `next.config.ts`; DTO publik `serialisasiItem` menyembunyikan `pemilikId`; hardening container non-root dari `sec-0.2`. | `.gitignore`, `.env.example`, `next.config.ts`, `lib/api/item-mapper.ts`, `Dockerfile`, `docker-compose.yml` |
| **A04:2025 – Cryptographic Failures** | Penyimpanan kata sandi dengan hash cepat/plaintext, kebocoran data pribadi pemesan atau pemalsuan izin edar pupuk/pestisida, dan *key reuse*. | Better Auth memakai **scrypt** dengan salt unik per pengguna; cookie sesi `HttpOnly`/`SameSite=Lax`/`Secure` (prod); modul `lib/agroCrypto.ts` menyediakan **AEAD AES-256-GCM + AAD**, **HKDF (RFC 5869)**, dan **HMAC-SHA256** dengan master key di env. | `lib/auth.ts`, `lib/agroCrypto.ts`, `KEPUTUSAN.md`, `test/crypto.test.mjs` |
| **A05:2025 – Injection** | SQL Injection pada parameter pencarian/ID katalog, input JSON/FormData tidak valid, atau XSS melalui judul/ulasan produk. | Seluruh kueri memakai **Prisma ORM** (*parameterized queries*); validasi ketat **Zod** (`skemaItem`, `skemaItemBaru`, `skemaItemUbah`, `skemaKueriItem`, `skemaId`, `skemaUlasan`) di setiap pintu masuk API & Server Action; React JSX melakukan *output escaping* otomatis. | `lib/skema.ts`, `lib/api/problem.ts`, `app/api/v1/item/route.ts`, `app/katalog/actions.ts`, `app/katalog/ulasan-actions.ts` |
| **A07:2025 – Authentication Failures** | Brute-force kata sandi lemah, enumerasi akun terdaftar melalui pesan login berbeda, atau sesi lama tetap aktif setelah logout. | Kebijakan panjang kata sandi `8–128` karakter, pesan login netral `"Email atau kata sandi salah."`, *database-backed session* sehingga pencabutan sesi pada `signOut` berlaku instan, dan penolakan cookie sesi palsu di `sesiWajib()`. | `lib/auth.ts`, `app/(auth)/actions.ts`, `lib/dal.ts`, `proxy.ts` |
| **A08:2025 – Software or Data Integrity Failures** | Injeksi `role: "ADMIN"` atau pemalsuan `pemilikId` dari request klien, penghapusan induk yang merusak riwayat ulasan, atau modifikasi data izin edar. | `role` terkunci `input: false` & disaring Zod; `pemilikId` selalu dari sesi server (`p.id`); constraint `onDelete: Restrict` & `@@unique([itemId, nama])` pada `Ulasan`; operasi hapus atomik dengan `prisma.$transaction`; verifikasi HMAC-SHA256 untuk nomor izin edar. | `lib/auth.ts`, `prisma/schema.prisma`, `app/katalog/actions.ts`, `lib/agroCrypto.ts` |
| **A10:2025 – Mishandling of Exceptional Conditions** | Kebocoran stack trace/skema DB saat galat, aplikasi macet saat API Open-Meteo timeout/503/berubah format, atau kegagalan dekripsi yang meloloskan plaintext rusak. | Format galat terstandar **Problem Details (RFC 9457)** (`application/problem+json`) tanpa stack trace; `error.tsx` hanya menampilkan `digest`; `ambilCuaca()` memakai `AbortSignal.timeout(3000)`, cek `res.ok`, validasi Zod, dan fallback `null` → `503`; AEAD *fail-closed* saat tag/AAD tidak cocok. | `lib/api/problem.ts`, `app/katalog/error.tsx`, `lib/eksternal/cuaca.ts`, `app/api/v1/cuaca/route.ts`, `components/KartuCuaca.tsx`, `lib/agroCrypto.ts` |

---

## 5. Laporan Pengujian Keamanan (Data Sintetis)

Seluruh pengujian dijalankan terhadap basis data uji terisolasi **`produk_test`** dengan data sintetis (`uji-a@contoh.test`, `uji-b@contoh.test`, `uji-admin@contoh.test`) dan URL layanan eksternal tiruan/mock (tidak menggunakan data pribadi nyata).

### 5.1 Ringkasan Eksekusi Pengujian Otomatis

| Perintah Uji | Cakupan | Hasil Aktual | Status |
| :--- | :--- | :--- | :---: |
| `npm run test:run` | **7 berkas / 41 tes Vitest** (seluruh endpoint API `/api/v1/item`, `/api/v1/item/[id]`, `/api/v1/item/[id]/ulasan`, `/api/v1/cuaca`, `/api/v1/pengguna`, Server Action `hapusItem`, dan layanan eksternal `ambilCuaca`) | `Test Files 7 passed (7)`, `Tests 41 passed (41)` (`5.09s`) | **LULUS** |
| `npm run test:legacy` | **8 tes AEAD/HKDF/HMAC/Scrypt** (`test/crypto.test.mjs`) + **27 tes RBAC/IDOR/Scrypt** (`test/access-control.test.mjs`) | `8/8 pass` + `27/27 pass` | **LULUS** |
| `npx tsc --noEmit` | Pemeriksaan tipe TypeScript menyeluruh | `0` galat | **LULUS** |
| `npx eslint <berkas diubah>` | Pemeriksaan kualitas dan aturan lint pada berkas yang diubah | `0` galat, `0` peringatan | **LULUS** |
| `npm run build` | Build produksi Next.js 16 (Turbopack + Cache Components) | `exit code 0` | **LULUS** |

### 5.2 Matriks Skenario Pengujian Keamanan

| ID | Kategori | Skenario Pengujian | Hasil yang Diharapkan | Hasil Aktual | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **SEC-01** | Tanpa Sesi | `POST /api/v1/item` tanpa sesi (`ambilSesi = null`) | `401 Unauthorized` (`application/problem+json`), tanpa field sensitif | `401`, tanpa `password`/`pemilikId`/`stack` | **LULUS** |
| **SEC-02** | Tanpa Sesi | `PATCH /api/v1/item/{id}` tanpa sesi | `401 Unauthorized` (`application/problem+json`), tanpa field sensitif | `401`, tanpa kebocoran data | **LULUS** |
| **SEC-03** | Tanpa Sesi | `DELETE /api/v1/item/{id}` tanpa sesi | `401 Unauthorized` (`application/problem+json`), tanpa field sensitif | `401`, tanpa kebocoran data | **LULUS** |
| **SEC-04** | Tanpa Sesi | `GET /api/v1/pengguna` tanpa sesi | `401 Unauthorized` (`application/problem+json`), tanpa field sensitif | `401`, tanpa kebocoran data | **LULUS** |
| **SEC-05** | Tanpa Sesi | Server Action `hapusItem` dipanggil langsung tanpa sesi | Pesan `"Silakan masuk terlebih dahulu."`, item tetap ada (`1`) | Sesuai (`sisa = 1`) | **LULUS** |
| **SEC-06** | Peran Tidak Sesuai | `GET /api/v1/pengguna` oleh `PENGGUNA` (`uji-a`) | `403 Forbidden` (`application/problem+json`), tanpa kebocoran | `403`, tanpa kebocoran data | **LULUS** |
| **SEC-07** | Peran Berwenang | `GET /api/v1/pengguna` oleh `ADMIN` (`uji-admin`) | `200 OK` (DTO minimal `id`, `name`, `email`, `role`) | `200 OK` | **LULUS** |
| **SEC-08** | IDOR / Objek Pengguna Lain | `PATCH /api/v1/item/{id}` milik `A` oleh `PENGGUNA B` | `404 Not Found` (`application/problem+json`), tanpa kebocoran | `404`, tanpa kebocoran data | **LULUS** |
| **SEC-09** | IDOR / Objek Pengguna Lain | `DELETE /api/v1/item/{id}` milik `A` oleh `PENGGUNA B` | `404 Not Found` (`application/problem+json`), tanpa kebocoran | `404`, tanpa kebocoran data | **LULUS** |
| **SEC-10** | IDOR / Objek Pengguna Lain | Server Action `hapusItem` terhadap item milik `A` oleh `PENGGUNA B` | Pesan `"Item tidak ditemukan."`, item tetap ada (`1`) | Sesuai (`sisa = 1`) | **LULUS** |
| **SEC-11** | Pemilik / Admin | `PATCH` dan `DELETE /api/v1/item/{id}` oleh pemilik (`A`) & `ADMIN` | `PATCH` → `200`, `DELETE` → `204` | `200` / `204` | **LULUS** |
| **SEC-12** | Data Exposure | `GET /api/v1/item` & `GET /api/v1/item/{id}` oleh publik | Tidak menyertakan field internal `pemilikId` | `pemilikId` tidak ada di JSON | **LULUS** |
| **SEC-13** | Injeksi Peran | `POST /api/auth/sign-up/email` menyertakan `"role":"ADMIN"` | Ditolak atau tersimpan sebagai `"PENGGUNA"` | Tersimpan `"role":"PENGGUNA"` | **LULUS** |
| **SEC-14** | Cookie Palsu | `GET /dasbor` dengan `Cookie: better-auth.session_token=palsu` | Ditolak oleh `sesiWajib()` di DAL, dialihkan ke `/masuk` | `NEXT_REDIRECT` ke `/masuk`, tanpa data | **LULUS** |
| **SEC-15** | Penanganan Galat RFC 9457 | `GET /api/v1/item?batas=500`, `POST` JSON rusak/kosong/duplikat, `GET /api/v1/item/abc`, `GET /api/v1/item/999999/ulasan` | Status `400`/`404`/`409`/`422` dengan `application/problem+json` | Seluruhnya lulus tanpa stack trace | **LULUS** |
| **SEC-16** | Kegagalan Layanan Eksternal | `ambilCuaca()` saat status `503`, skema berubah, atau `TimeoutError` | Mengembalikan `null`, dan `GET /api/v1/cuaca` merespons `503` Problem Details | Lulus (6/6 tes cuaca) | **LULUS** |

*Catatan: Bukti uji `curl` manual (`401`, `403`, `200`, atribut cookie `HttpOnly`, uji cookie palsu `proxy.ts`, uji injeksi `role=ADMIN`) serta uji regresi IDOR terdokumentasi lengkap pada [docs/praktikum/modul-10.md](praktikum/modul-10.md).*

---

## 6. Keterbatasan Implementasi dan Risiko Residual (Menuju Final Project)

Beberapa keterbatasan keamanan yang diketahui pada rilis `v0.3` dicatat sebagai risiko residual untuk ditangani pada **Final Project**:

1. **Belum Ada *Rate Limiting* Aplikasi**: Endpoint autentikasi (`/api/auth/*`) dan API publik (`/api/v1/*`) belum menerapkan pembatasan laju (*rate limiting*) berbasis Redis/sliding window di level aplikasi. Risiko *credential stuffing* dan *CPU exhaustion* pada `scrypt` masih berstatus residual **Sedang**.
2. **Belum Ada Verifikasi Email, Reset Kata Sandi, & MFA**: Pendaftaran belum mewajibkan verifikasi kepemilikan email (`emailVerified` default `false`), belum ada alur reset kata sandi berbasis token berwaktu, dan belum mendukung 2FA/MFA untuk akun `ADMIN`.
3. **Konfigurasi Domain & CSP Produksi Belum Diterapkan**: `trustedOrigins` Better Auth, header `Strict-Transport-Security` (HSTS), serta `Content-Security-Policy` (CSP) ketat berbasis *nonce* perlu diaktifkan saat deployment HTTPS pada Final Project.
4. **Integrasi End-to-End Kriptografi pada Alur Pesanan (`/order`)**: Modul AEAD AES-256-GCM/HKDF/HMAC (`lib/agroCrypto.ts`) telah teruji secara terisolasi (`8/8`), tetapi alur penyimpanan pesanan ke tabel PostgreSQL belum sepenuhnya mengintegrasikan enkripsi kolom PII at-rest.
5. **Audit Logging Persisten & Alerting (A09:2025)**: Peristiwa keamanan (login gagal berulang, penolakan `401`/`403`, perubahan peran admin) saat ini baru dicatat ke `console.error` dan belum dikirim ke tabel audit *append-only* atau layanan monitoring terpusat.
6. **Item Lama dengan `pemilikId = null`**: Item hasil seed awal Modul 6 bersifat tidak bertuan (`pemilikId = null`) sehingga hanya bisa dikelola oleh `ADMIN` hingga dilakukan migrasi kepemilikan data resmi.

---

## 7. Tindak Lanjut Audit Dependensi (Modul 12)

Hasil `npm audit --omit=dev --audit-level=high` tersimpan pada [docs/bukti/audit-modul-12.txt](bukti/audit-modul-12.txt) dengan kode keluar **`1`** (`7 vulnerabilities`: `1 moderate`, `4 high`, `2 critical`). `npm audit fix --force` **tidak** dijalankan untuk menghindari kenaikan versi mayor yang berisiko merusak kompatibilitas.

| Paket | Keparahan | Sumber Rantai Dependensi | Mitigasi Saat Ini & Alasan Belum Dinaikkan |
| :--- | :---: | :--- | :--- |
| **`next`** (`16.0.0–16.4.4`, terpasang `16.4.0`) | **Critical** | Dependensi langsung aplikasi | Perbaikan memerlukan `next@16.5.3` (di luar rentang terpin `"16.4.0"`). Mitigasi sementara: tidak ada endpoint Image Optimization SVG yang dipakai pengguna, tidak ada argumen biner pada fungsi `"use cache"`, serta validasi/otorisasi server aktif di DAL. Dijadwalkan pembaruan teruji pada cabang terpisah atau PR Dependabot. |
| **`cross-spawn`** (`7.0.0–7.1.0`, terpasang `7.0.6`) | **Critical** | `@prisma/client → prisma → @prisma/dev → foreground-child → cross-spawn` | Dependensi transitif alat CLI Prisma (tidak dipanggil dari *request handler* aplikasi). Dapat diperbarui lewat `npm audit fix` non-mayor atau pembaruan Prisma. |
| **`effect`** (`<=3.22.0`) & **`mysql2`** (`<=3.24.6`) | **High** | `@prisma/client → prisma → @prisma/config` / `prisma` | Perbaikan memerlukan kenaikan **versi mayor** `prisma@8.0.1` (melanggar aturan kompatibilitas tanpa persetujuan eksplisit). Proyek ini memakai PostgreSQL (`@prisma/adapter-pg`), bukan MySQL, sehingga risiko `mysql2` tidak aktif pada jalur runtime produksi. |
| **`semver`** (`7.0.0–7.8.5`, terpasang `7.8.5`) | **Moderate** | `next → sharp → semver` | Di bawah ambang `high`; akan ikut tertangani saat pembaruan dependensi minor melalui PR Dependabot mingguan (`.github/dependabot.yml`). |

Pemantauan pembaruan dependensi otomatis diaktifkan melalui `.github/dependabot.yml` (`package-ecosystem: "npm"`, `directory: "/"`, `interval: "weekly"`, `open-pull-requests-limit: 5`).
