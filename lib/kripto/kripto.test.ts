// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  generateEd25519KeyPair,
  signCertificate,
  verifyCertificate,
  type SertifikatProduk,
} from "./asimetris";
import { KeyRingManager } from "./key-manager";

const cert: SertifikatProduk = {
  productId: "AGRO-UJI-1",
  namaProduk: "Pupuk Uji Ed25519",
  nomorIzinKementan: "RI. 01020120260001",
  penerbit: "AgroMarket Sintetis",
  dosisAman: "2 ml/liter air",
  diterbitkanPada: "2026-12-29T00:00:00Z",
};

describe("lib/kripto (Ed25519 & KeyRingManager)", () => {
  it("menandatangani, memverifikasi, dan menolak sertifikat termodifikasi", () => {
    const pair = generateEd25519KeyPair("kid-v1");
    const signed = signCertificate(cert, pair.privateKeyPem, pair.kid);
    expect(verifyCertificate(signed, pair.publicKeyPem)).toBe(true);
    expect(
      verifyCertificate(
        { ...signed, payload: { ...cert, nomorIzinKementan: "RI. PALSU" } },
        pair.publicKeyPem,
      ),
    ).toBe(false);
    expect(
      verifyCertificate({ ...signed, signatureBase64: "" }, pair.publicKeyPem),
    ).toBe(false);
  });

  it("KeyRingManager mengelola rotasi dan pencabutan kunci tanda tangan serta kunci data", () => {
    const km = new KeyRingManager();
    km.generateAndActivateSigningKey("sig-1");
    const c1 = km.signWithActiveKey(cert);
    km.rotateSigningKey("sig-2");
    const c2 = km.signWithActiveKey(cert);

    expect(km.verifyWithKeyRing(c1).statusKunci).toBe("VERIFY_ONLY");
    expect(km.verifyWithKeyRing(c2).statusKunci).toBe("ACTIVE");

    km.revokeSigningKey("sig-1", "uji pencabutan");
    expect(km.verifyWithKeyRing(c1).valid).toBe(false);
    expect(km.verifyWithKeyRing(c1).statusKunci).toBe("REVOKED");

    km.generateAndActivateDataKey("dek-1");
    const env1 = km.encryptOrderEnvelope("PII Sintetis 1", "order=1");
    km.generateAndActivateDataKey("dek-2");
    const env2 = km.encryptOrderEnvelope("PII Sintetis 2", "order=2");

    expect(km.decryptOrderEnvelope(env1)).toBe("PII Sintetis 1");
    expect(km.decryptOrderEnvelope(env2)).toBe("PII Sintetis 2");

    const pub = km.exportPublicRegistry();
    expect(pub.dataKeys.length).toBe(2);
    expect(JSON.stringify(pub)).not.toContain("PRIVATE KEY");

    km.revokeDataKey("dek-1", "rotasi darurat");
    expect(() => km.decryptOrderEnvelope(env1)).toThrow(/dicabut/i);
    expect(() => km.decryptOrderEnvelope({ ...env2, kid: "hilang" })).toThrow(
      /tidak dikenal/i,
    );
  });
});
