/**
 * Contas de benefício (vale-alimentação, vale-refeição...): o crédito mensal é receita e
 * os gastos são despesa, como em qualquer conta, mas o saldo é próprio. Não paga boleto,
 * então fica fora do saldo de caixa.
 */
export const BENEFIT_KIND = "BENEFICIO";

interface AmountLike {
  amountPrevisto: number;
  amountRealizado: number | null;
  amountReembolso?: number | null;
}

interface BenefitRow extends AmountLike {
  category?: { isReceita?: boolean | null } | null;
  bankAccount?: { kind?: string | null } | null;
  investmentOperationId?: string | null;
}

export function isBenefitAccount(account?: { kind?: string | null } | null): boolean {
  return account?.kind === BENEFIT_KIND;
}

/** Valor do lançamento: lançado (ou previsto, se ainda não lançado) menos reembolso. */
export function effectiveAmount(t: AmountLike): number {
  return (t.amountRealizado ?? t.amountPrevisto) - (t.amountReembolso ?? 0);
}

/** Quanto entrou e saiu das contas de benefício numa lista de lançamentos. */
export function benefitTotals(
  transactions: BenefitRow[],
  amountOf: (t: BenefitRow) => number = effectiveAmount
): { credited: number; spent: number; net: number } {
  let credited = 0;
  let spent = 0;
  for (const t of transactions) {
    if (!isBenefitAccount(t.bankAccount) || t.investmentOperationId) continue;
    if (t.category?.isReceita) credited += amountOf(t);
    else spent += amountOf(t);
  }
  return { credited, spent, net: credited - spent };
}

/**
 * Valida uma amortização: quantas parcelas dá para tirar do fim de um financiamento
 * que está na parcela `current` de `total`. Devolve o novo total ou o motivo da recusa.
 */
export function planAmortization(
  current: number,
  total: number,
  removed: number
): { ok: true; newTotal: number } | { ok: false; error: string } {
  const max = total - current;
  if (max <= 0) return { ok: false, error: "Não há parcelas futuras para amortizar" };
  if (!Number.isInteger(removed) || removed < 0) {
    return { ok: false, error: "Quantidade de parcelas inválida" };
  }
  if (removed > max) {
    return { ok: false, error: `No máximo ${max} parcela(s) podem ser eliminadas` };
  }
  return { ok: true, newTotal: total - removed };
}
