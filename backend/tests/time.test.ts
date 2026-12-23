import { describe, expect, it } from "vitest";
import { addDaysIso, brazilTodayIso, toBrazilDateTime, weekdayOfIso } from "../src/domain/time";
import { dashboardPeriods } from "../src/application/services/dashboardService";

describe("datas no fuso do Brasil", () => {
  it("às 23h30 em São Paulo ainda é o mesmo dia, mesmo com o servidor em UTC", () => {
    const lateNight = toBrazilDateTime("2026-12-23", "23:30"); // 02:30 UTC do dia 24
    expect(lateNight.toISOString()).toBe("2026-12-24T02:30:00.000Z");
    expect(brazilTodayIso(lateNight)).toBe("2026-12-23");
  });

  it("semana começa no domingo e mês no dia 1", () => {
    const periods = dashboardPeriods(toBrazilDateTime("2026-12-23", "22:00")); // quarta-feira
    expect(periods.today).toEqual({ from: "2026-12-23", to: "2026-12-23" });
    expect(periods.week).toEqual({ from: "2026-12-20", to: "2026-12-23" });
    expect(periods.month).toEqual({ from: "2026-12-01", to: "2026-12-23" });
  });

  it("soma dias atravessando o mês", () => {
    expect(addDaysIso("2026-12-30", 3)).toBe("2027-01-02");
    expect(weekdayOfIso("2026-12-20")).toBe(0);
  });
});
