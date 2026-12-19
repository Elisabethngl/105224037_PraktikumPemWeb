# Dokumentasi Kriptografi Tugas 3 (`v0.3`) — Kunci Publik & Manajemen Kunci

- **Mata Kuliah**: Kriptografi (Pekan 13 — Sub-CPMK 4 & 5, Rubrik R3)
- **Produk**: **AgroMarket** (Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)
- **Mahasiswa / NIM**: Elisabeth Nainggolan / 105224037
- **Repository**: `https://github.com/Elisabethngl/105224037_PraktikumPemWeb`
- **Penanda Rilis**: `v0.3`

---

## Bagian A — Integrasi Kriptografi Kunci Publik (`Ed25519` — RFC 8032)

### 1. Kebutuhan dan Alur Utama Produk
Pada `v0.2`, integritas nomor izin edar Kementan memakai `HMAC-SHA256` (kunci simetris bersama), sehingga tidak memberikan *non-repudiation* karena pihak yang memverifikasi juga memegang kunci untuk membuat tanda tangan. Pada **`v0.3`**, AgroMarket mengintegrasikan **tanda tangan digital asimetris `Ed25519` (RFC 8032)** melalui pustaka resmi `node:crypto`:
- **Implementasi inti**: [lib/kripto/asimetris.ts](../lib/kripto/asimetris.ts)
- **Endpoint alur utama API**: `POST /api/v1/sertifikat/verifikasi` ([app/api/v1/sertifikat/verifikasi/route.ts](../app/api/v1/sertifikat/verifikasi/route.ts))
- **Kanonisasi deterministik**: `canonicalizeCertificate()` mengurutkan seluruh kunci JSON secara alfabetis sebelum `crypto.sign(null, ...)` / `crypto.verify(null, ...)` sehingga tanda tangan tidak rusak oleh perbedaan urutan properti JSON.

### 2. Tabel Peran Kunci dan Alur Data

| Nama Kunci | Algoritma / Ukuran | Pemilik / Pemegang | Lokasi Penyimpanan | Boleh Dipakai Untuk | Tidak Boleh Dipakai Untuk |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`Signing Private Key` (`Ed25519`)** | Ed25519 / PKCS#8 PEM | Distributor resmi / Regulator penerbit | **Di luar repo** (env / secret manager penerbit) | Menandatangani `SertifikatProduk` baru saat status `ACTIVE` | Dibagikan ke publik, dicatat di log, atau di-commit ke Git |
| **`Signing Public Key` (`Ed25519`)** | Ed25519 / SPKI PEM | Marketplace AgroMarket & Petani | Registry metadata publik (`exportPublicRegistry()`) | Memverifikasi tanda tangan `SertifikatTertanda` saat status `ACTIVE` atau `VERIFY_ONLY` | Menandatangani sertifikat baru |
| **`Master Key` (`AGROMARKET_MASTER_KEY`)** | 256-bit (32 byte) CSPRNG | Server backend AgroMarket | `.env.local` / secret manager (di-gitignore) | Menurunkan sub-kunci domain lewat **HKDF-SHA256** (`RFC 5869`) | Mengenkripsi data langsung tanpa derivasi domain |
| **`DEK Order Envelope` (`dek-v1`, `dek-v2`, ...)** | AES-256-GCM / 256-bit | Memori runtime server (`KeyRingManager`) | Diturunkan dari Master Key per `kid` (di-*zeroize* saat `REVOKED`) | Mengenkripsi amplop PII pesanan (`ACTIVE`) & mendekripsi arsip (`ACTIVE`/`VERIFY_ONLY`) | Dipakai ulang untuk tanda tangan atau diekspor keluar server |
| **`License HMAC Key`** | 256-bit (HKDF) | Server internal (`v0.2` kompatibilitas) | Diturunkan dari Master Key via HKDF | Kompatibilitas verifikasi internal cepat (`lib/agroCrypto.ts`) | Bukti hukum publik (*non-repudiation* eksternal) |

