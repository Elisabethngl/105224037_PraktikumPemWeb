import { describe, expect, it } from "vitest";
import { boleh, cakupanItem, type Izin, type Peran } from "./otorisasi";

describe("matriks akses boleh(pengguna, izin)", () => {
  it.each<[Peran, Izin, boolean]>([
    ["PENGGUNA", "item:buat", true],
    ["ADMIN", "item:buat", true],
    ["PENGGUNA", "item:kelola-semua", false],
    ["ADMIN", "item:kelola-semua", true],
    ["PENGGUNA", "pengguna:lihat", false],
    ["ADMIN", "pengguna:lihat", true],
    ["PENGGUNA", "pengguna:ubah-peran", false],
    ["ADMIN", "pengguna:ubah-peran", true],
  ])("peran %s untuk izin %s menghasilkan %s", (peran, izin, harapan) => {
    expect(boleh({ id: "u-uji", peran }, izin)).toBe(harapan);
  });
});

describe("cakupanItem(pengguna)", () => {
  it("PENGGUNA dibatasi pada pemilikId miliknya sendiri", () => {
    expect(cakupanItem({ id: "u-1", peran: "PENGGUNA" })).toEqual({
      pemilikId: "u-1",
    });
  });

  it("ADMIN mendapat cakupan kosong (seluruh item)", () => {
    expect(cakupanItem({ id: "u-admin", peran: "ADMIN" })).toEqual({});
  });
});
