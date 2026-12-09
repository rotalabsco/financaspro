import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { months, recurrenceAmortizations, transactions } from "@/db/schema";
import { planAmortization } from "@/lib/benefit";
import { todayDateOnly } from "@/lib/dates";
import { addMonths, getOrCreateMonth } from "@/lib/months";
import {
  effectiveRecurringAmount,
  monthFrom,
  propagateRecurringAmountForward,
} from "@/lib/recurring-transactions";

/** Erro de regra de negócio: a rota devolve como 4xx com esta mensagem. */
export class AmortizationError extends Error {
  constructor(message: string, readonly status: number = 400) {
    super(message);
  }
}

export interface AmortizationInput {
  /** Valor pago na amortização. */
  amount: number;
  /** Parcelas que o banco tirou do fim do financiamento. */
  installmentsRemoved: number;
  /** Novo valor da parcela a partir do mês seguinte, quando o banco informa. */
  newInstallmentAmount?: number | null;
  /** Data do pagamento (aaaa-mm-dd). Sem ela, hoje. */
  paidAt?: string | null;
  /** Categoria da despesa. Sem ela, a mesma do financiamento. */
  categoryId?: string | null;
}

/** Linhas RECORRENTE da série de `year`/`month` em diante. */
async function seriesRowsFrom(db: Tx, groupId: string, year: number, month: number) {
  return db
    .select({ id: transactions.id, installmentCurrent: transactions.installmentCurrent })
    .from(transactions)
    .innerJoin(months, eq(months.id, transactions.monthId))
    .where(
      and(
        eq(transactions.recurrenceGroupId, groupId),
        eq(transactions.type, "RECORRENTE"),
        monthFrom(year, month)
      )
    );
}

/**
 * Amortização extra de um financiamento lançado como RECORRENTE com contador (ex.: 3/420).
 * Cria a despesa do valor pago no mês da linha, encurta o contador dali em diante e,
 * se vier o novo valor da parcela, aplica nos meses seguintes.
 */
export async function amortizeRecurringSeries(db: Tx, transactionId: string, input: AmortizationInput) {
  const tx = await db.query.transactions.findFirst({
    where: eq(transactions.id, transactionId),
    with: { month: true, category: { columns: { isReceita: true } } },
  });
  if (
    !tx ||
    tx.type !== "RECORRENTE" ||
    !tx.recurrenceGroupId ||
    tx.category.isReceita ||
    tx.installmentCurrent == null ||
    tx.installmentTotal == null ||
    tx.installmentTotal <= 1
  ) {
    throw new AmortizationError("Financiamento recorrente com parcelas não encontrado", 404);
  }

  const current = tx.installmentCurrent;
  const totalBefore = tx.installmentTotal;
  const plan = planAmortization(current, totalBefore, input.installmentsRemoved);
  if (!plan.ok) throw new AmortizationError(plan.error);
  const totalAfter = plan.newTotal;
  const newAmount = input.newInstallmentAmount ?? null;
  if (input.installmentsRemoved === 0 && newAmount == null) {
    throw new AmortizationError("Informe as parcelas eliminadas ou o novo valor da parcela");
  }

  const groupId = tx.recurrenceGroupId;
  const { year, month } = tx.month;
  const amountBefore = effectiveRecurringAmount(tx);

  if (totalAfter !== totalBefore) {
    const rows = await seriesRowsFrom(db, groupId, year, month);
    // Meses futuros já criados podem ter parcelas que deixaram de existir.
    const gone = rows.filter((r) => r.installmentCurrent != null && r.installmentCurrent > totalAfter);
    const kept = rows.filter((r) => !gone.includes(r));
    if (gone.length > 0) {
      await db.delete(transactions).where(inArray(transactions.id, gone.map((r) => r.id)));
    }
    if (kept.length > 0) {
      await db
        .update(transactions)
        .set({ installmentTotal: totalAfter })
        .where(inArray(transactions.id, kept.map((r) => r.id)));
    }
  }

  const paidAt = input.paidAt ? new Date(input.paidAt) : todayDateOnly();
  const resumo =
    input.installmentsRemoved > 0
      ? `Amortização: ${input.installmentsRemoved} parcela(s) eliminada(s) (${totalBefore} → ${totalAfter})`
      : "Amortização: redução do valor da parcela";
  const [expense] = await db
    .insert(transactions)
    .values({
      monthId: tx.monthId,
      description: `${tx.description} — Amortização`,
      categoryId: input.categoryId ?? tx.categoryId,
      bankAccountId: tx.bankAccountId,
      creditCardId: tx.creditCardId,
      type: "A_VISTA",
      source: tx.source ?? "CONTA_CORRENTE",
      amountPrevisto: input.amount,
      amountRealizado: input.amount,
      installmentCurrent: null,
      installmentTotal: null,
      transactionDate: paidAt,
      notes: resumo,
    })
    .returning();

  if (newAmount != null && current < totalAfter) {
    // O mês seguinte precisa existir com a parcela nova: os meses criados depois copiam
    // o valor da linha mais recente da série, que sem isso seria a parcela antiga.
    const next = addMonths(year, month, 1);
    await getOrCreateMonth(next.year, next.month, db);
    await propagateRecurringAmountForward(db, {
      groupId,
      fromYear: year,
      fromMonth: month,
      amount: newAmount,
    });
  }

  const [amortization] = await db
    .insert(recurrenceAmortizations)
    .values({
      recurrenceGroupId: groupId,
      transactionId: expense.id,
      paidAt,
      amount: input.amount,
      installmentsRemoved: input.installmentsRemoved,
      installmentTotalBefore: totalBefore,
      installmentTotalAfter: totalAfter,
      installmentAmountBefore: amountBefore,
      installmentAmountAfter: newAmount,
    })
    .returning();

  return { amortization, expense, installmentTotal: totalAfter };
}

