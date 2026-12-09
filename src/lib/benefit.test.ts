import { describe, expect, it } from "vitest";
import { benefitTotals, effectiveAmount, planAmortization } from "./benefit";

const receita = { isReceita: true };
const despesa = { isReceita: false };
const caju = { kind: "BENEFICIO" };
const corrente = { kind: "CORRENTE" };

describe("effectiveAmount", () => {
  it("usa o lançado, cai no previsto e desconta reembolso", () => {
    expect(effectiveAmount({ amountPrevisto: 100, amountRealizado: 80 })).toBe(80);
    expect(effectiveAmount({ amountPrevisto: 100, amountRealizado: null })).toBe(100);
    expect(effectiveAmount({ amountPrevisto: 100, amountRealizado: 80, amountReembolso: 30 })).toBe(50);
  });
});

describe("benefitTotals", () => {
  it("soma só o que passa por conta de benefício", () => {
    const totals = benefitTotals([
      { amountPrevisto: 900, amountRealizado: 900, category: receita, bankAccount: caju },
      { amountPrevisto: 5000, amountRealizado: 5000, category: receita, bankAccount: corrente },
      { amountPrevisto: 120, amountRealizado: 120, category: despesa, bankAccount: caju },
      { amountPrevisto: 80, amountRealizado: null, category: despesa, bankAccount: caju },
      { amountPrevisto: 300, amountRealizado: 300, category: despesa, bankAccount: corrente },
      { amountPrevisto: 50, amountRealizado: 50, category: despesa, bankAccount: null },
    ]);
    expect(totals).toEqual({ credited: 900, spent: 200, net: 700 });
  });

  it("ignora lançamentos de investimento", () => {
    const totals = benefitTotals([
      { amountPrevisto: 10, amountRealizado: 10, category: despesa, bankAccount: caju, investmentOperationId: "op" },
    ]);
    expect(totals.spent).toBe(0);
  });
});

describe("planAmortization", () => {
  it("tira parcelas do fim", () => {
    expect(planAmortization(3, 420, 8)).toEqual({ ok: true, newTotal: 412 });
  });

  it("aceita quitar tudo o que falta", () => {
    expect(planAmortization(3, 420, 417)).toEqual({ ok: true, newTotal: 3 });
  });

  it("aceita amortizar sem eliminar parcela (só reduz o valor)", () => {
    expect(planAmortization(3, 420, 0)).toEqual({ ok: true, newTotal: 420 });
  });

  it("recusa mais parcelas do que faltam", () => {
    expect(planAmortization(3, 420, 418).ok).toBe(false);
  });

  it("recusa na última parcela", () => {
    expect(planAmortization(420, 420, 1).ok).toBe(false);
  });
});
