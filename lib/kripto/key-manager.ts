import crypto from "node:crypto";
import {
  generateEd25519KeyPair,
  signCertificate,
  verifyCertificate,
  type SertifikatProduk,
  type SertifikatTertanda,
} from "./asimetris";

/**
 * Manajemen Siklus Hidup Kunci & Amplop Pesanan Terenkripsi — AgroMarket (v0.3)
 *
 * Fitur Kriptografi (Bagian B):
 * 1. Pembangkitan (Generation): Ed25519 keypair & kunci simetris AES-256-GCM ber-`kid`
 * 2. Penyimpanan (Storage): pemisahan registry metadata publik vs material rahasia
 * 3. Rotasi (Rotation): kunci baru menjadi `ACTIVE`, kunci lama menjadi `VERIFY_ONLY`
 *    sehingga arsip pesanan/sertifikat lama tetap dapat dibaca/diverifikasi tanpa downtime
 * 4. Pencabutan (Revocation): kunci kompromi ditandai `REVOKED` dan ditolak (fail-closed)
 */

export type KeyStatus = "ACTIVE" | "VERIFY_ONLY" | "REVOKED";

export type AsymmetricKeyMetadata = {
  kid: string;
  algorithm: "Ed25519";
  status: KeyStatus;
  publicKeyPem: string;
  createdAt: string;
  rotatedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
};

export type SymmetricKeyMetadata = {
  kid: string;
  algorithm: "aes-256-gcm";
  status: KeyStatus;
  createdAt: string;
  rotatedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
};

export type OrderEnvelope = {
  kid: string;
  algorithm: "aes-256-gcm";
  ivHex: string;
  authTagHex: string;
  aad: string;
  ciphertextBase64: string;
};

export type HasilVerifikasiKunci = {
  valid: boolean;
  kid: string;
  statusKunci: KeyStatus | "UNKNOWN";
  alasan: string;
};

export class KeyRingManager {
  // Material rahasia hanya disimpan di memori runtime / env luar repo, tidak diekspor
  private signingKeys = new Map<
    string,
    { meta: AsymmetricKeyMetadata; privateKeyPem: string }
  >();
  private dataKeys = new Map<
    string,
    { meta: SymmetricKeyMetadata; keyBuffer: Buffer }
  >();
  private activeSigningKid: string | null = null;
  private activeDataKid: string | null = null;

  // --- Siklus Hidup Kunci Asimetris (Ed25519) ---

  generateAndActivateSigningKey(kid: string): AsymmetricKeyMetadata {
    if (this.signingKeys.has(kid)) {
      throw new Error(`Key ID "${kid}" sudah terdaftar.`);
    }
    const pair = generateEd25519KeyPair(kid);
    const now = new Date().toISOString();

    if (this.activeSigningKid) {
      const prev = this.signingKeys.get(this.activeSigningKid);
      if (prev && prev.meta.status === "ACTIVE") {
        prev.meta.status = "VERIFY_ONLY";
        prev.meta.rotatedAt = now;
      }
    }

    const meta: AsymmetricKeyMetadata = {
      kid: pair.kid,
      algorithm: "Ed25519",
      status: "ACTIVE",
      publicKeyPem: pair.publicKeyPem,
      createdAt: pair.createdAt,
      rotatedAt: null,
      revokedAt: null,
      revocationReason: null,
    };

    this.signingKeys.set(pair.kid, { meta, privateKeyPem: pair.privateKeyPem });
    this.activeSigningKid = pair.kid;
    return { ...meta };
  }

  rotateSigningKey(newKid: string): AsymmetricKeyMetadata {
    return this.generateAndActivateSigningKey(newKid);
  }

  revokeSigningKey(kid: string, reason: string): AsymmetricKeyMetadata {
    const entry = this.signingKeys.get(kid);
    if (!entry) {
      throw new Error(`Key ID "${kid}" tidak ditemukan.`);
    }
    entry.meta.status = "REVOKED";
    entry.meta.revokedAt = new Date().toISOString();
    entry.meta.revocationReason = reason || "Dicabut oleh administrator.";
    if (this.activeSigningKid === kid) {
      this.activeSigningKid = null;
    }
    return { ...entry.meta };
  }

  signWithActiveKey(payload: SertifikatProduk): SertifikatTertanda {
    if (!this.activeSigningKid) {
      throw new Error("Tidak ada kunci penandatangan ACTIVE (Fail-Closed).");
    }
    const entry = this.signingKeys.get(this.activeSigningKid);
    if (!entry || entry.meta.status !== "ACTIVE") {
      throw new Error("Kunci penandatangan aktif tidak valid (Fail-Closed).");
    }
    return signCertificate(payload, entry.privateKeyPem, entry.meta.kid);
  }

