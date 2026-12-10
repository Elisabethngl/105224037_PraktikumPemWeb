# Catatan Bukti Pengujian Modul 9

## 1. Keluaran `curl` GET `/api/v1/cuaca`

### Kondisi 200 OK (`CUACA_API_URL=https://api.open-meteo.com/v1/forecast`)

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Thu, 10 Dec 2026 12:25:21 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":26.7,"waktu":"2026-12-10T19:15"}
```

### Kondisi 503 Service Unavailable (`CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast`)

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Thu, 10 Dec 2026 12:25:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat."}
```

Log server saat kondisi 503:
```text
cuaca: gagal TypeError
```

## 2. Keluaran `npm run test:run` (Setelah Semua Uji Lulus)

```text
> agromarket@0.1.0 test:run
> vitest run

 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ✓ tests/api/item.test.ts (6 tests) 485ms
 ✓ tests/api/item-id.test.ts (8 tests) 435ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 57ms
 ✓ tests/api/cuaca.test.ts (2 tests) 36ms

 Test Files  4 passed (4)
      Tests  20 passed (20)
   Duration  7.39s
```

Verifikasi isolasi basis data pengembangan (`produk`):
- Jumlah baris tabel `"Item"` sebelum uji: `7`
- Jumlah baris tabel `"Item"` sesudah uji: `7`

## 3. Bukti Uji Mutasi (422 -> 400 pada Validasi POST)

### Saat kode dirusak sementara (`app/api/v1/item/route.ts` mengembalikan 400):

```text
 ❯ tests/api/item.test.ts (6 tests | 2 failed) 419ms
   ❯ Route Handler /api/v1/item (6)
     ✓ GET mengembalikan 200 beserta satu data sintetis 354ms
     ✓ GET dengan parameter kueri tidak sah mengembalikan 400 Problem Details 11ms
     ✓ POST valid mengembalikan 201, header Location, dan memanggil revalidateTag 16ms
     ✓ POST gagal (JSON rusak) mengembalikan 400 tanpa memanggil revalidateTag 8ms
     × POST gagal (field wajib kosong) mengembalikan 422 tanpa memanggil revalidateTag 14ms
     × POST gagal (kategori di luar pilihan) mengembalikan 422 tanpa memanggil revalidateTag 14ms

 FAIL  tests/api/item.test.ts > Route Handler /api/v1/item > POST gagal (field wajib kosong) mengembalikan 422 tanpa memanggil revalidateTag
 FAIL  tests/api/item.test.ts > Route Handler /api/v1/item > POST gagal (kategori di luar pilihan) mengembalikan 422 tanpa memanggil revalidateTag
AssertionError: expected 400 to be 422 // Object.is equality

- Expected
+ Received

- 422
+ 400

 ❯ tests/api/item.test.ts:107:26

 Test Files  1 failed | 3 passed (4)
      Tests  2 failed | 18 passed (20)
```

### Setelah kode dikembalikan ke `galatValidasi(hasil.error)`:
Seluruh `4 test files (20 tests)` kembali lulus (`20 passed (20)`).

