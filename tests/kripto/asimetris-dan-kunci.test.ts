import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import {
  generateEd25519KeyPair,
  signCertificate,
  verifyCertificate,
  type SertifikatProduk,
} from "@/lib/kripto/asimetris";
import { KeyRingManager } from "@/lib/kripto/key-manager";
import { POST as verifikasiSertifikatRoute } from "@/app/api/v1/sertifikat/verifikasi/route";

const contohSertifikat: SertifikatProduk = {
  productId: "AGRO-ITEM-101",
  namaProduk: "Fungisida Sintetis Uji Kementan",
  nomorIzinKementan: "RI. 01020120269999",
  penerbit: "Distributor Resmi AgroMarket (Sintetis)",
  dosisAman: "2 ml / liter air setiap 7 hari",
  diterbitkanPada: "2026-12-19T12:00:00Z",
};

describe("Bagian A — Kriptografi Kunci Publik Ed25519 (Alur Verifikasi Izin Edar)", () => {
  it("A-01 (Positif): membangkitkan pasangan kunci Ed25519 format PEM valid", () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    expect(pair.algorithm).toBe("Ed25519");
    expect(pair.publicKeyPem).toContain("BEGIN PUBLIC KEY");
    expect(pair.privateKeyPem).toContain("BEGIN PRIVATE KEY");
    expect(pair.kid).toBe("kementan-2026-v1");
  });

  it("A-02 (Positif): menandatangani dan memverifikasi sertifikat izin edar sah", () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    const signed = signCertificate(contohSertifikat, pair.privateKeyPem, pair.kid);
    expect(Buffer.from(signed.signatureBase64, "base64").length).toBe(64);
    expect(verifyCertificate(signed, pair.publicKeyPem)).toBe(true);
  });

  it("A-03 (Positif): verifikasi tetap sah walau urutan properti objek JSON diubah", () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    const signed = signCertificate(contohSertifikat, pair.privateKeyPem, pair.kid);
    const reorderedPayload = {
      diterbitkanPada: contohSertifikat.diterbitkanPada,
      penerbit: contohSertifikat.penerbit,
      nomorIzinKementan: contohSertifikat.nomorIzinKementan,
      productId: contohSertifikat.productId,
      dosisAman: contohSertifikat.dosisAman,
      namaProduk: contohSertifikat.namaProduk,
    };
    expect(verifyCertificate({ ...signed, payload: reorderedPayload }, pair.publicKeyPem)).toBe(true);
  });

  it("A-04 (Positif): endpoint POST /api/v1/sertifikat/verifikasi mengembalikan 200 OK untuk sertifikat sah", async () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    const signed = signCertificate(contohSertifikat, pair.privateKeyPem, pair.kid);
    const req = new Request("http://localhost:3000/api/v1/sertifikat/verifikasi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicKeyPem: pair.publicKeyPem,
        sertifikat: signed,
      }),
    });

    const res = await verifikasiSertifikatRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.valid).toBe(true);
    expect(body.algorithm).toBe("Ed25519");
    expect(body.nomorIzinKementan).toBe(contohSertifikat.nomorIzinKementan);
  });

  it("A-05 (Positif): dua produk berbeda menghasilkan tanda tangan berbeda (non-repudiation)", () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    const sig1 = signCertificate(contohSertifikat, pair.privateKeyPem, pair.kid);
    const sig2 = signCertificate(
      { ...contohSertifikat, productId: "AGRO-ITEM-202", namaProduk: "Pupuk NPK Uji Sintetis" },
      pair.privateKeyPem,
      pair.kid,
    );
    expect(sig1.signatureBase64).not.toBe(sig2.signatureBase64);
    expect(verifyCertificate(sig1, pair.publicKeyPem)).toBe(true);
    expect(verifyCertificate(sig2, pair.publicKeyPem)).toBe(true);
  });

  it("A-06 (Negatif): modifikasi 1 karakter nomor izin edar ditolak (API 422 Problem Details)", async () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    const signed = signCertificate(contohSertifikat, pair.privateKeyPem, pair.kid);
    const tampered = {
      ...signed,
      payload: { ...signed.payload, nomorIzinKementan: "RI. 01020120269998" },
    };

    expect(verifyCertificate(tampered, pair.publicKeyPem)).toBe(false);

    const res = await verifikasiSertifikatRoute(
      new Request("http://localhost:3000/api/v1/sertifikat/verifikasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKeyPem: pair.publicKeyPem,
          sertifikat: tampered,
        }),
      }),
    );
    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("A-07 (Negatif): verifikasi dengan kunci publik pihak lain (palsu) ditolak", () => {
    const pairAsli = generateEd25519KeyPair("kementan-asli");
    const pairPalsu = generateEd25519KeyPair("penyerang");
    const signed = signCertificate(contohSertifikat, pairAsli.privateKeyPem, pairAsli.kid);
    expect(verifyCertificate(signed, pairPalsu.publicKeyPem)).toBe(false);
  });

  it("A-08 (Negatif): tanda tangan rusak / panjang tidak valid ditolak fail-closed", () => {
    const pair = generateEd25519KeyPair("kementan-2026-v1");
    const signed = signCertificate(contohSertifikat, pair.privateKeyPem, pair.kid);
    expect(verifyCertificate({ ...signed, signatureBase64: "rusak!!!" }, pair.publicKeyPem)).toBe(false);
    expect(verifyCertificate({ ...signed, signatureBase64: "" }, pair.publicKeyPem)).toBe(false);
  });
});

