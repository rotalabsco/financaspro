"use client";

import { useEffect, useState, useCallback } from "react";
import { parseCurrencyBR } from "@/lib/currency";

type AccountKind = "CORRENTE" | "BENEFICIO";

interface BankAccount {
  id: string;
  name: string;
  institution?: string | null;
  kind: AccountKind;
  initialBalance: number;
  balanceStartMonth: string | null;
  isActive: boolean;
  sortOrder: number;
}

interface BenefitBalance {
  id: string;
  credited: number;
  spent: number;
  balance: number;
}

function currentMonthInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonth(key: string): string {
  const [y, m] = key.split("-");
  return `${m}/${y}`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}


function BankAccountFormModal({
  account,
  onClose,
  onSuccess,
}: {
  account: BankAccount | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [name, setName] = useState(account?.name ?? "");
  const [institution, setInstitution] = useState(account?.institution ?? "");
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? "CORRENTE");
  const [initialBalance, setInitialBalance] = useState(
    account && account.initialBalance > 0 ? account.initialBalance.toFixed(2).replace(".", ",") : ""
  );
  // Conta nova de benefício começa a contar no mês corrente; numa já existente, vale o que está salvo.
  const [startMonth, setStartMonth] = useState(account ? account.balanceStartMonth ?? "" : currentMonthInput());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (account) {
      setName(account.name);
      setInstitution(account.institution ?? "");
      setKind(account.kind ?? "CORRENTE");
      setInitialBalance(account.initialBalance > 0 ? account.initialBalance.toFixed(2).replace(".", ",") : "");
      setStartMonth(account.balanceStartMonth ?? "");
    }
  }, [account]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Nome é obrigatório.");
      return;
    }
    setSubmitting(true);
    try {
      const url = account
        ? `/api/bank-accounts/${account.id}`
        : "/api/bank-accounts";
      const res = await fetch(url, {
        method: account ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          institution: institution.trim() || null,
          kind,
          initialBalance: kind === "BENEFICIO" ? parseCurrencyBR(initialBalance) || 0 : 0,
          balanceStartMonth: kind === "BENEFICIO" && startMonth ? startMonth : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar");
        return;
      }
      onSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="card-surface w-full max-w-md p-6 mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-foreground mb-4">
          {account ? "Editar Conta" : "Nova Conta"}
        </h2>
        {error && (
          <p className="mb-4 text-sm text-destructive">{error}</p>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block label-style mb-1">Nome</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground"
              placeholder="Ex: Conta Corrente Principal"
              required
            />
          </div>
          <div>
            <label className="block label-style mb-1">Instituição (opcional)</label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground"
              placeholder="Ex: Nubank, Itaú"
            />
          </div>
          <div>
            <label className="block label-style mb-1">Tipo</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as AccountKind)}
              className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground"
            >
              <option value="CORRENTE">Conta bancária</option>
              <option value="BENEFICIO">Cartão de benefício (VA, VR, Caju...)</option>
            </select>
            {kind === "BENEFICIO" && (
              <p className="text-xs text-muted-foreground mt-1">
                Lance o crédito mensal como receita nesta conta e os gastos como despesa nela. O saldo é
                acompanhado à parte e não entra no saldo bancário do fechamento.
              </p>
            )}
          </div>
          {kind === "BENEFICIO" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block label-style mb-1">Contar a partir de</label>
                <input
                  type="month"
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground"
                />
              </div>
              <div>
                <label className="block label-style mb-1">Saldo inicial (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-background border border-border text-foreground font-mono-nums"
                  placeholder="0,00"
                />
              </div>
              <p className="col-span-2 text-xs text-muted-foreground -mt-1">
                Saldo inicial é o que havia no cartão antes do mês escolhido (ex.: a sobra de novembro, contando
                a partir de dezembro). Lançamentos de meses anteriores não entram no saldo. Sem mês, contam todos.
              </p>
            </div>
          )}
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2 rounded-lg bg-primary text-white font-medium hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "Salvando..." : account ? "Salvar" : "Adicionar"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-border text-foreground font-medium hover:bg-[hsl(var(--surface-hover))]"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


export default function ContasPage() {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [balances, setBalances] = useState<Record<string, BenefitBalance>>({});

  const fetchBalances = useCallback(async () => {
    const res = await fetch("/api/bank-accounts/benefits", { cache: "no-store" });
    if (!res.ok) return {};
    const list = (await res.json()) as BenefitBalance[];
    return Object.fromEntries(list.map((b) => [b.id, b]));
  }, []);

  const fetchAccounts = useCallback(async () => {
    const res = await fetch("/api/bank-accounts?inactive=true");
    if (!res.ok) return [];
    return res.json() as Promise<BankAccount[]>;
  }, []);

  useEffect(() => {
    fetchAccounts().then((data) => {
      setAccounts(data);
      setLoading(false);
    });
    fetchBalances().then(setBalances);
  }, [fetchAccounts, fetchBalances]);

  const handleSuccess = useCallback(async () => {
    const data = await fetchAccounts();
    setAccounts(data);
    setShowAddModal(false);
    setEditingAccount(null);
    setBalances(await fetchBalances());
  }, [fetchAccounts, fetchBalances]);

  const handleDelete = async (account: BankAccount) => {
    if (!window.confirm(`Excluir "${account.name}"? Não será possível se houver lançamentos vinculados.`)) return;
    const res = await fetch(`/api/bank-accounts/${account.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error ?? "Erro ao excluir");
      return;
    }
    const list = await fetchAccounts();
    setAccounts(list);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <p className="text-muted-foreground">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-xl font-semibold text-foreground">
          Contas e Benefícios
        </h1>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90"
        >
          + Nova Conta
        </button>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        Contas onde as receitas entram e de onde as despesas saem. Cartões de benefício (vale-alimentação,
        Caju...) têm saldo próprio: o crédito do mês menos o que foi gasto neles.
      </p>

      <div className="rounded-xl border border-border overflow-x-auto bg-card">
        {accounts.length === 0 ? (
          <p className="px-4 py-8 text-center text-muted-foreground">
            Nenhuma conta cadastrada. Crie a primeira para usar em lançamentos de receita.
          </p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-muted-foreground bg-[hsl(var(--surface))] border-b border-border">
                <th className="py-3 px-4 font-medium">Nome</th>
                <th className="py-3 px-4 font-medium">Instituição</th>
                <th className="py-3 px-4 font-medium">Tipo</th>
                <th className="py-3 px-4 font-medium text-right">Saldo no mês atual</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 w-24"></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr
                  key={a.id}
                  className={`border-b border-border/50 hover:bg-[hsl(var(--surface-hover))] ${
                    !a.isActive ? "opacity-60" : ""
                  }`}
                >
                  <td className="py-3 px-4 font-medium text-foreground">{a.name}</td>
                  <td className="py-3 px-4 text-muted-foreground">{a.institution ?? "—"}</td>
                  <td className="py-3 px-4 text-muted-foreground">
                    {a.kind === "BENEFICIO" ? "Benefício" : "Conta bancária"}
                    {a.kind === "BENEFICIO" && a.balanceStartMonth && (
                      <p className="text-xs whitespace-nowrap">
                        {formatCurrency(a.initialBalance)} antes de {formatMonth(a.balanceStartMonth)}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {a.kind === "BENEFICIO" && balances[a.id] ? (
                      <div>
                        <span className={balances[a.id].balance >= 0 ? "text-foreground font-medium" : "text-destructive font-medium"}>
                          {formatCurrency(balances[a.id].balance)}
                        </span>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">
                          +{formatCurrency(balances[a.id].credited)} · −{formatCurrency(balances[a.id].spent)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs px-2 py-1 rounded ${
                        a.isActive ? "bg-success/20 text-success" : "bg-destructive/20 text-destructive"
                      }`}
                    >
                      {a.isActive ? "Ativa" : "Inativa"}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingAccount(a)}
                        className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-[hsl(var(--surface-hover))]"
                        title="Editar"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(a)}
                        className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        title="Excluir"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {(showAddModal || editingAccount) && (
        <BankAccountFormModal
          account={editingAccount}
          onClose={() => {
            setShowAddModal(false);
            setEditingAccount(null);
          }}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  );
}
