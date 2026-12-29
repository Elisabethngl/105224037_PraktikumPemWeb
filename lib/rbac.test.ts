import { describe, expect, it } from "vitest";
import {
  evaluasiAkses,
  type Aksi,
  type KonteksAkses,
  type SumberDaya,
} from "./rbac";

describe("lib/rbac.ts — evaluasiAkses", () => {
  it.each<[string, SumberDaya, Aksi, KonteksAkses, boolean, number]>([
    ["katalog baca publik (tamu)", "katalog", "baca", { peran: "tamu" }, true, 200],
    ["katalog buat tamu ditolak 401", "katalog", "buat", { peran: "tamu" }, false, 401],
    ["katalog buat petani ditolak 403", "katalog", "buat", { peran: "petani" }, false, 403],
    ["katalog buat distributor belum verifikasi 403", "katalog", "buat", { peran: "distributor", distributorTerverifikasi: false }, false, 403],
    ["katalog buat distributor terverifikasi 201", "katalog", "buat", { peran: "distributor", distributorTerverifikasi: true }, true, 201],
    ["katalog buat pengawas 201", "katalog", "buat", { peran: "pengawas" }, true, 201],
    ["katalog ubah tamu 401", "katalog", "ubah", { peran: "tamu" }, false, 401],
    ["katalog ubah petani 403", "katalog", "ubah", { peran: "petani" }, false, 403],
    ["katalog ubah distributor lain (IDOR) 403", "katalog", "ubah", { peran: "distributor", idPengguna: "d1", idPemilikSumberDaya: "d2" }, false, 403],
    ["katalog ubah distributor sendiri 200", "katalog", "ubah", { peran: "distributor", idPengguna: "d1", idPemilikSumberDaya: "d1" }, true, 200],
    ["katalog hapus pengawas 200", "katalog", "hapus", { peran: "pengawas" }, true, 200],
    ["order buat tamu 401", "order", "buat", { peran: "tamu" }, false, 401],
    ["order buat petani 201", "order", "buat", { peran: "petani" }, true, 201],
    ["order buat distributor 403", "order", "buat", { peran: "distributor" }, false, 403],
    ["order buat pengawas 403", "order", "buat", { peran: "pengawas" }, false, 403],
    ["order baca tamu 401", "order", "baca", { peran: "tamu" }, false, 401],
    ["order baca petani lain (IDOR) 403", "order", "baca", { peran: "petani", idPengguna: "p1", idPemilikSumberDaya: "p2" }, false, 403],
    ["order baca petani sendiri 200", "order", "baca", { peran: "petani", idPengguna: "p1", idPemilikSumberDaya: "p1" }, true, 200],
    ["order baca distributor lain 403", "order", "baca", { peran: "distributor", idPengguna: "d1", idPemilikSumberDaya: "d2" }, false, 403],
    ["order baca distributor sendiri 200", "order", "baca", { peran: "distributor", idPengguna: "d1", idPemilikSumberDaya: "d1" }, true, 200],
    ["order baca pengawas 200", "order", "baca", { peran: "pengawas" }, true, 200],
    ["ulasan baca publik 200", "ulasan", "baca", { peran: "tamu" }, true, 200],
    ["ulasan buat tamu 401", "ulasan", "buat", { peran: "tamu" }, false, 401],
    ["ulasan buat petani 201", "ulasan", "buat", { peran: "petani" }, true, 201],
    ["ulasan buat distributor 403", "ulasan", "buat", { peran: "distributor" }, false, 403],
    ["ulasan buat pengawas 403", "ulasan", "buat", { peran: "pengawas" }, false, 403],
    ["izin_edar verifikasi tamu 401", "izin_edar", "verifikasi", { peran: "tamu" }, false, 401],
    ["izin_edar verifikasi petani 403", "izin_edar", "verifikasi", { peran: "petani" }, false, 403],
    ["izin_edar karantina distributor 403", "izin_edar", "karantina", { peran: "distributor" }, false, 403],
    ["izin_edar verifikasi pengawas 200", "izin_edar", "verifikasi", { peran: "pengawas" }, true, 200],
    ["audit_log tamu 401", "audit_log", "baca", { peran: "tamu" }, false, 401],
    ["audit_log petani 403", "audit_log", "baca", { peran: "petani" }, false, 403],
    ["audit_log pengawas 200", "audit_log", "baca", { peran: "pengawas" }, true, 200],
    ["default deny aksi tidak dikenal", "ulasan", "karantina", { peran: "pengawas" }, false, 403],
  ])("%s", (_nama, sumberDaya, aksi, konteks, diizinkan, kodeStatus) => {
    const hasil = evaluasiAkses(sumberDaya, aksi, konteks);
    expect(hasil.diizinkan).toBe(diizinkan);
    expect(hasil.kodeStatus).toBe(kodeStatus);
  });
});
