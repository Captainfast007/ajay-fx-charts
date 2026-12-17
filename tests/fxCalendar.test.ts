import { describe, expect, it } from "vitest";
import { forexDayOpen, forexWeekOpen } from "@/lib/fxCalendar";

describe("forex calendar", () => {
  it("opens the day at 17:00 New York and is 23h across the spring-forward", () => {
    const before = forexDayOpen(new Date("2026-03-08T20:00:00Z"));
    const after = forexDayOpen(new Date("2026-03-08T21:00:00Z"));
    expect(before.toISOString()).toBe("2026-03-07T22:00:00.000Z");
    expect(after.toISOString()).toBe("2026-03-08T21:00:00.000Z");
    expect(after.getTime() - before.getTime()).toBe(23 * 3600 * 1000);
  });

  it("is 25h across the fall-back", () => {
    const before = forexDayOpen(new Date("2026-11-01T21:30:00Z"));
    const after = forexDayOpen(new Date("2026-11-01T22:00:00Z"));
    expect(before.toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(after.toISOString()).toBe("2026-11-01T22:00:00.000Z");
    expect(after.getTime() - before.getTime()).toBe(25 * 3600 * 1000);
  });

  it("opens the week on Sunday 17:00 New York", () => {
    expect(forexWeekOpen(new Date("2026-12-14T15:00:00Z")).toISOString()).toBe("2026-12-13T22:00:00.000Z");
    expect(forexWeekOpen(new Date("2026-12-13T21:00:00Z")).toISOString()).toBe("2026-12-06T22:00:00.000Z");
    expect(forexWeekOpen(new Date("2026-12-13T22:00:00Z")).toISOString()).toBe("2026-12-13T22:00:00.000Z");
  });
});
