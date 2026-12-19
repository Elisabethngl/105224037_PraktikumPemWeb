# AgroMarket — Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Terpadu

Proyek aplikasi web terintegrasi untuk mata kuliah **Pengembangan Aplikasi Web**, **Kriptografi**, dan **Keamanan Siber**.

- **Nama Mahasiswa**: Elisabeth Nainggolan
- **NIM**: 105224037
- **Repository**: [105224037_PraktikumPemWeb](https://github.com/Elisabethngl/105224037_PraktikumPemWeb.git)
- **Versi Rilis / Tag Terbaru**: **`v0.3`** (Milestone 3 Pemweb & Tugas 3 Kriptografi) & **`sec-0.3`** (Tugas 3 Keamanan Siber)
- **Riwayat Tag**: `v0.1` → `sec-0.1` → `v0.2` → `sec-0.2` → **`v0.3`** → **`sec-0.3`**

---

## 1. Deskripsi Produk & Evolusi Versi

**AgroMarket** adalah ekosistem marketplace sarana produksi pertanian modern yang menghubungkan petani dengan distributor resmi pupuk, benih unggul, dan obat racun hama (pestisida/fungisida/herbisida) berizin edar resmi Kementerian Pertanian RI.

### Evolusi Fitur

| Milestone / Tag | Fokus Utama | Ringkasan Capaian |
| :---: | :--- | :--- |
| **`v0.1`** | Fondasi Frontend | 3 halaman utama (`/`, `/detail`, `/order`), 6 komponen reusable, validasi sisi klien, mock data. |
| **`v0.2`** | Server Logic, DB & Kriptografi | PostgreSQL 18 + Prisma ORM 7, relasi 1:N `Item`–`Ulasan` (`onDelete: Restrict`), Server Actions + Zod, transaksi atomik, AEAD AES-256-GCM + AAD, HKDF (RFC 5869), HMAC-SHA256, Scrypt KDF. |
| **`sec-0.2`** | Hardening & Kontrol Akses | RBAC awal & matriks uji 12+/12-, hardening VM Ubuntu (Lynis 78/100) & container Docker non-root (Trivy 0 CRITICAL), SBOM CycloneDX. |
| **`v0.3`** *(Saat ini)* | **RESTful API, Layanan Eksternal, Auth, RBAC & Pengujian Keamanan** | 8 operasi REST API (`/api/v1/*`) dengan error **RFC 9457**, integrasi **Open-Meteo** (`timeout`, Zod, fallback `503`/UI), Cache Components, spesifikasi **OpenAPI 3.1** (`docs/api/openapi.yaml`), **Better Auth 1.7.30** (`scrypt` + sesi DB + cookie `HttpOnly`), RBAC 2 peran (`PENGGUNA`/`ADMIN`), kontrol kepemilikan (`cakupanItem`), HTTP security headers, **41 tes Vitest lulus**, pemetaan **7 kategori OWASP Top 10:2025** (`docs/keamanan.md`). |

---

## 2. Arsitektur Aplikasi (`v0.3`)

```mermaid
flowchart LR
    Client["Browser / Klien API"] --> Proxy["proxy.ts\n(Pengalihan Optimistik Cookie)"]
    Proxy --> Pages["App Router Pages\n(/, /katalog, /katalog/[id], /dasbor, /masuk, /daftar, /order)"]
    Client --> API["Route Handlers\n(/api/v1/* & /api/auth/[...all])"]
    Pages --> Actions["Server Actions\n(app/katalog/*, app/dasbor/*, app/(auth)/*)"]
    Pages --> DAL["DAL & Otorisasi\n(lib/dal.ts, lib/otorisasi.ts)"]
    API --> DAL
    Actions --> DAL
    DAL --> Auth["Better Auth 1.7.30\n(scrypt + DB Session)"]
    API --> Zod["Validasi Zod & RFC 9457\n(lib/skema.ts, lib/api/problem.ts)"]
    Actions --> Zod
    DAL --> Prisma["Prisma ORM 7 + PostgreSQL 18\n(Item, Ulasan, User, Session, Account)"]
    API --> Prisma
    Pages --> Cuaca["Integrasi Eksternal\n(lib/eksternal/cuaca.ts → Open-Meteo)"]
    API --> Cuaca
```

### Tech Stack Utama

- **Framework**: Next.js `16.4.0` (App Router, Cache Components, Turbopack, Server Actions)
- **UI**: React `19.3.0`, Tailwind CSS v4, Lucide React
- **Basis Data & ORM**: PostgreSQL 18, Prisma ORM `7.10.1` (`@prisma/adapter-pg`, driver `pg`)
- **Autentikasi & Sesi**: Better Auth `1.7.30` (email/kata sandi dengan `scrypt`, sesi tersimpan di database)
- **Validasi**: Zod `4.6.7`
- **Pengujian Otomatis**: Vitest `5.1.2` + Node Test Runner (`test/crypto.test.mjs`, `test/access-control.test.mjs`)

---

## 3. RESTful API & Integrasi Layanan Eksternal (Bagian A)

Spesifikasi lengkap **OpenAPI 3.1.0** tersedia pada **[docs/api/openapi.yaml](docs/api/openapi.yaml)**. Seluruh respons kesalahan memakai standar **Problem Details (RFC 9457)** dengan `Content-Type: application/problem+json`.

### Daftar Endpoint (`/api/v1`)

| Metode | Endpoint | Akses | Deskripsi | Status Kode |
| :---: | :--- | :---: | :--- | :--- |
| `GET` | `/api/v1/item` | Publik | Daftar item berpaginasi & filter kategori (tanpa field internal `pemilikId`) | `200`, `400` |
| `POST` | `/api/v1/item` | `PENGGUNA` / `ADMIN` | Membuat item baru (`pemilikId` selalu dari sesi server) | `201`, `400`, `401`, `403`, `409`, `422` |
| `GET` | `/api/v1/item/{id}` | Publik | Detail satu item (DTO publik tanpa `pemilikId`) | `200`, `400`, `404` |
| `PATCH` | `/api/v1/item/{id}` | Pemilik / `ADMIN` | Mengubah sebagian field item (`404` jika milik pengguna lain) | `200`, `400`, `401`, `404`, `409`, `422` |
| `DELETE` | `/api/v1/item/{id}` | Pemilik / `ADMIN` | Menghapus item (`404` untuk IDOR; `409` jika item milik sendiri masih berulasan) | `204`, `400`, `401`, `404`, `409` |
| `GET` | `/api/v1/item/{id}/ulasan` | Publik | Daftar ulasan petani untuk satu item | `200`, `400`, `404` |
| `GET` | `/api/v1/cuaca` | Publik | Suhu udara terkini dari **Open-Meteo** (`Cache-Control: no-store`) | `200`, `503` |
| `GET` | `/api/v1/pengguna` | Khusus `ADMIN` | Daftar pengguna DTO minimal (`id`, `name`, `email`, `role`) | `200`, `401`, `403` |

### Integrasi Layanan Eksternal — Open-Meteo

- **Alur Produk**: Ditampilkan pada halaman `/katalog` melalui komponen `<KartuCuaca />` di dalam `<Suspense>` agar petani dapat memantau suhu lapangan terkini sebelum aplikasi semprot pupuk/pestisida, sekaligus tersedia melalui `GET /api/v1/cuaca`.
- **Ketahanan & Keamanan (`lib/eksternal/cuaca.ts`)**:
  - Terisolasi di server (`import "server-only"`), URL dibaca dari `process.env.CUACA_API_URL`.
  - Batas waktu `AbortSignal.timeout(3000)` (3 detik).
  - Validasi ketat respons JSON dengan Zod (`skemaOpenMeteo`).
  - **Indikator Loading & Fallback**: `app/katalog/loading.tsx`, `<Suspense fallback="Memuat suhu kampus…">`, `app/katalog/error.tsx` (hanya menampilkan `digest`), pesan ramah `role="status"` jika layanan cuaca gagal, dan `503 Service Unavailable` RFC 9457 pada API.
- **Bukti Pengujian Kondisi 200 & 503**: Tercatat lengkap pada [docs/praktikum/modul-09.md](docs/praktikum/modul-09.md) (`200 OK` dengan `{"suhuC":26.7,"waktu":"2026-12-10T19:15"}`, dan `503 Service Unavailable` `application/problem+json` saat endpoint `.invalid` tidak dapat dihubungi).

---

## 4. Autentikasi, Otorisasi & Keamanan Aplikasi (Bagian B)

Dokumentasi keamanan lengkap, matriks akses rinci, **pemetaan 7 kategori OWASP Top 10:2025**, laporan pengujian keamanan, keterbatasan, dan risiko residual tersedia pada **[docs/keamanan.md](docs/keamanan.md)**.

- **Autentikasi**: Better Auth `1.7.30` (`/masuk`, `/daftar`, `/api/auth/[...all]`), hashing `scrypt`, sesi di database PostgreSQL (`Max-Age=604800`), cookie `HttpOnly; SameSite=Lax; Path=/` (`Secure` di produksi).
- **Otorisasi RBAC (`lib/otorisasi.ts`)**: 2 peran (`PENGGUNA` dan `ADMIN`) dengan prinsip *deny by default*. Kolom `role` terkunci `input: false` pada Better Auth; promosi `ADMIN` hanya lewat skrip server `prisma/jadikan-admin.ts`.
- **Kontrol Kepemilikan (`cakupanItem`)**: `PENGGUNA` hanya dapat mengubah/menghapus item miliknya (`pemilikId === p.id`). Akses terhadap ID milik pengguna lain mengembalikan `404 Not Found` (bukan `403`) agar tidak membocorkan keberadaan objek.
- **DTO Publik & HTTP Security Headers**: `serialisasiItem` menyembunyikan `pemilikId` dari endpoint publik; `next.config.ts` menambahkan header `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, dan `X-DNS-Prefetch-Control`.

---

## 5. Konfigurasi Environment Variables

Salin `.env.example` menjadi `.env` (jangan pernah commit berkas `.env` berisi nilai rahasia):

```env
DATABASE_URL=
CUACA_API_URL=
CUACA_API_KEY=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
AGROMARKET_MASTER_KEY=
DEMO_EMAIL=
DEMO_HASH_SALT=
DEMO_PASSWORD_HASH=
```

Untuk pengujian otomatis Vitest, buat `.env.test` yang mengarah ke basis data terisolasi `produk_test` dan URL layanan eksternal non-aktif (mis. `https://api.open-meteo.invalid/v1/forecast`).

---

## 6. Petunjuk Menjalankan Aplikasi & Pengujian

```bash
# 1. Instalasi dependensi
npm install

# 2. Konfigurasi database & migrasi
npx prisma generate
npx prisma migrate deploy
npx prisma db seed

# 3. Menjalankan server pengembangan
npm run dev
# Akses http://localhost:3000

# 4. Menyiapkan akun ADMIN (opsional, dari sisi server)
npx tsx prisma/jadikan-admin.ts admin@contoh.test

# 5. Migrasi database pengujian (produk_test)
npm run db:test

# 6. Pengujian otomatis API, layanan eksternal & keamanan (Vitest)
npm run test:run

# 7. Pengujian kriptografi AEAD/HKDF/HMAC & kontrol akses legacy
npm run test:legacy

# 8. Validasi tipe, lint, dan build produksi
npx tsc --noEmit
npm run lint
npm run build
```

---

## 7. Ringkasan Hasil Pengujian Terbaru (`v0.3`)

| Rangkaian Uji | Hasil | Rincian |
| :--- | :---: | :--- |
| **Vitest (`npm run test:run`)** | **41 / 41 LULUS** | `tests/api/item.test.ts` (7), `tests/api/item-id.test.ts` (9), `tests/api/item-ulasan.test.ts` (4), `tests/api/akses-item.test.ts` (12), `tests/api/cuaca.test.ts` (2), `tests/aksi/hapus-item.test.ts` (3), `tests/eksternal/cuaca.test.ts` (4) |
| **Kriptografi AEAD (`test/crypto.test.mjs`)** | **8 / 8 LULUS** | AES-256-GCM + AAD, HKDF RFC 5869, HMAC-SHA256, Scrypt KDF + 4 uji *fail-closed* |
| **RBAC & Slow Hash (`test/access-control.test.mjs`)** | **27 / 27 LULUS** | 12 uji positif, 12 uji negatif/IDOR, 3 uji Scrypt KDF & batas input |
| **TypeScript (`npx tsc --noEmit`)** | **0 Galat** | Pemeriksaan tipe statis bersih |
| **Build Produksi (`npm run build`)** | **BERHASIL** | Next.js 16.4.0 Turbopack + Cache Components |

---

## 8. Peta Dokumentasi Repositori

- **Kontrak RESTful API (OpenAPI 3.1.0)**: [docs/api/openapi.yaml](docs/api/openapi.yaml)
- **Keamanan, OWASP Top 10:2025, Uji Keamanan & Risiko Residual**: [docs/keamanan.md](docs/keamanan.md)
- **Keputusan & Dokumentasi Kriptografi (`v0.2` & `v0.3`)**: [docs/kriptografi-v0.3.md](docs/kriptografi-v0.3.md) | [KEPUTUSAN.md](KEPUTUSAN.md) | [DEMONSTRASI.md](DEMONSTRASI.md) | [AI_LOG.md](AI_LOG.md) | Uji: `npm run test:kripto` (14/14 lulus)
- **Dokumen Teknis Praktikum**:
  - [Modul 6 — PostgreSQL & Prisma](docs/praktikum/modul-06.md)
  - [Modul 8 — Route Handlers & OpenAPI](docs/praktikum/modul-08.md)
  - [Modul 9 — Layanan Eksternal, Cache & Vitest](docs/praktikum/modul-09.md)
  - [Modul 10 — Better Auth, RBAC & Uji Akses](docs/praktikum/modul-10.md)
- **Artefak Keamanan Siber (`sec-0.2` & `sec-0.3`)**:
  - **Tugas 3 (`sec-0.3`)**: [Laporan Bagian A](security/laporan-bagian-a.md), [Laporan Bagian B](security/laporan-bagian-b.md), [Playbook Incident Response](security/incident-playbook.md), [Simulasi Insiden](security/incident-simulation.md), [Panduan Demo `sec-0.3`](security/demonstration-sec-0.3.md), [Nginx TLS Config](security/nginx/agromarket.conf), [UFW & NTP Script](security/ufw-segmentation.sh), [Backup/Restore Script](security/backup-restore.sh), [`.gitleaks.toml`](.gitleaks.toml)
  - **Tugas 1–2 (`sec-0.1` / `sec-0.2`)**: [threat-model.md](threat-model.md), [risk-register.md](risk-register.md), [security/access-tests.md](security/access-tests.md), [lynis-after.txt](lynis-after.txt), [image-scan-after.txt](image-scan-after.txt), [sbom.cdx.json](sbom.cdx.json)
