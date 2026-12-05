import { describe, expect, it } from "vitest";
import { clearRecovery, describeRecoveryTime, formatClockTime, readRecovery, writeRecovery } from "./recovery";

describe("recovery", () => {
  const now = new Date(2026, 11, 4, 16, 30).getTime();

  it("describes when the copy was made relative to today", () => {
    expect(describeRecoveryTime(new Date(2026, 11, 4, 9, 5).getTime(), now))
      .toBe(`hoy a las ${formatClockTime(new Date(2026, 11, 4, 9, 5).getTime())}`);
    expect(describeRecoveryTime(new Date(2026, 11, 3, 23, 50).getTime(), now)).toMatch(/^ayer a las /);
    expect(describeRecoveryTime(new Date(2026, 10, 28, 12, 0).getTime(), now)).toMatch(/^el 28 de noviembre a las /);
  });

  it("formats the time with hours and minutes", () => {
    expect(formatClockTime(new Date(2026, 11, 4, 9, 5).getTime())).toMatch(/^0?9:05/);
  });

  it("does nothing when IndexedDB is not available", async () => {
    await expect(writeRecovery({ path: null, bytes: new ArrayBuffer(0), annotations: [], savedAt: now })).resolves.toBeUndefined();
    await expect(readRecovery()).resolves.toBeNull();
    await expect(clearRecovery()).resolves.toBeUndefined();
  });
});
