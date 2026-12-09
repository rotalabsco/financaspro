"use client";

import { useState } from "react";
import { parseCurrencyBR } from "@/lib/currency";
import { planAmortization } from "@/lib/benefit";
import type { TransactionWithCategory } from "@/lib/types";

interface Category {
  id: string;
  name: string;
  defaultType: string;
  isReceita?: boolean;
}

interface AmortizarModalProps {
  transaction: TransactionWithCategory;
  categories: Category[];
  onClose: () => void;
  onSuccess: () => void;
  formatCurrency: (value: number) => string;
}

function todayInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Amortização extra de financiamento: paga um valor e o banco tira parcelas do fim. */
export function AmortizarModal({
  transaction,
  categories,
  onClose,
  onSuccess,
  formatCurrency,
}: AmortizarModalProps) {
  const [amount, setAmount] = useState("");
  const [removed, setRemoved] = useState("");
  const [newInstallment, setNewInstallment] = useState("");
  const [paidAt, setPaidAt] = useState(todayInput);
  const [categoryId, setCategoryId] = useState(transaction.categoryId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cur = transaction.installmentCurrent ?? 0;
  const tot = transaction.installmentTotal ?? 0;
  const valorParcela = transaction.amountRealizado ?? transaction.amountPrevisto;
  const max = Math.max(0, tot - cur);

  const amountNum = parseCurrencyBR(amount) || 0;
  const removedNum = removed.trim() === "" ? 0 : parseInt(removed, 10);
  const newInstallmentNum = newInstallment.trim() ? parseCurrencyBR(newInstallment) || 0 : null;
  const plan = planAmortization(cur, tot, Number.isNaN(removedNum) ? -1 : removedNum);
  const economia = plan.ok && removedNum > 0 && amountNum > 0 ? removedNum * valorParcela - amountNum : null;

  const expenseCategories = categories.filter((c) => c.defaultType !== "COFRE" && !c.isReceita);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (amountNum <= 0) {
      setError("Informe o valor pago.");
      return;
    }
    if (!plan.ok) {
      setError(plan.error);
      return;
    }
    if (removedNum === 0 && newInstallmentNum == null) {
      setError("Informe as parcelas eliminadas ou o novo valor da parcela.");
      return;
    }
    if (newInstallmentNum != null && newInstallmentNum <= 0) {
      setError("Novo valor da parcela inválido.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/transactions/${transaction.id}/amortizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amountNum,
          installmentsRemoved: removedNum,
          newInstallmentAmount: newInstallmentNum,
          paidAt: paidAt || null,
          categoryId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Erro ao registrar amortização");
        return;
      }
      onSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = "w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="card-surface w-full max-w-md p-6 mx-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-foreground mb-1">Amortizar financiamento</h2>
        <p className="text-sm text-muted-foreground mb-4">
          {transaction.description} — parcela {cur}/{tot} ({formatCurrency(valorParcela)}/mês)
        </p>
        {max <= 0 ? (
          <p className="text-sm text-muted-foreground">Não há parcelas futuras para amortizar.</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block label-style mb-1">Valor pago (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="5000 ou 5.000,00"
                  className={`${inputClass} font-mono-nums`}
                  autoFocus
                />
              </div>
              <div>
                <label className="block label-style mb-1">Data do pagamento</label>
                <input
                  type="date"
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block label-style mb-1">Parcelas eliminadas</label>
                <input
                  type="number"
                  min={0}
                  max={max}
                  value={removed}
                  onChange={(e) => setRemoved(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} font-mono-nums`}
                />
                <p className="text-xs text-muted-foreground mt-0.5">O que o banco informou. Máximo: {max}.</p>
              </div>
              <div>
                <label className="block label-style mb-1">Nova parcela (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={newInstallment}
                  onChange={(e) => setNewInstallment(e.target.value)}
                  placeholder="opcional"
                  className={`${inputClass} font-mono-nums`}
                />
                <p className="text-xs text-muted-foreground mt-0.5">Vale a partir do mês seguinte.</p>
              </div>
            </div>
            <div>
              <label className="block label-style mb-1">Categoria da despesa</label>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-lg border border-border bg-background px-3 py-2 text-sm space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Contador</span>
                <span className="font-mono-nums text-foreground">
                  {cur}/{tot} → {cur}/{plan.ok ? plan.newTotal : "—"}
                </span>
              </div>
              {economia != null && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Economia estimada</span>
                  <span className={`font-mono-nums ${economia >= 0 ? "text-green-400" : "text-destructive"}`}>
                    {formatCurrency(economia)}
                  </span>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                A despesa entra neste mês. Se o banco corrigir o número de parcelas depois, edite o total no
                lançamento do financiamento.
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 px-4 py-2 rounded-lg bg-primary text-white font-medium hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? "Registrando..." : "Registrar amortização"}
              </button>
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-border">
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
