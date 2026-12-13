import { useEffect, useMemo, useState } from 'react';
import {
  FolderPlus,
  MessageSquare,
  Moon,
  Plus,
  QrCode,
  Receipt,
  Settings,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { EventJoinModal } from './components/EventJoinModal';
import { ExpenseModal } from './components/ExpenseModal';
import { GroupModal } from './components/GroupModal';
import { LedgerView } from './components/LedgerView';
import { LockScreen } from './components/LockScreen';
import { MonthlyView } from './components/MonthlyView';
import { NewExpenseView } from './components/NewExpenseView';
import { OverviewView } from './components/OverviewView';
import { PaymentConfirmModal } from './components/PaymentConfirmModal';
import { QrSplitModal } from './components/QrSplitModal';
import { SettingsView } from './components/SettingsView';
import { SettlementModal } from './components/SettlementModal';
import { SmartChatView } from './components/SmartChatView';
import {
  createServerSession,
  fetchServerHealth,
  loadAppState,
  resetAppState,
  revokeServerSession,
  saveAppState,
  type ServerHealthInfo,
  type ServerSessionInfo,
} from './services/storage';
import type {
  AppSettings,
  AppState,
  Expense,
  Group,
  Member,
  QuickQrSession,
  Settlement,
} from './types/finance';
import { getCurrentUserMember } from './utils/calculations';
import { countExpiredLocalRecords, pruneExpiredLocalState } from './utils/retention';
import {
  decodePaymentToken,
  decodeQrJoinToken,
  type PaymentLinkPayload,
} from './utils/shareLinks';

type ActiveTab = 'new-expense' | 'overview' | 'ledger' | 'monthly' | 'chat' | 'settings';

export default function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('new-expense');
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return true;
    }
    const loaded = loadAppState();
    return !loaded.settings.lock.enabled;
  });

  // Active server session (sessions-only: kept in React memory, never persisted on server)
  const [serverHealth, setServerHealth] = useState<ServerHealthInfo | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [serverSession, setServerSession] = useState<ServerSessionInfo | null>(null);

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const [settlementPreset, setSettlementPreset] = useState<{
    fromId?: string;
    toId?: string;
    amount?: number;
  }>({});
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [incomingQrSession, setIncomingQrSession] = useState<QuickQrSession | null>(null);
  const [joiningQrSession, setJoiningQrSession] = useState<QuickQrSession | null>(null);
  const [incomingPayPayload, setIncomingPayPayload] = useState<PaymentLinkPayload | null>(
    null
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.settings.theme]);

  // Persist ALL user data strictly locally on device
  useEffect(() => {
    saveAppState(state);
  }, [state]);

  // Check server health & register active session automatically when onboarding is done and no passcode is required
  useEffect(() => {
    let active = true;
    (async () => {
      const apiBase = state.settings.publicServerUrl;
      const health = await fetchServerHealth(apiBase);
      if (!active || !health) return;
      setServerHealth(health);

      if (
        state.settings.onboardingCompleted &&
        !health.requiresPasscode &&
        !sessionToken
      ) {
        try {
          const created = await createServerSession({
            displayName: state.settings.currentUserName || 'Dispositivo local',
            baseUrl: apiBase,
          });
          if (active) {
            setSessionToken(created.token);
            setServerSession(created.session);
          }
        } catch {
          // Allow offline local usage seamlessly
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [
    state.settings.onboardingCompleted,
    state.settings.currentUserName,
    state.settings.publicServerUrl,
    sessionToken,
  ]);

  // Parse ?join= and ?pay= URL tokens on initial load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const joinToken = params.get('join');
    if (joinToken) {
      const session = decodeQrJoinToken(joinToken);
      if (session) {
        setJoiningQrSession(session);
      }
    }
    const payToken = params.get('pay');
    if (payToken) {
      const payload = decodePaymentToken(payToken);
      if (payload) {
        setIncomingPayPayload(payload);
      }
    }
  }, []);

  const activeGroup = useMemo(() => {
    if (state.groups.length === 0) return undefined;
    return (
      state.groups.find((g) => g.id === state.activeGroupId) ?? state.groups[0]
    );
  }, [state.groups, state.activeGroupId]);

  const activeViewerId = useMemo(() => {
    if (!activeGroup) return '';
    return (
      state.activeViewerByGroup[activeGroup.id] ??
      getCurrentUserMember(activeGroup)?.id ??
      activeGroup.members[0]?.id ??
      ''
    );
  }, [activeGroup, state.activeViewerByGroup]);

  const expiredSummary = useMemo(
    () => countExpiredLocalRecords(state, state.settings.retentionMonths),
    [state]
  );

  // 1. Optional device lock screen
  if (!isUnlocked && state.settings.lock.enabled) {
    return (
      <LockScreen
        config={state.settings.lock}
        onUnlock={() => setIsUnlocked(true)}
      />
    );
  }

  const handleSaveExpense = (expense: Expense) => {
    setState((prev) => {
      const exists = prev.expenses.some((e) => e.id === expense.id);
      return {
        ...prev,
        expenses: exists
          ? prev.expenses.map((e) => (e.id === expense.id ? expense : e))
          : [expense, ...prev.expenses],
      };
    });
  };

  const handleDeleteExpense = (expenseId: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== expenseId),
    }));
  };

  const handleSaveSettlement = (settlement: Settlement) => {
    setState((prev) => ({
      ...prev,
      settlements: [settlement, ...prev.settlements],
    }));
  };

  const handleDeleteSettlement = (settlementId: string) => {
    setState((prev) => ({
      ...prev,
      settlements: prev.settlements.filter((s) => s.id !== settlementId),
    }));
  };

  const handleSaveGroup = (group: Group) => {
    setState((prev) => {
      const exists = prev.groups.some((g) => g.id === group.id);
      return {
        ...prev,
        activeGroupId: group.id,
        groups: exists
          ? prev.groups.map((g) => (g.id === group.id ? group : g))
          : [...prev.groups, group],
      };
    });
  };

  const handleAddMemberToGroup = (
    groupId: string,
    name: string,
    phone?: string
  ): Member => {
    const newMember: Member = {
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name,
      ...(phone?.trim() ? { phone: phone.trim() } : {}),
    };
    setState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === groupId ? { ...g, members: [...g.members, newMember] } : g
      ),
    }));
    return newMember;
  };

  const handleAddManualMemberToActiveGroup = (
    name: string,
    phone?: string
  ): Member | null => {
    if (!activeGroup) return null;
    return handleAddMemberToGroup(activeGroup.id, name, phone);
  };

  const handleUpdateSettings = (partial: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
  };

  const handleUpdateProfile = (name: string, phone: string) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        currentUserName: name,
        currentUserPhone: phone,
        onboardingCompleted: true,
      },
      groups: prev.groups.map((g) => ({
        ...g,
        members: g.members.map((m) =>
          m.isCurrentUser ? { ...m, name, phone } : m
        ),
      })),
    }));
  };

  const handleChangeViewer = (groupId: string, memberId: string) => {
    setState((prev) => ({
      ...prev,
      activeViewerByGroup: {
        ...prev.activeViewerByGroup,
        [groupId]: memberId,
      },
    }));
  };

  const handleConfirmPayLink = (payload: PaymentLinkPayload) => {
    const targetGroup =
      state.groups.find((g) => g.id === payload.groupId) ?? activeGroup;
    if (!targetGroup) return;

    handleSaveSettlement({
      id: `stl-link-${Date.now()}`,
      groupId: targetGroup.id,
      fromId: payload.fromId,
      toId: payload.toId,
      amount: payload.amount,
      currency: payload.currency,
      method: 'bizum',
      date: new Date().toISOString().slice(0, 10),
      note: 'Confirmado desde enlace WhatsApp',
      createdAt: new Date().toISOString(),
    });
    setIncomingPayPayload(null);
    if (typeof window !== 'undefined' && window.history.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.delete('pay');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handlePruneOldData = () => {
    const result = pruneExpiredLocalState(state, state.settings.retentionMonths);
    if (result.totalDeleted > 0) {
      setState(result.prunedState);
    }
    return { totalDeleted: result.totalDeleted, cutoffDate: result.cutoffDate };
  };

  const handleResetLocalData = async () => {
    if (sessionToken) {
      await revokeServerSession(sessionToken, state.settings.publicServerUrl);
      setSessionToken(null);
      setServerSession(null);
    }
    const fresh = resetAppState();
    setState(fresh);
    setActiveTab('new-expense');
  };

  const handleStartServerSession = async (passcode?: string) => {
    const created = await createServerSession({
      displayName: state.settings.currentUserName || 'Dispositivo local',
      passcode,
      baseUrl: state.settings.publicServerUrl,
    });
    setSessionToken(created.token);
    setServerSession(created.session);
  };

  const handleCloseServerSession = async () => {
    if (sessionToken) {
      await revokeServerSession(sessionToken, state.settings.publicServerUrl);
    }
    setSessionToken(null);
    setServerSession(null);
  };

  const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
    { id: 'new-expense', label: 'Nuevo Gasto' },
    { id: 'overview', label: 'Resumen' },
    { id: 'ledger', label: 'Gastos e Ingresos' },
    { id: 'monthly', label: 'Saldo Mensual' },
    { id: 'chat', label: 'Chat Rápido' },
    { id: 'settings', label: 'Ajustes' },
  ];

  const renderEmptyGroupsPrompt = () => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-4 my-6">
      <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
        <FolderPlus className="w-6 h-6" />
      </div>
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Hola, {state.settings.currentUserName}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Tus datos y tu teléfono ({state.settings.currentUserPhone}) están guardados en local. Crea tu primer grupo de amigos, pareja o familia para empezar a dividir cuentas.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => {
            setEditingGroup(null);
            setGroupModalOpen(true);
          }}
          className="py-2.5 px-5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Crear primer grupo
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => setActiveTab('new-expense')}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 font-display"
        >
          <img
            src="/app-icon.png"
            alt="Icono de la aplicación"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <span>Pagamultas</span>
        </button>

        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-teal-700 dark:border-teal-400 text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          {activeTab !== 'new-expense' ? (
            <button
              type="button"
              onClick={() => setActiveTab('new-expense')}
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Nuevo Gasto
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingGroup(null);
                setGroupModalOpen(true);
              }}
              className="py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Nuevo Grupo
            </button>
          )}
        </div>
      </header>

      {/* Mobile Navigation Bar */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 px-1 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 ${
                active
                  ? 'border-teal-700 dark:border-teal-400 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Mobile Compact Group Switcher */}
      <div className="lg:hidden bg-slate-100/70 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 overflow-x-auto">
          {state.groups.map((grp) => {
            const isSelected = grp.id === activeGroup?.id;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setState((prev) => ({ ...prev, activeGroupId: grp.id }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isSelected
                    ? 'bg-teal-700 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {grp.name}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingGroup(null);
            setGroupModalOpen(true);
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0"
        >
          + Grupo
        </button>
      </div>

      {/* Workspace Body: Sidebar + Main Viewport */}
      <div className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-8">
        <aside className="order-2 lg:order-1 lg:w-64 shrink-0 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Grupos habituales y familias
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingGroup(null);
                  setGroupModalOpen(true);
                }}
                aria-label="Crear nuevo grupo"
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-0.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Nuevo
              </button>
            </div>

            {state.groups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aún no hay grupos creados en este dispositivo.
              </p>
            ) : (
              <div className="space-y-1">
                {state.groups.map((grp) => {
                  const isSelected = grp.id === activeGroup?.id;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => {
                        setState((prev) => ({ ...prev, activeGroupId: grp.id }));
                        if (activeTab === 'settings') setActiveTab('overview');
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors flex items-center justify-between ${
                        isSelected
                          ? 'bg-teal-700 text-white font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="truncate">{grp.name}</span>
                      <span
                        className={`text-xs font-mono shrink-0 ml-2 ${
                          isSelected ? 'text-teal-100' : 'text-slate-400'
                        }`}
                      >
                        {grp.currency}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Workspace Shortcuts */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
              Accesos rápidos
            </p>
            {activeGroup && (
              <button
                type="button"
                onClick={() => {
                  setIncomingQrSession(null);
                  setQrModalOpen(true);
                }}
                className="w-full py-2 px-3 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <QrCode className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Compartir cuenta por QR
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className="w-full py-2 px-3 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
            >
              <Wallet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Ver gastos e ingresos
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('monthly')}
              className="w-full py-2 px-3 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
            >
              <Receipt className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Saldo mensual y PDF
            </button>
            {activeGroup && (
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className="w-full py-2 px-3 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Chat de voz y texto
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  theme: state.settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              className="w-full py-2 px-3 rounded-lg text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
            >
              {state.settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
              {state.settings.theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            </button>
          </div>

          {/* Active Viewer indicator for Gift Mode + Settings link */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            {activeGroup && (
              <>
                <label
                  htmlFor="sidebar-viewer-select"
                  className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  Viendo como (Modo Regalo)
                </label>
                <select
                  id="sidebar-viewer-select"
                  value={activeViewerId}
                  onChange={(e) => handleChangeViewer(activeGroup.id, e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                >
                  {activeGroup.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 pt-1"
            >
              <Settings className="w-3.5 h-3.5" />
              Perfil, retención y ajustes
            </button>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="order-1 lg:order-2 flex-1 min-w-0">
          {activeTab === 'new-expense' && (
            <NewExpenseView
              groups={state.groups}
              activeGroup={activeGroup}
              currentUserName={state.settings.currentUserName}
              currentUserPhone={state.settings.currentUserPhone}
              defaultCurrency={state.settings.defaultCurrency}
              publicServerUrl={state.settings.publicServerUrl}
              onUpdateProfile={handleUpdateProfile}
              onUpdateServerUrl={(url) =>
                handleUpdateSettings({ publicServerUrl: url })
              }
              onSelectGroup={(groupId) =>
                setState((prev) => ({ ...prev, activeGroupId: groupId }))
              }
              onSaveGroup={handleSaveGroup}
              onAddMemberToGroup={handleAddMemberToGroup}
              onSaveExpense={handleSaveExpense}
              onOpenOverview={() => setActiveTab('overview')}
            />
          )}

          {activeTab === 'overview' &&
            (activeGroup ? (
              <OverviewView
                group={activeGroup}
                expenses={state.expenses}
                settlements={state.settlements}
                viewerId={activeViewerId}
                publicServerUrl={state.settings.publicServerUrl}
                groupByFamily={state.settings.groupByFamily}
                onToggleGroupByFamily={(val) =>
                  handleUpdateSettings({ groupByFamily: val })
                }
                onEditExpense={(exp) => {
                  setEditingExpense(exp);
                  setExpenseModalOpen(true);
                }}
                onDeleteExpense={handleDeleteExpense}
                onOpenSettlement={(fromId, toId, amount) => {
                  setSettlementPreset({ fromId, toId, amount });
                  setSettlementModalOpen(true);
                }}
                onOpenQr={() => {
                  setIncomingQrSession(null);
                  setQrModalOpen(true);
                }}
                onOpenEditGroup={() => {
                  setEditingGroup(activeGroup);
                  setGroupModalOpen(true);
                }}
              />
            ) : (
              renderEmptyGroupsPrompt()
            ))}

          {activeTab === 'ledger' && (
            <LedgerView
              groups={state.groups}
              expenses={state.expenses}
              settlements={state.settlements}
              viewerByGroup={state.activeViewerByGroup}
              retentionMonths={state.settings.retentionMonths}
              expiredCount={expiredSummary.totalExpired}
              onPruneOldData={handlePruneOldData}
              onOpenSettlement={() => {
                if (!activeGroup) {
                  setEditingGroup(null);
                  setGroupModalOpen(true);
                  return;
                }
                setSettlementPreset({});
                setSettlementModalOpen(true);
              }}
              onDeleteSettlement={handleDeleteSettlement}
            />
          )}

          {activeTab === 'monthly' && (
            <MonthlyView
              groups={state.groups}
              expenses={state.expenses}
              settlements={state.settlements}
              viewerByGroup={state.activeViewerByGroup}
              defaultCurrency={state.settings.defaultCurrency}
              userName={state.settings.currentUserName}
              visibleColumns={state.settings.visibleMonthlyColumns}
              onChangeVisibleColumns={(cols) =>
                handleUpdateSettings({ visibleMonthlyColumns: cols })
              }
            />
          )}

          {activeTab === 'chat' &&
            (activeGroup ? (
              <SmartChatView
                group={activeGroup}
                expenses={state.expenses}
                settlements={state.settlements}
                viewerId={activeViewerId}
                onAddExpense={handleSaveExpense}
                onAddSettlement={handleSaveSettlement}
              />
            ) : (
              renderEmptyGroupsPrompt()
            ))}

          {activeTab === 'settings' && (
            <SettingsView
              state={state}
              activeGroup={activeGroup}
              activeViewerId={activeViewerId}
              onUpdateSettings={handleUpdateSettings}
              onUpdateProfile={handleUpdateProfile}
              onChangeViewer={handleChangeViewer}
              onLockNow={() => setIsUnlocked(false)}
              onPruneOldData={handlePruneOldData}
              onResetLocalData={handleResetLocalData}
              serverHealth={serverHealth}
              serverSession={serverSession}
              onStartServerSession={handleStartServerSession}
              onCloseServerSession={handleCloseServerSession}
            />
          )}
        </main>
      </div>

      {/* Group Modal always available */}
      <GroupModal
        isOpen={groupModalOpen}
        editingGroup={editingGroup}
        defaultCurrency={state.settings.defaultCurrency}
        currentUserName={state.settings.currentUserName}
        currentUserPhone={state.settings.currentUserPhone}
        onClose={() => {
          setGroupModalOpen(false);
          setEditingGroup(null);
        }}
        onSave={handleSaveGroup}
      />

      {/* Group-dependent Modals */}
      {activeGroup && (
        <>
          <ExpenseModal
            isOpen={expenseModalOpen}
            group={activeGroup}
            editingExpense={editingExpense}
            onClose={() => {
              setExpenseModalOpen(false);
              setEditingExpense(null);
            }}
            onSave={handleSaveExpense}
          />

          <SettlementModal
            isOpen={settlementModalOpen}
            group={activeGroup}
            initialFromId={settlementPreset.fromId}
            initialToId={settlementPreset.toId}
            initialAmount={settlementPreset.amount}
            onClose={() => setSettlementModalOpen(false)}
            onSave={handleSaveSettlement}
          />

          <QrSplitModal
            isOpen={qrModalOpen}
            group={activeGroup}
            publicServerUrl={state.settings.publicServerUrl}
            incomingSession={incomingQrSession}
            onClose={() => {
              setQrModalOpen(false);
              setIncomingQrSession(null);
            }}
            onAddManualMember={(name, phone) =>
              handleAddManualMemberToActiveGroup(name, phone) ?? {
                id: `m-${Date.now()}`,
                name,
                ...(phone?.trim() ? { phone: phone.trim() } : {}),
              }
            }
            onSaveSplitExpense={handleSaveExpense}
          />
        </>
      )}

      <EventJoinModal
        session={joiningQrSession}
        publicServerUrl={state.settings.publicServerUrl}
        initialName={state.settings.currentUserName}
        initialPhone={state.settings.currentUserPhone}
        onClose={() => {
          setJoiningQrSession(null);
          if (typeof window !== 'undefined' && window.history.replaceState) {
            const url = new URL(window.location.href);
            url.searchParams.delete('join');
            window.history.replaceState({}, '', url.toString());
          }
        }}
        onJoinedLocally={({ session, name, phone }) => {
          handleUpdateProfile(name, phone);
          setState((prev) => {
            const exists = prev.groups.some((g) => g.id === session.groupId);
            if (exists) {
              return {
                ...prev,
                activeGroupId: session.groupId,
                groups: prev.groups.map((g) => {
                  if (g.id !== session.groupId) return g;
                  const already = g.members.some(
                    (m) => m.name.trim().toLowerCase() === name.toLowerCase()
                  );
                  if (already) return g;
                  return {
                    ...g,
                    members: [
                      ...g.members,
                      {
                        id: `m-${Date.now()}`,
                        name,
                        ...(phone ? { phone } : {}),
                        isCurrentUser: true,
                      },
                    ],
                  };
                }),
              };
            }

            const newMembers: Member[] = [];
            if (session.hostName) {
              newMembers.push({
                id: session.hostId || 'm-host',
                name: session.hostName,
                ...(session.hostPhone ? { phone: session.hostPhone } : {}),
              });
            }
            newMembers.push({
              id: `m-self-${Date.now()}`,
              name,
              ...(phone ? { phone } : {}),
              isCurrentUser: true,
            });
            const joinedGroup: Group = {
              id: session.groupId,
              name: session.groupName || session.title || 'Evento QR',
              type: 'friends',
              currency: session.currency,
              members: newMembers,
              families: [],
              createdAt: new Date().toISOString(),
            };
            return {
              ...prev,
              activeGroupId: joinedGroup.id,
              groups: [...prev.groups, joinedGroup],
            };
          });
        }}
      />

      <PaymentConfirmModal
        payload={incomingPayPayload}
        onClose={() => setIncomingPayPayload(null)}
        onConfirmPaid={handleConfirmPayLink}
      />
    </div>
  );
}