```mermaid
sequenceDiagram
    participant Penerbit as Distributor / Verifier Resmi
    participant API as POST /api/v1/sertifikat/verifikasi
    participant KM as KeyRingManager (AgroMarket)
    participant Petani as Petani / Katalog Publik

    Penerbit->>Penerbit: Kanonisasi JSON SertifikatProduk\n+ Sign dgn Private Key Ed25519 (ACTIVE)
    Penerbit-->>Petani: Kirim SertifikatTertanda (payload, kid, signatureBase64)
    Petani->>API: POST sertifikat + publicKeyPem (tanpa private key)
    API->>KM: Verifikasi status kid & verifyCertificate(Ed25519)
    alt Tanda tangan sah & kunci tidak REVOKED
        API-->>Petani: 200 OK { valid: true, algorithm: "Ed25519" }
    else Payload diubah / kunci palsu / signature rusak
        API-->>Petani: 422 Problem Details (Fail-Closed)
    end
```

---

## Bagian B — Fitur Kriptografi & Manajemen Siklus Hidup Kunci (`KeyRingManager`)

### 1. Kebutuhan Pengguna Produk
AgroMarket memerlukan perlindungan jangka panjang untuk **arsip data pesanan/PII petani** dan **keabsahan sertifikat produk** agar saat terjadi rotasi berkala atau indikasi kebocoran kunci, sistem tetap aman **tanpa downtime** dan **tanpa kehilangan arsip lama**.

### 2. Mekanisme Siklus Hidup Kunci ([lib/kripto/key-manager.ts](../lib/kripto/key-manager.ts))

1. **Pembangkitan (*Generation*)**:
   - `generateAndActivateSigningKey(kid)` membangkitkan pasangan kunci Ed25519 unik ber-`kid`.
   - `generateAndActivateDataKey(kid, masterKey)` menurunkan kunci AES-256-GCM 256-bit berbasis HKDF-SHA256 berlabel konteks `AgroMarket-Order-Envelope:${kid}` (atau CSPRNG 32 byte).
2. **Penyimpanan (*Storage*)**:
   - Tidak ada kunci privat atau kunci simetris yang disimpan di repositori maupun ikut terekspor oleh `exportPublicRegistry()`.
   - Registry hanya menyimpan metadata `{ kid, algorithm, status, publicKeyPem, createdAt, rotatedAt, revokedAt, revocationReason }`.
3. **Rotasi (*Rotation*)**:
   - Memanggil `rotateSigningKey("sig-v2")` atau `generateAndActivateDataKey("dek-v2")` secara otomatis menurunkan kunci sebelumnya dari **`ACTIVE`** menjadi **`VERIFY_ONLY`** (dengan stempel waktu `rotatedAt`).
   - Data/sertifikat **baru** memakai kunci `ACTIVE`, sedangkan arsip **lama** tetap dapat didekripsi/diverifikasi memakai kunci `VERIFY_ONLY` (*zero-downtime rotation*).
4. **Pencabutan (*Revocation*)**:
   - Memanggil `revokeSigningKey(kid, reason)` atau `revokeDataKey(kid, reason)` menetapkan status **`REVOKED`**, mencatat waktu & alasan pencabutan, dan melakukan **`keyBuffer.fill(0)`** (*zeroization*) untuk kunci data.
   - Setiap percobaan verifikasi sertifikat atau dekripsi amplop dengan kunci `REVOKED` langsung ditolak (**fail-closed**).

---

## Hasil Pengujian Otomatis (`npm run test:kripto`)

Seluruh **14 skenario uji** (8 skenario Bagian A + 6 skenario Bagian B) pada [tests/kripto/asimetris-dan-kunci.test.ts](../tests/kripto/asimetris-dan-kunci.test.ts) menggunakan kunci ephemeral runtime dan data sintetis:

```text
 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ✓ tests/kripto/asimetris-dan-kunci.test.ts (14 tests) 56ms

 Test Files  1 passed (1)
      Tests  14 passed (14)
```

| Bagian | Cakupan Uji | Jumlah Positif | Jumlah Negatif | Status |
| :---: | :--- | :---: | :---: | :---: |
| **A** | Pembangkitan Ed25519, tanda tangan & verifikasi, kanonisasi JSON, integrasi API `POST /api/v1/sertifikat/verifikasi`, *non-repudiation*, tamper izin (`422`), kunci publik palsu, signature rusak | `5` (`A-01`–`A-05`) | `3` (`A-06`–`A-08`) | **8/8 LULUS** |
| **B** | Rotasi kunci data ber-`kid`, rotasi kunci Ed25519 (`VERIFY_ONLY`), keamanan ekspor registry, pencabutan kunci Ed25519 (`REVOKED`), pencabutan & zeroize kunci data, `kid` tidak dikenal & tamper AAD | `3` (`B-01`–`B-03`) | `3` (`B-04`–`B-06`) | **6/6 LULUS** |