  verifyWithKeyRing(signed: SertifikatTertanda): HasilVerifikasiKunci {
    const entry = this.signingKeys.get(signed?.kid);
    if (!entry) {
      return {
        valid: false,
        kid: signed?.kid ?? "",
        statusKunci: "UNKNOWN",
        alasan: "Key ID penerbit tidak dikenal.",
      };
    }
    if (entry.meta.status === "REVOKED") {
      return {
        valid: false,
        kid: entry.meta.kid,
        statusKunci: "REVOKED",
        alasan: "Kunci penandatangan telah dicabut (Fail-Closed).",
      };
    }
    const ok = verifyCertificate(signed, entry.meta.publicKeyPem);
    return {
      valid: ok,
      kid: entry.meta.kid,
      statusKunci: entry.meta.status,
      alasan: ok
        ? "Sertifikat asli dan tanda tangan Ed25519 sah."
        : "Tanda tangan digital tidak valid atau isi sertifikat telah berubah.",
    };
  }

  // --- Siklus Hidup Kunci Simetris Data Pesanan (AES-256-GCM + HKDF) ---

  generateAndActivateDataKey(kid: string, masterKey?: Buffer): SymmetricKeyMetadata {
    if (this.dataKeys.has(kid)) {
      throw new Error(`Data Key ID "${kid}" sudah terdaftar.`);
    }
    const keyBuffer = masterKey
      ? Buffer.from(
          crypto.hkdfSync(
            "sha256",
            masterKey,
            Buffer.alloc(0),
            Buffer.from(`AgroMarket-Order-Envelope:${kid}`, "utf8"),
            32,
          ),
        )
      : crypto.randomBytes(32);

    if (keyBuffer.length !== 32) {
      throw new Error("Kunci data harus berukuran 32 byte (256-bit).");
    }

    const now = new Date().toISOString();
    if (this.activeDataKid) {
      const prev = this.dataKeys.get(this.activeDataKid);
      if (prev && prev.meta.status === "ACTIVE") {
        prev.meta.status = "VERIFY_ONLY";
        prev.meta.rotatedAt = now;
      }
    }

    const meta: SymmetricKeyMetadata = {
      kid,
      algorithm: "aes-256-gcm",
      status: "ACTIVE",
      createdAt: now,
      rotatedAt: null,
      revokedAt: null,
      revocationReason: null,
    };

    this.dataKeys.set(kid, { meta, keyBuffer });
    this.activeDataKid = kid;
    return { ...meta };
  }

  revokeDataKey(kid: string, reason: string): SymmetricKeyMetadata {
    const entry = this.dataKeys.get(kid);
    if (!entry) {
      throw new Error(`Data Key ID "${kid}" tidak ditemukan.`);
    }
    entry.meta.status = "REVOKED";
    entry.meta.revokedAt = new Date().toISOString();
    entry.meta.revocationReason = reason || "Dicabut oleh administrator.";
    entry.keyBuffer.fill(0); // zeroize memory buffer
    if (this.activeDataKid === kid) {
      this.activeDataKid = null;
    }
    return { ...entry.meta };
  }

  encryptOrderEnvelope(plaintextPII: string, aad: string): OrderEnvelope {
    if (!this.activeDataKid) {
      throw new Error("Tidak ada kunci enkripsi data ACTIVE (Fail-Closed).");
    }
    const entry = this.dataKeys.get(this.activeDataKid);
    if (!entry || entry.meta.status !== "ACTIVE") {
      throw new Error("Kunci enkripsi data tidak aktif (Fail-Closed).");
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", entry.keyBuffer, iv);
    cipher.setAAD(Buffer.from(aad, "utf8"));
    let ciphertext = cipher.update(plaintextPII, "utf8", "base64");
    ciphertext += cipher.final("base64");
    return {
      kid: entry.meta.kid,
      algorithm: "aes-256-gcm",
      ivHex: iv.toString("hex"),
      authTagHex: cipher.getAuthTag().toString("hex"),
      aad,
      ciphertextBase64: ciphertext,
    };
  }

  decryptOrderEnvelope(envelope: OrderEnvelope): string {
    const entry = this.dataKeys.get(envelope?.kid);
    if (!entry) {
      throw new Error("Dekripsi gagal: Key ID tidak dikenal (Fail-Closed).");
    }
    if (entry.meta.status === "REVOKED") {
      throw new Error("Dekripsi gagal: Kunci telah dicabut (Fail-Closed).");
    }
    try {
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        entry.keyBuffer,
        Buffer.from(envelope.ivHex, "hex"),
      );
      decipher.setAuthTag(Buffer.from(envelope.authTagHex, "hex"));
      decipher.setAAD(Buffer.from(envelope.aad, "utf8"));
      let plaintext = decipher.update(envelope.ciphertextBase64, "base64", "utf8");
      plaintext += decipher.final("utf8");
      return plaintext;
    } catch {
      throw new Error(
        "Dekripsi gagal: Integritas data, AAD, tag autentikasi, atau kunci tidak valid (Fail-Closed).",
      );
    }
  }

  /**
   * Ekspor hanya metadata publik (TANPA privateKeyPem atau keyBuffer).
   */
  exportPublicRegistry() {
    return {
      signingKeys: Array.from(this.signingKeys.values()).map((k) => ({ ...k.meta })),
      dataKeys: Array.from(this.dataKeys.values()).map((k) => ({ ...k.meta })),
    };
  }
}
