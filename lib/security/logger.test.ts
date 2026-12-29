import { afterEach, describe, expect, it, vi } from "vitest";
import { catatKejadian, logSecurityEvent } from "./logger";

vi.mock("server-only", () => ({}));

describe("lib/security/logger.ts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logSecurityEvent menyensor kunci sensitif otomatis", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    logSecurityEvent({
      event: "uji_sensor",
      severity: "INFO",
      details: {
        user: "ani",
        password: "rahasia-tidak-boleh-tampil",
        sessionToken: "tok-123",
      },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(String(spy.mock.calls[0][0]));
    expect(parsed.details).toEqual({
      user: "ani",
      password: "[REDACTED]",
      sessionToken: "[REDACTED]",
    });
  });

  it("catatKejadian menandai akses_ditolak sebagai MEDIUM dengan status 404", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    catatKejadian("akses_ditolak", {
      userId: "u-budi",
      itemId: 9002,
      rute: "PATCH /api/v1/item/[id]",
      kosong: undefined,
    });
    const parsed = JSON.parse(String(spy.mock.calls[0][0]));
    expect(parsed.severity).toBe("MEDIUM");
    expect(parsed.status).toBe(404);
    expect(parsed.actor).toBe("u-budi");
    expect(parsed.target).toBe("item:9002");
  });
});
