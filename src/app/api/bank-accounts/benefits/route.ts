import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, categories, months, transactions } from "@/db/schema";
import { currentYearMonth } from "@/lib/dates";
import { monthKey } from "@/lib/recurring-transactions";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Contas de benefício com o movimento do mês e o saldo acumulado até ele.
 * `?monthId=` escolhe o mês; sem ele, o mês corrente.
 * Saldo = saldo inicial + créditos − gastos dos meses até o escolhido, contando a partir
 * do mês inicial da conta (`balanceStartMonth`), quando definido.
 * O crédito do mês vem separado em fixo (receita RECORRENTE) e extra (as demais).
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session.userId) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  try {
    const monthId = new URL(request.url).searchParams.get("monthId");
    let ref = currentYearMonth();
    if (monthId) {
      const month = await db.query.months.findFirst({ where: eq(months.id, monthId) });
      if (!month) return NextResponse.json({ error: "Mês não encontrado" }, { status: 404 });
      ref = { year: month.year, month: month.month };
    }
    const refKey = monthKey(ref.year, ref.month);

    const accounts = await db.query.bankAccounts.findMany({
      where: eq(bankAccounts.kind, "BENEFICIO"),
      orderBy: [asc(bankAccounts.sortOrder), asc(bankAccounts.name)],
    });
    if (accounts.length === 0) return NextResponse.json([]);

    const rows = await db
      .select({
        bankAccountId: transactions.bankAccountId,
        amountPrevisto: transactions.amountPrevisto,
        amountRealizado: transactions.amountRealizado,
        amountReembolso: transactions.amountReembolso,
        isReceita: categories.isReceita,
        type: transactions.type,
        year: months.year,
        month: months.month,
      })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .innerJoin(months, eq(months.id, transactions.monthId))
      .where(
        and(
          inArray(transactions.bankAccountId, accounts.map((a) => a.id)),
          ne(transactions.isAntecipado, true)
        )
      );

    const result = accounts.map((account) => {
      let balance = account.initialBalance;
      let creditedFixed = 0;
      let creditedExtra = 0;
      let spent = 0;
      // A conta tem crédito fixo (série recorrente) em algum mês: é o que o aviso de
      // "crédito ainda não lançado" espera encontrar.
      let hasFixedCredit = false;
      for (const r of rows) {
        if (r.bankAccountId !== account.id) continue;
        const key = monthKey(r.year, r.month);
        const isFixedCredit = Boolean(r.isReceita) && r.type === "RECORRENTE";
        if (isFixedCredit) hasFixedCredit = true;
        if (key > refKey) continue;
        if (account.balanceStartMonth && key < account.balanceStartMonth) continue;
        const value = (r.amountRealizado ?? r.amountPrevisto) - (r.amountReembolso ?? 0);
        balance += r.isReceita ? value : -value;
        if (key === refKey) {
          if (isFixedCredit) creditedFixed += value;
          else if (r.isReceita) creditedExtra += value;
          else spent += value;
        }
      }
      return {
        id: account.id,
        name: account.name,
        institution: account.institution,
        isActive: account.isActive,
        initialBalance: account.initialBalance,
        balanceStartMonth: account.balanceStartMonth,
        year: ref.year,
        month: ref.month,
        credited: round2(creditedFixed + creditedExtra),
        creditedFixed: round2(creditedFixed),
        creditedExtra: round2(creditedExtra),
        hasFixedCredit,
        spent: round2(spent),
        balance: round2(balance),
      };
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/bank-accounts/benefits:", error);
    return NextResponse.json({ error: "Falha ao calcular saldo dos benefícios" }, { status: 500 });
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
