// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  decryptAEAD,
  decryptCustomerData,
  deriveSubKey,
  encryptAEAD,
  encryptCustomerData,
  generateMaskedProof,
  generateSymmetricKey,
  hashPassword,
  signProductLicense,
  verifyPassword,
  verifyProductLicense,
} from "./agroCrypto";

describe("lib/agroCrypto.ts", () => {
  it("membangkitkan kunci 32 byte dan menurunkan sub-kunci HKDF unik per konteks", () => {
    const master = generateSymmetricKey();
    expect(master.length).toBe(32);

    const kOrder = deriveSubKey(master, "agromarket:order");
    const kLicense = deriveSubKey(master, "agromarket:license");
    expect(kOrder.length).toBe(32);
    expect(kOrder.equals(kLicense)).toBe(false);

    expect(() => deriveSubKey(Buffer.alloc(16), "x")).toThrow(/32 byte/);
    expect(() => deriveSubKey(master, "   ")).toThrow(/wajib diisi/);
  });

  it("encryptAEAD dan decryptAEAD menjaga kerahasiaan, integritas, dan AAD (fail-closed)", () => {
    const key = generateSymmetricKey();
    const otherKey = generateSymmetricKey();
    const env = encryptAEAD("Data Petani Sintetis", key, "orderId=1");
    expect(decryptAEAD(env, key)).toBe("Data Petani Sintetis");

    expect(() => decryptAEAD(env, otherKey)).toThrow(/Fail-Closed/);
    expect(() => decryptAEAD({ ...env, aad: "orderId=2" }, key)).toThrow(
      /Fail-Closed/,
    );
    expect(() => decryptAEAD({ ...env, iv: "00" }, key)).toThrow(/IV/);
    expect(() => decryptAEAD({ ...env, authTag: "00" }, key)).toThrow(/Auth Tag/);
    expect(() => encryptAEAD("   ", key)).toThrow(/Plaintext/);
    expect(() => encryptAEAD("abc", Buffer.alloc(8))).toThrow(/32 byte/);

    const legacy = encryptCustomerData("Nama Sintetis", key);
    expect(decryptCustomerData(legacy, key)).toBe("Nama Sintetis");
  });

  it("hashPassword, verifyPassword, dan generateMaskedProof memakai scrypt", () => {
    expect(() => hashPassword("123")).toThrow(/8 karakter/);
    expect(() => hashPassword("a".repeat(80))).toThrow(/batas aman/);

    const hashed = hashPassword("SandiSintetis123!");
    expect(hashed.algorithm).toBe("scrypt");
    expect(verifyPassword("SandiSintetis123!", hashed.salt, hashed.hash)).toBe(true);
    expect(verifyPassword("Salah!", hashed.salt, hashed.hash)).toBe(false);
    expect(verifyPassword("", hashed.salt, hashed.hash)).toBe(false);
    expect(verifyPassword("SandiSintetis123!", hashed.salt, "abcd")).toBe(false);

    const proof = generateMaskedProof("u-1", "PENGGUNA", hashed.salt, hashed.hash);
    expect(proof.formatKriptografis).toContain("$scrypt$");
    expect(proof.formatKriptografis).not.toContain(hashed.hash);
  });

  it("signProductLicense dan verifyProductLicense menggunakan HMAC-SHA256", () => {
    const sig = signProductLicense("RI.010201", "kunci-izin-uji");
    expect(verifyProductLicense("RI.010201", "kunci-izin-uji", sig)).toBe(true);
    expect(verifyProductLicense("RI.010202", "kunci-izin-uji", sig)).toBe(false);
    expect(verifyProductLicense("RI.010201", "kunci-izin-uji", "pendek")).toBe(false);
    expect(() => signProductLicense("", "k")).toThrow(/wajib diisi/);
  });
});