describe("Bagian B — Manajemen Siklus Hidup Kunci & Amplop Pesanan Terenkripsi", () => {
  it("B-01 (Positif): rotasi kunci data — arsip kid-v1 tetap terbaca, data baru memakai kid-v2", () => {
    const km = new KeyRingManager();
    const masterKey = crypto.randomBytes(32);

    km.generateAndActivateDataKey("dek-v1", masterKey);
    const piiLama = "Petani Sintetis A | Blok Sawah 1";
    const envLama = km.encryptOrderEnvelope(piiLama, "orderId=ORD-001");
    expect(envLama.kid).toBe("dek-v1");

    const metaV2 = km.generateAndActivateDataKey("dek-v2", masterKey);
    expect(metaV2.status).toBe("ACTIVE");
    const piiBaru = "Petani Sintetis B | Blok Sawah 2";
    const envBaru = km.encryptOrderEnvelope(piiBaru, "orderId=ORD-002");
    expect(envBaru.kid).toBe("dek-v2");

    expect(km.decryptOrderEnvelope(envLama)).toBe(piiLama);
    expect(km.decryptOrderEnvelope(envBaru)).toBe(piiBaru);

    const reg = km.exportPublicRegistry();
    expect(reg.dataKeys.find((k) => k.kid === "dek-v1")?.status).toBe("VERIFY_ONLY");
    expect(reg.dataKeys.find((k) => k.kid === "dek-v2")?.status).toBe("ACTIVE");
  });

  it("B-02 (Positif): rotasi kunci Ed25519 — sertifikat lama VERIFY_ONLY tetap valid, sertifikat baru memakai kunci ACTIVE", () => {
    const km = new KeyRingManager();
    km.generateAndActivateSigningKey("sig-v1");
    const certLama = km.signWithActiveKey(contohSertifikat);
    expect(certLama.kid).toBe("sig-v1");

    km.rotateSigningKey("sig-v2");
    const certBaru = km.signWithActiveKey(contohSertifikat);
    expect(certBaru.kid).toBe("sig-v2");

    const hasilLama = km.verifyWithKeyRing(certLama);
    const hasilBaru = km.verifyWithKeyRing(certBaru);
    expect(hasilLama.valid).toBe(true);
    expect(hasilLama.statusKunci).toBe("VERIFY_ONLY");
    expect(hasilBaru.valid).toBe(true);
    expect(hasilBaru.statusKunci).toBe("ACTIVE");
  });

  it("B-03 (Positif): ekspor registry publik tidak pernah membocorkan privateKey atau keyBuffer", () => {
    const km = new KeyRingManager();
    km.generateAndActivateSigningKey("sig-v1");
    km.generateAndActivateDataKey("dek-v1");
    const json = JSON.stringify(km.exportPublicRegistry());
    expect(json).not.toContain("PRIVATE KEY");
    expect(json).not.toContain("privateKeyPem");
    expect(json).not.toContain("keyBuffer");
  });

  it("B-04 (Negatif): pencabutan kunci Ed25519 (REVOKED) langsung menolak sertifikat dari kunci tersebut", () => {
    const km = new KeyRingManager();
    km.generateAndActivateSigningKey("sig-kompromi");
    const cert = km.signWithActiveKey(contohSertifikat);

    km.revokeSigningKey("sig-kompromi", "Indikasi kebocoran kunci privat");
    const hasil = km.verifyWithKeyRing(cert);
    expect(hasil.valid).toBe(false);
    expect(hasil.statusKunci).toBe("REVOKED");
    expect(() => km.signWithActiveKey(contohSertifikat)).toThrow(/ACTIVE/);
  });

  it("B-05 (Negatif): pencabutan kunci data (REVOKED) menolak dekripsi amplop lama dan zeroize buffer", () => {
    const km = new KeyRingManager();
    km.generateAndActivateDataKey("dek-kompromi");
    const env = km.encryptOrderEnvelope("Data Sintetis Rahasia", "orderId=ORD-999");

    km.revokeDataKey("dek-kompromi", "Rotasi darurat pascainsiden");
    expect(() => km.decryptOrderEnvelope(env)).toThrow(/dicabut/i);
    expect(() => km.encryptOrderEnvelope("Data Baru", "orderId=ORD-1000")).toThrow(/ACTIVE/);
  });

  it("B-06 (Negatif): Key ID tidak dikenal atau manipulasi AAD ditolak tertutup", () => {
    const km = new KeyRingManager();
    km.generateAndActivateDataKey("dek-v1");
    const env = km.encryptOrderEnvelope("Data Sintetis Aman", "orderId=ORD-10");

    expect(() => km.decryptOrderEnvelope({ ...env, kid: "dek-tidak-ada" })).toThrow(/tidak dikenal/i);
    expect(() => km.decryptOrderEnvelope({ ...env, aad: "orderId=ORD-PALSU" })).toThrow(/Fail-Closed/i);
  });
});
