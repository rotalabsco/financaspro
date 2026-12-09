import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db as rootDb } from "@/db";
import { categories } from "@/db/schema";
import { AmortizationError, amortizeRecurringSeries } from "@/lib/amortization";
import { getSession } from "@/lib/session";

const bodySchema = z.object({
  amount: z.number().positive().max(99_999_999),
  installmentsRemoved: z.number().int().min(0).max(420),
  newInstallmentAmount: z.number().positive().max(99_999_999).optional().nullable(),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  categoryId: z.string().min(1).optional().nullable(),
});

/** Amortização extra de um financiamento (recorrente com contador de parcelas). */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session.userId) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Dados inválidos", details: parsed.error.flatten() }, { status: 400 });
    }

    if (parsed.data.categoryId) {
      const category = await rootDb.query.categories.findFirst({
        where: eq(categories.id, parsed.data.categoryId),
        columns: { isReceita: true },
      });
      if (!category || category.isReceita) {
        return NextResponse.json({ error: "Categoria de despesa não encontrada" }, { status: 400 });
      }
    }

    const result = await rootDb.transaction((db) => amortizeRecurringSeries(db, id, parsed.data));
    return NextResponse.json({
      id: result.amortization.id,
      transactionId: result.expense.id,
      installmentTotal: result.installmentTotal,
      installmentsRemoved: result.amortization.installmentsRemoved,
    });
  } catch (error) {
    if (error instanceof AmortizationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("POST /api/transactions/[id]/amortizar:", error);
    return NextResponse.json({ error: "Falha ao registrar amortização" }, { status: 500 });
  }
}
