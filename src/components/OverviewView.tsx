import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Edit2,
  Gift,
  MessageCircle,
  QrCode,
  Smartphone,
  Trash2,
  Users,
} from 'lucide-react';
import type { Expense, Group, Settlement } from '../types/finance';
import {
  buildWhatsAppUrlForDebtor,
  calculateFamilyBalances,
  calculateMemberBalances,
  getCurrentUserMember,
  getDirectPairwiseNet,
  isExpenseVisibleToViewer,
  simplifyDebts,
} from '../utils/calculations';
import { CATEGORIES } from '../utils/categories';
import { formatMoney } from '../utils/currency';
import { resolveShareOrigin } from '../utils/serverUrl';
import { encodePaymentLink } from '../utils/shareLinks';

interface OverviewViewProps {
  group: Group;
  expenses: Expense[];
  settlements: Settlement[];
  viewerId: string;
  publicServerUrl?: string;
  groupByFamily: boolean;
  onToggleGroupByFamily: (val: boolean) => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expenseId: string) => void;
  onOpenSettlement: (fromId?: string, toId?: string, amount?: number) => void;
  onOpenQr: () => void;
  onOpenEditGroup: () => void;
}

const SPLIT_MODE_LABEL: Record<Expense['splitMode'], string> = {
  equal: 'A escote',
  exact: 'Cada uno lo suyo',
  fixed_plus_equal: 'Fijo + resto',
  for_other: 'Pago por otro',
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  group,
  expenses,
  settlements,
  viewerId,
  publicServerUrl,
  groupByFamily,
  onToggleGroupByFamily,
  onEditExpense,
  onDeleteExpense,
  onOpenSettlement,
  onOpenQr,
  onOpenEditGroup,
}) => {
  const groupExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.groupId === group.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [expenses, group.id]
  );

  const visibleExpenses = useMemo(
    () => groupExpenses.filter((e) => isExpenseVisibleToViewer(e, viewerId)),
    [groupExpenses, viewerId]
  );

  const groupSettlements = useMemo(
    () => settlements.filter((s) => s.groupId === group.id),
    [settlements, group.id]
  );

  const memberBalances = useMemo(
    () => calculateMemberBalances(group, groupExpenses, groupSettlements),
    [group, groupExpenses, groupSettlements]
  );

  const simplifiedIndividualDebts = useMemo(
    () => simplifyDebts(memberBalances.map((b) => ({ id: b.memberId, net: b.net }))),
    [memberBalances]
  );

  const familyData = useMemo(
    () => calculateFamilyBalances(group, memberBalances),
    [group, memberBalances]
  );

  const currentViewer = useMemo(
    () => group.members.find((m) => m.id === viewerId) ?? getCurrentUserMember(group),
    [group, viewerId]
  );

  const otherMembers = useMemo(
    () => group.members.filter((m) => m.id !== currentViewer?.id),
    [group.members, currentViewer]
  );

  const [selectedPersonId, setSelectedPersonId] = useState<string>(
    otherMembers[0]?.id ?? ''
  );

  const activePersonId = otherMembers.some((m) => m.id === selectedPersonId)
    ? selectedPersonId
    : otherMembers[0]?.id ?? '';

  const myBalance = memberBalances.find((b) => b.memberId === currentViewer?.id)?.net ?? 0;
  const totalGroupSpent = visibleExpenses.reduce((acc, e) => acc + e.amountInGroupCurrency, 0);
  const totalOwedToMe = simplifiedIndividualDebts
    .filter((d) => d.toId === currentViewer?.id)
    .reduce((acc, d) => acc + d.amount, 0);
  const totalIOwe = simplifiedIndividualDebts
    .filter((d) => d.fromId === currentViewer?.id)
    .reduce((acc, d) => acc + d.amount, 0);

  const directWithSelected = useMemo(() => {
    if (!currentViewer || !activePersonId) return 0;
    return getDirectPairwiseNet(
      currentViewer.id,
      activePersonId,
      group,
      groupExpenses,
      groupSettlements
    );
  }, [currentViewer, activePersonId, group, groupExpenses, groupSettlements]);

  const memberName = (id: string) =>
    group.members.find((m) => m.id === id)?.name ?? 'Persona';

  const unitName = (id: string) =>
    familyData.units.find((u) => u.familyId === id)?.name ?? memberName(id);

  const activeDebts = groupByFamily
    ? familyData.simplifiedFamilyDebts
    : simplifiedIndividualDebts;

  return (
    <div className="space-y-8">
      {/* Group header actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {group.name}
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {group.members.length} participantes
            {group.families.length > 0 ? ` · ${group.families.length} núcleos familiares` : ''}
            {` · Moneda ${group.currency}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenQr}
            className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <QrCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            QR Bar / Reparto rápido
          </button>
          <button
            type="button"
            onClick={() => onOpenSettlement()}
            className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            Anotar Bizum
          </button>
          <button
            type="button"
            onClick={onOpenEditGroup}
            className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Users className="w-4 h-4" />
            Personas y familias
          </button>
        </div>
      </div>

      {/* 4-column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tu saldo neto ({currentViewer?.name})
          </p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-2 ${
              myBalance > 0.01
                ? 'text-emerald-700 dark:text-emerald-400'
                : myBalance < -0.01
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {myBalance >= 0 ? '+' : ''}
            {formatMoney(myBalance, group.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {myBalance > 0.01 ? 'A tu favor' : myBalance < -0.01 ? 'Pendiente de pagar' : 'Al día'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Te deben en este grupo
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-2">
            {formatMoney(totalOwedToMe, group.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Según saldos simplificados
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Debes en este grupo
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-2">
            {formatMoney(totalIOwe, group.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Listo para liquidar por Bizum
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Gasto acumulado del grupo
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {formatMoney(totalGroupSpent, group.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {visibleExpenses.length} {visibleExpenses.length === 1 ? 'gasto registrado' : 'gastos registrados'}
          </p>
        </div>
      </div>

      {/* Simplified Debts + Specific Person Lookup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Saldos simplificados (quién debe a quién)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mínimo número de transferencias o Bizums para dejar las cuentas a cero.
              </p>
            </div>

            {group.families.length > 0 && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => onToggleGroupByFamily(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    !groupByFamily
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Individual
                </button>
                <button
                  type="button"
                  onClick={() => onToggleGroupByFamily(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    groupByFamily
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Por familias
                </button>
              </div>
            )}
          </div>

          {activeDebts.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Todas las cuentas están saldadas
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                No hay deudas pendientes en este grupo.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {activeDebts.map((debt, idx) => {
                const fromMember = group.members.find((m) => m.id === debt.fromId);
                const toMember = group.members.find((m) => m.id === debt.toId);
                const fromLabel = groupByFamily ? unitName(debt.fromId) : memberName(debt.fromId);
                const toLabel = groupByFamily ? unitName(debt.toId) : memberName(debt.toId);

                const shareOrigin = resolveShareOrigin(publicServerUrl);
                const paymentLink = encodePaymentLink(
                  {
                    groupId: group.id,
                    groupName: group.name,
                    fromId: fromMember?.id ?? debt.fromId,
                    fromName: fromLabel,
                    toId: toMember?.id ?? debt.toId,
                    toName: toLabel,
                    toPhone: toMember?.phone,
                    amount: debt.amount,
                    currency: group.currency,
                  },
                  shareOrigin
                );

                const wa = buildWhatsAppUrlForDebtor({
                  debtorPhone: fromMember?.phone,
                  debtorName: fromLabel,
                  creditorName: toLabel,
                  creditorPhone: toMember?.phone,
                  amount: debt.amount,
                  currency: group.currency,
                  groupName: group.name,
                  paymentLink,
                });

                const settleFromId = groupByFamily
                  ? familyData.units.find((u) => u.familyId === debt.fromId)?.memberIds[0]
                  : debt.fromId;
                const settleToId = groupByFamily
                  ? familyData.units.find((u) => u.familyId === debt.toId)?.memberIds[0]
                  : debt.toId;

                return (
                  <div
                    key={`${debt.fromId}-${debt.toId}-${idx}`}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 text-sm min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {fromLabel}
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {toLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono font-semibold text-sm tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(debt.amount, group.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenSettlement(settleFromId, settleToId, debt.amount)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Anotar Bizum
                      </button>
                      <a
                        href={wa.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Notificar por WhatsApp a ${fromLabel}`}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Direct debt with specific person */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ¿Cuánto debo a una persona en concreto?
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consulta el saldo directo acumulado con cualquier amigo del grupo.
            </p>
          </div>

          {otherMembers.length > 0 && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="specific-person-select"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Seleccionar persona
                </label>
                <select
                  id="specific-person-select"
                  value={activePersonId}
                  onChange={(e) => setSelectedPersonId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {otherMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Balance directo entre {currentViewer?.name} y {memberName(activePersonId)}
                </p>
                <p
                  className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
                    directWithSelected > 0.01
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : directWithSelected < -0.01
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {directWithSelected > 0.01
                    ? `Te debe ${formatMoney(directWithSelected, group.currency)}`
                    : directWithSelected < -0.01
                      ? `Le debes ${formatMoney(Math.abs(directWithSelected), group.currency)}`
                      : 'Están en paz (0,00 €)'}
                </p>
                {Math.abs(directWithSelected) > 0.01 && currentViewer && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSettlement(
                        directWithSelected > 0 ? activePersonId : currentViewer.id,
                        directWithSelected > 0 ? currentViewer.id : activePersonId,
                        Math.abs(directWithSelected)
                      )
                    }
                    className="mt-3 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Registrar Bizum de {formatMoney(Math.abs(directWithSelected), group.currency)}
                  </button>
                )}
              </div>

              {/* Member balance summary list */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 pt-2">
                {memberBalances.map((mb) => (
                  <div key={mb.memberId} className="py-2 flex items-center justify-between text-sm">
                    <span className="text-slate-700 dark:text-slate-300">
                      {memberName(mb.memberId)}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        mb.net > 0.01
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : mb.net < -0.01
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {mb.net >= 0 ? '+' : ''}
                      {formatMoney(mb.net, group.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Recent Expenses Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Gastos del grupo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cada gasto permite asignar solo a quienes participaron y elegir su modalidad de pago.
            </p>
          </div>
        </div>

        {visibleExpenses.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No hay gastos visibles todavía en este grupo.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {visibleExpenses.map((exp) => {
              const cat = CATEGORIES[exp.category] ?? CATEGORIES.otros;
              const payerName = memberName(exp.paidById);
              const myShare = currentViewer ? exp.shares[currentViewer.id] ?? 0 : 0;

              return (
                <div
                  key={exp.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm text-slate-900 dark:text-slate-100 truncate">
                        {exp.title}
                      </span>
                      {exp.isGift && (
                        <span
                          title="Modo Regalo activo"
                          className="inline-flex items-center gap-1 text-xs text-pink-600 dark:text-pink-400"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          Regalo para {memberName(exp.giftForId ?? '')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{exp.date}</span>
                      <span aria-hidden="true">·</span>
                      <span className={cat.colorClass}>{cat.shortLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>Pagó {payerName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{SPLIT_MODE_LABEL[exp.splitMode]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{exp.participantIds.length} pers.</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(exp.amountInGroupCurrency, group.currency)}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Tu parte: {formatMoney(myShare, group.currency)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditExpense(exp)}
                        aria-label={`Editar gasto ${exp.title}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(exp.id)}
                        aria-label={`Eliminar gasto ${exp.title}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