/**
 * Desfaz o efeito no contador quando o lançamento da amortização é excluído: devolve as
 * parcelas eliminadas às linhas da série do mês dele em diante. O valor da parcela não
 * volta sozinho (pode já ter sido corrigido à mão). Devolve quantas parcelas voltaram.
 */
export async function revertAmortizationOf(db: Tx, expenseTransactionId: string): Promise<number> {
  const [row] = await db
    .select({
      id: recurrenceAmortizations.id,
      groupId: recurrenceAmortizations.recurrenceGroupId,
      removed: recurrenceAmortizations.installmentsRemoved,
      year: months.year,
      month: months.month,
    })
    .from(recurrenceAmortizations)
    .innerJoin(transactions, eq(transactions.id, recurrenceAmortizations.transactionId))
    .innerJoin(months, eq(months.id, transactions.monthId))
    .where(eq(recurrenceAmortizations.transactionId, expenseTransactionId));
  if (!row) return 0;

  if (row.removed > 0) {
    const rows = await seriesRowsFrom(db, row.groupId, row.year, row.month);
    if (rows.length > 0) {
      await db
        .update(transactions)
        .set({ installmentTotal: sql`${transactions.installmentTotal} + ${row.removed}` })
        .where(and(inArray(transactions.id, rows.map((r) => r.id)), gt(transactions.installmentTotal, 1)));
    }
  }
  await db.delete(recurrenceAmortizations).where(eq(recurrenceAmortizations.id, row.id));
  return row.removed;
}

/** Histórico de amortizações por série, somado. */
export interface AmortizationSummary {
  count: number;
  totalAmount: number;
  installmentsRemoved: number;
  /** Parcelas que deixaram de ser pagas (ao valor da época) menos o que foi pago. */
  estimatedSavings: number;
}

export function summarizeAmortizations(
  rows: { amount: number; installmentsRemoved: number; installmentAmountBefore: number }[]
): AmortizationSummary {
  const summary: AmortizationSummary = { count: 0, totalAmount: 0, installmentsRemoved: 0, estimatedSavings: 0 };
  for (const r of rows) {
    summary.count += 1;
    summary.totalAmount += r.amount;
    summary.installmentsRemoved += r.installmentsRemoved;
    if (r.installmentsRemoved > 0) {
      summary.estimatedSavings += r.installmentsRemoved * r.installmentAmountBefore - r.amount;
    }
  }
  return summary;
}
