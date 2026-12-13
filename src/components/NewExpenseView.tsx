import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Gift,
  Globe,
  Loader2,
  Phone,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  ScanLine,
  UserPlus,
  Users,
} from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { fetchEventAttendees } from '../services/storage';
import type {
  CategoryId,
  CurrencyCode,
  EventAttendee,
  Expense,
  Group,
  Member,
  QuickQrSession,
  SplitMode,
} from '../types/finance';
import { calculateExpenseShares } from '../utils/calculations';
import { CATEGORY_LIST } from '../utils/categories';
import { convertCurrency, CURRENCY_LIST, formatMoney } from '../utils/currency';
import { recognizeReceiptImage } from '../utils/receiptOcr';
import { normalizePublicServerUrl, resolveShareOrigin } from '../utils/serverUrl';
import { decodeAttendeeCheckinToken, encodeQrJoinUrl } from '../utils/shareLinks';

interface NewExpenseViewProps {
  groups: Group[];
  activeGroup?: Group;
  currentUserName: string;
  currentUserPhone: string;
  defaultCurrency: CurrencyCode;
  publicServerUrl: string;
  onUpdateProfile: (name: string, phone: string) => void;
  onUpdateServerUrl: (url: string) => void;
  onSelectGroup: (groupId: string) => void;
  onSaveGroup: (group: Group) => void;
  onAddMemberToGroup: (groupId: string, name: string, phone?: string) => Member;
  onSaveExpense: (expense: Expense) => void;
  onOpenOverview: () => void;
}

interface DraftPerson {
  id: string;
  name: string;
  phone?: string;
  isCurrentUser?: boolean;
  source?: 'local' | 'qr';
}

export const NewExpenseView: React.FC<NewExpenseViewProps> = ({
  groups,
  activeGroup,
  currentUserName,
  currentUserPhone,
  defaultCurrency,
  publicServerUrl,
  onUpdateProfile,
  onUpdateServerUrl,
  onSelectGroup,
  onSaveGroup,
  onAddMemberToGroup,
  onSaveExpense,
  onOpenOverview,
}) => {
  const [creatingNewEvent, setCreatingNewEvent] = useState(groups.length === 0);
  const [eventName, setEventName] = useState('Cuenta compartida');
  const [hostNameDraft, setHostNameDraft] = useState(currentUserName);
  const [hostPhoneDraft, setHostPhoneDraft] = useState(currentUserPhone);

  // Draft people list when creating an ad-hoc event before a group is saved
  const [draftPeople, setDraftPeople] = useState<DraftPerson[]>(() => [
    {
      id: 'm-host',
      name: currentUserName.trim() || 'Yo',
      phone: currentUserPhone.trim() || undefined,
      isCurrentUser: true,
      source: 'local',
    },
  ]);

  const [eventSessionId, setEventSessionId] = useState<string>(
    () => `evt-${Date.now().toString(36)}`
  );

  // Expense form state
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(
    activeGroup?.currency ?? defaultCurrency
  );
  const [category, setCategory] = useState<CategoryId>('bares');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paidById, setPaidById] = useState<string>('');
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [exactStrs, setExactStrs] = useState<Record<string, string>>({});
  const [fixedStrs, setFixedStrs] = useState<Record<string, string>>({});
  const [isGift, setIsGift] = useState(false);
  const [giftForId, setGiftForId] = useState('');
  const [notes, setNotes] = useState('');

  // Manual friend addition (Name + Phone)
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');

  // Receipt OCR
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrCandidates, setOcrCandidates] = useState<number[]>([]);
  const [ocrRawText, setOcrRawText] = useState('');

  // QR Event Registration & Server URL
  const [serverUrlInput, setServerUrlInput] = useState(publicServerUrl);
  const [serverUrlSavedMsg, setServerUrlSavedMsg] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [syncingQr, setSyncingQr] = useState(false);
  const [qrRegisteredCount, setQrRegisteredCount] = useState(0);
  const [checkinInput, setCheckinInput] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const syncedAttendeeKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setServerUrlInput(publicServerUrl);
  }, [publicServerUrl]);

  useEffect(() => {
    if (groups.length === 0) {
      setCreatingNewEvent(true);
    }
  }, [groups.length]);

  // Keep host draft synced into first draft member
  useEffect(() => {
    setDraftPeople((prev) =>
      prev.map((p) =>
        p.isCurrentUser
          ? {
              ...p,
              name: hostNameDraft.trim() || 'Yo',
              phone: hostPhoneDraft.trim() || undefined,
            }
          : p
      )
    );
  }, [hostNameDraft, hostPhoneDraft]);

  const effectiveMembers: DraftPerson[] = useMemo(() => {
    if (!creatingNewEvent && activeGroup) {
      return activeGroup.members.map((m) => ({
        id: m.id,
        name: m.name,
        phone: m.phone,
        isCurrentUser: m.isCurrentUser,
      }));
    }
    return draftPeople;
  }, [creatingNewEvent, activeGroup, draftPeople]);

  const targetCurrency: CurrencyCode =
    !creatingNewEvent && activeGroup ? activeGroup.currency : currency;

  // Ensure paidById and participantIds stay valid when switching mode/group
  useEffect(() => {
    const memberIds = effectiveMembers.map((m) => m.id);
    if (memberIds.length === 0) return;

    setPaidById((prev) => {
      if (prev && memberIds.includes(prev)) return prev;
      return effectiveMembers.find((m) => m.isCurrentUser)?.id ?? memberIds[0];
    });

    setParticipantIds((prev) => {
      const valid = prev.filter((id) => memberIds.includes(id));
      return valid.length > 0 ? valid : memberIds;
    });

    if (!creatingNewEvent && activeGroup) {
      setCurrency(activeGroup.currency);
    }
  }, [creatingNewEvent, activeGroup?.id, effectiveMembers.length]);

  const parsedAmount = useMemo(() => {
    const num = parseFloat(amountStr.replace(',', '.'));
    return Number.isNaN(num) ? 0 : Math.max(0, num);
  }, [amountStr]);

  const amountInGroupCurrency = useMemo(() => {
    if (parsedAmount <= 0) return 0;
    return convertCurrency(parsedAmount, currency, targetCurrency);
  }, [parsedAmount, currency, targetCurrency]);

  const effectiveParticipants = useMemo(() => {
    let list = participantIds;
    if (isGift && giftForId) {
      list = list.filter((id) => id !== giftForId);
    }
    if (splitMode === 'for_other') {
      const others = list.filter((id) => id !== paidById);
      if (others.length > 0) return others;
    }
    return list;
  }, [participantIds, isGift, giftForId, splitMode, paidById]);

  const previewShares = useMemo(() => {
    const exactNums: Record<string, number> = {};
    for (const [k, v] of Object.entries(exactStrs)) {
      const n = parseFloat(v.replace(',', '.'));
      if (!Number.isNaN(n) && n >= 0) exactNums[k] = n;
    }
    const fixedNums: Record<string, number> = {};
    for (const [k, v] of Object.entries(fixedStrs)) {
      const n = parseFloat(v.replace(',', '.'));
      if (!Number.isNaN(n) && n > 0) fixedNums[k] = n;
    }
    return calculateExpenseShares({
      totalAmount: amountInGroupCurrency,
      splitMode,
      participantIds: effectiveParticipants,
      paidById,
      exactAmounts: exactNums,
      fixedAmounts: fixedNums,
    });
  }, [amountInGroupCurrency, splitMode, effectiveParticipants, paidById, exactStrs, fixedStrs]);

  const shareOrigin = useMemo(
    () => resolveShareOrigin(publicServerUrl),
    [publicServerUrl]
  );

  const qrSessionPayload: QuickQrSession = useMemo(() => {
    const currentGroupId = !creatingNewEvent && activeGroup ? activeGroup.id : eventSessionId;
    const currentGroupName =
      !creatingNewEvent && activeGroup
        ? activeGroup.name
        : eventName.trim() || 'Evento compartido';
    return {
      id: eventSessionId,
      title: title.trim() || currentGroupName,
      groupId: currentGroupId,
      groupName: currentGroupName,
      hostId: paidById || effectiveMembers[0]?.id || 'm-host',
      hostName: hostNameDraft.trim() || effectiveMembers[0]?.name || 'Anfitrión',
      hostPhone: hostPhoneDraft.trim() || undefined,
      amount: parsedAmount,
      currency,
      category,
      participantIds: effectiveParticipants,
      createdAt: new Date().toISOString(),
    };
  }, [
    creatingNewEvent,
    activeGroup,
    eventSessionId,
    eventName,
    title,
    paidById,
    effectiveMembers,
    hostNameDraft,
    hostPhoneDraft,
    parsedAmount,
    currency,
    category,
    effectiveParticipants,
  ]);

  const shareUrl = useMemo(
    () => encodeQrJoinUrl(qrSessionPayload, shareOrigin),
    [qrSessionPayload, shareOrigin]
  );

  useEffect(() => {
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [shareUrl]);

  const mergeRegisteredAttendee = (name: string, phone?: string) => {
    const cleanName = name.trim();
    const cleanPhone = (phone ?? '').trim();
    if (!cleanName) return;

    const dedupKey = cleanPhone
      ? `tel:${cleanPhone.replace(/\s+/g, '')}`
      : `name:${cleanName.toLowerCase()}`;
    if (syncedAttendeeKeysRef.current.has(dedupKey)) return;

    const alreadyInList = effectiveMembers.some((m) => {
      if (cleanPhone && m.phone) {
        return m.phone.replace(/\s+/g, '') === cleanPhone.replace(/\s+/g, '');
      }
      return m.name.trim().toLowerCase() === cleanName.toLowerCase();
    });

    if (alreadyInList) {
      syncedAttendeeKeysRef.current.add(dedupKey);
      return;
    }

    syncedAttendeeKeysRef.current.add(dedupKey);
    if (!creatingNewEvent && activeGroup) {
      const created = onAddMemberToGroup(activeGroup.id, cleanName, cleanPhone || undefined);
      setParticipantIds((prev) => Array.from(new Set([...prev, created.id])));
    } else {
      const id = `m-qr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setDraftPeople((prev) => [
        ...prev,
        {
          id,
          name: cleanName,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          source: 'qr',
        },
      ]);
      setParticipantIds((prev) => Array.from(new Set([...prev, id])));
    }
  };

  const syncEventAttendees = async (manual = false) => {
    if (manual) setSyncingQr(true);
    try {
      const attendees: EventAttendee[] = await fetchEventAttendees(
        eventSessionId,
        publicServerUrl
      );
      setQrRegisteredCount(attendees.length);
      for (const att of attendees) {
        mergeRegisteredAttendee(att.name, att.phone);
      }
    } finally {
      if (manual) setSyncingQr(false);
    }
  };

  // Live poll ephemeral server check-ins every 3.5s while user is on the screen
  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (!active) return;
      await syncEventAttendees(false);
    };
    const timer = setInterval(poll, 3500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [eventSessionId, publicServerUrl, creatingNewEvent, activeGroup?.id]);

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setOcrLoading(true);
    setOcrProgress(0);
    try {
      const result = await recognizeReceiptImage(file, (p) => setOcrProgress(p));
      setOcrRawText(result.rawText);
      setOcrCandidates(result.candidates);
      if (result.total !== null) {
        setAmountStr(result.total.toFixed(2));
        if (!title.trim()) {
          setTitle('Ticket escaneado');
        }
      } else {
        setError(
          'No se detectó un total claro en la foto. Puedes introducir el total manualmente.'
        );
      }
    } catch {
      setError('Error al leer la foto del ticket. Introduce el total manualmente.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleAddManualPerson = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim();
    const cleanPhone = manualPhone.trim();
    if (!cleanName) {
      setError('Escribe al menos el nombre de la persona para añadirla.');
      return;
    }
    setError(null);

    if (!creatingNewEvent && activeGroup) {
      const created = onAddMemberToGroup(activeGroup.id, cleanName, cleanPhone || undefined);
      setParticipantIds((prev) => Array.from(new Set([...prev, created.id])));
    } else {
      const newId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setDraftPeople((prev) => [
        ...prev,
        {
          id: newId,
          name: cleanName,
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          source: 'local',
        },
      ]);
      setParticipantIds((prev) => Array.from(new Set([...prev, newId])));
    }
    setManualName('');
    setManualPhone('');
  };

  const handleImportOfflineCheckin = () => {
    setError(null);
    const decoded = decodeAttendeeCheckinToken(checkinInput);
    if (!decoded) {
      setError('El código o enlace de registro (?checkin=) no es válido.');
      return;
    }
    mergeRegisteredAttendee(decoded.name, decoded.phone);
    setCheckinInput('');
  };

  const handleQrCheckinImageScan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          const decoded = decodeAttendeeCheckinToken(code.data);
          if (decoded) {
            mergeRegisteredAttendee(decoded.name, decoded.phone);
            return;
          }
        }
        setError('No se detectó un QR de registro de amigo válido en la imagen.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveServerUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePublicServerUrl(serverUrlInput);
    if (!normalized) {
      setServerUrlSavedMsg('La dirección debe empezar por https:// o http://');
      return;
    }
    setServerUrlInput(normalized);
    onUpdateServerUrl(normalized);
    setServerUrlSavedMsg(`QR actualizado con ${normalized}`);
    setTimeout(() => setServerUrlSavedMsg(null), 2500);
  };

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveNewExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedBanner(null);

    if (parsedAmount <= 0) {
      setError('Introduce el total del ticket manualmente o escanéalo antes de guardar.');
      return;
    }
    if (effectiveParticipants.length === 0) {
      setError('Selecciona o añade al menos una persona involucrada.');
      return;
    }

    if (splitMode === 'exact') {
      const sumExact = Object.values(previewShares).reduce((a, b) => a + b, 0);
      if (Math.abs(sumExact - amountInGroupCurrency) > 0.05) {
        setError(
          `La suma de importes (${formatMoney(sumExact, targetCurrency)}) no coincide con el total (${formatMoney(amountInGroupCurrency, targetCurrency)}).`
        );
        return;
      }
    }

    if (splitMode === 'fixed_plus_equal') {
      const fixedSum = effectiveParticipants.reduce((acc, id) => {
        const val = parseFloat((fixedStrs[id] ?? '0').replace(',', '.'));
        return acc + (Number.isNaN(val) ? 0 : Math.max(0, val));
      }, 0);
      if (fixedSum > amountInGroupCurrency + 0.01) {
        setError('Las partes fijas superan el importe total del ticket.');
        return;
      }
    }

    if (isGift && !giftForId) {
      setError('En Modo Regalo debes indicar quién es la persona regalada.');
      return;
    }

    const cleanHostName = hostNameDraft.trim();
    const cleanHostPhone = hostPhoneDraft.trim();
    if (cleanHostName || cleanHostPhone) {
      onUpdateProfile(cleanHostName || currentUserName || 'Yo', cleanHostPhone);
    }

    let targetGroupId = activeGroup?.id ?? '';
    if (creatingNewEvent || !activeGroup) {
      targetGroupId = `grp-${Date.now()}`;
      const newGroup: Group = {
        id: targetGroupId,
        name: eventName.trim() || title.trim() || 'Cuenta compartida',
        type: 'friends',
        currency,
        members: effectiveMembers.map((m) => ({
          id: m.id,
          name: m.name,
          ...(m.phone ? { phone: m.phone } : {}),
          ...(m.isCurrentUser ? { isCurrentUser: true } : {}),
        })),
        families: [],
        createdAt: new Date().toISOString(),
      };
      onSaveGroup(newGroup);
      setCreatingNewEvent(false);
    }

    const fixedAmounts: Record<string, number> = {};
    if (splitMode === 'fixed_plus_equal') {
      for (const id of effectiveParticipants) {
        const val = parseFloat((fixedStrs[id] ?? '0').replace(',', '.'));
        if (!Number.isNaN(val) && val > 0) {
          fixedAmounts[id] = val;
        }
      }
    }

    const finalTitle = title.trim() || eventName.trim() || 'Gasto compartido';
    onSaveExpense({
      id: `exp-${Date.now()}`,
      groupId: targetGroupId,
      title: finalTitle,
      amount: parsedAmount,
      currency,
      amountInGroupCurrency,
      category,
      date,
      paidById: paidById || effectiveMembers[0]?.id || 'm-host',
      splitMode,
      participantIds: effectiveParticipants,
      shares: previewShares,
      fixedAmounts: Object.keys(fixedAmounts).length > 0 ? fixedAmounts : undefined,
      isGift,
      giftForId: isGift ? giftForId : undefined,
      notes: notes.trim() || undefined,
      receiptText: ocrRawText || undefined,
      createdAt: new Date().toISOString(),
    });

    setSavedBanner(`Gasto "${finalTitle}" guardado y repartido correctamente.`);
    setTitle('');
    setAmountStr('');
    setOcrCandidates([]);
    setOcrRawText('');
    setNotes('');
    setEventSessionId(`evt-${Date.now().toString(36)}`);
    syncedAttendeeKeysRef.current.clear();
  };

  const perPersonEqual =
    effectiveParticipants.length > 0 && amountInGroupCurrency > 0
      ? amountInGroupCurrency / effectiveParticipants.length
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Heading */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display">
            Nuevo gasto y registro por QR
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Introduce el total o escanea el ticket, añade amigos a mano con su teléfono o deja que se registren escaneando el QR del evento.
          </p>
        </div>

        {groups.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenOverview}
              className="py-2 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Ver saldos y resumen
            </button>
          </div>
        )}
      </div>

      {savedBanner && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex flex-wrap items-center justify-between gap-3 text-sm text-teal-900 dark:text-teal-200"
        >
          <span>{savedBanner}</span>
          <button
            type="button"
            onClick={onOpenOverview}
            className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
          >
            Ir a saldos y Bizum
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Ticket + Expense Details + Manual Name/Phone */}
        <form
          onSubmit={handleSaveNewExpense}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
        >
          {/* Event / Group + Your quick info */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="sm:col-span-6">
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="new-exp-event"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Evento / Grupo
                </label>
                {groups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreatingNewEvent((v) => !v)}
                    className="text-xs text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    {creatingNewEvent ? 'Usar grupo existente' : '+ Nuevo evento'}
                  </button>
                )}
              </div>
              {!creatingNewEvent && groups.length > 0 ? (
                <select
                  id="new-exp-event"
                  value={activeGroup?.id ?? ''}
                  onChange={(e) => onSelectGroup(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.members.length} personas)
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="new-exp-event"
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Ej. Cena viernes, Bar centro..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              )}
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="new-exp-host-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tu nombre
              </label>
              <input
                id="new-exp-host-name"
                type="text"
                value={hostNameDraft}
                onChange={(e) => setHostNameDraft(e.target.value)}
                placeholder="Ej. Miguel"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="new-exp-host-phone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Tu teléfono
              </label>
              <input
                id="new-exp-host-phone"
                type="tel"
                value={hostPhoneDraft}
                onChange={(e) => setHostPhoneDraft(e.target.value)}
                placeholder="Ej. 612345678"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Ticket Concept + Total + Currency */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-6">
              <label
                htmlFor="new-exp-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Concepto del ticket / gasto
              </label>
              <input
                id="new-exp-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Cena tapas, Rondas bar, Taxi..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="new-exp-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Total del ticket
              </label>
              <input
                id="new-exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-exp-currency"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Moneda
              </label>
              <select
                id="new-exp-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-2.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Scan Receipt Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2.5 min-w-0">
              <Receipt className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <div className="text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Escanear ticket (OCR en el dispositivo)
                </span>
                <p className="text-slate-500 dark:text-slate-400">
                  Haz una foto o sube el ticket para rellenar el total automáticamente.
                </p>
              </div>
            </div>
            <label className="cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
              {ocrLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Leyendo {ocrProgress}%
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  Escanear ticket
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleReceiptUpload}
                className="sr-only"
                disabled={ocrLoading}
              />
            </label>
          </div>

          {ocrCandidates.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Importes detectados:</span>
              {ocrCandidates.map((cand) => (
                <button
                  key={cand}
                  type="button"
                  onClick={() => setAmountStr(cand.toFixed(2))}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 font-mono hover:border-teal-600 text-slate-800 dark:text-slate-200"
                >
                  {formatMoney(cand, currency)}
                </button>
              ))}
            </div>
          )}

          {/* Category, Date, Payer */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-5">
              <label
                htmlFor="new-exp-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Categoría
              </label>
              <select
                id="new-exp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {CATEGORY_LIST.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="new-exp-date"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Fecha
              </label>
              <input
                id="new-exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="new-exp-payer"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Pagado por
              </label>
              <select
                id="new-exp-payer"
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {effectiveMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Split Modes */}
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Modalidad de reparto
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'equal', label: 'A escote (igual)' },
                  { id: 'exact', label: 'Cada uno lo suyo' },
                  { id: 'fixed_plus_equal', label: 'Fijo + resto igual' },
                  { id: 'for_other', label: 'Pagar por otro' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setSplitMode(mode.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    splitMode === mode.id
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          {/* Add person manually (Name + Phone) */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                Añadir amigo a mano (nombre y teléfono)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                id="new-exp-manual-name"
                type="text"
                aria-label="Nombre del amigo"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddManualPerson(e);
                  }
                }}
                placeholder="Nombre (ej. Lucía)"
                className="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
              <div className="sm:col-span-4 relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="new-exp-manual-phone"
                  type="tel"
                  aria-label="Teléfono del amigo"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddManualPerson(e);
                    }
                  }}
                  placeholder="Teléfono"
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={handleAddManualPerson}
                className="sm:col-span-3 py-2 px-3 rounded-lg bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium flex items-center justify-center gap-1.5 hover:opacity-90"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir
              </button>
            </div>
          </div>

          {/* Participants list */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                Personas en este gasto ({effectiveParticipants.length}/{effectiveMembers.length})
              </span>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setParticipantIds(effectiveMembers.map((m) => m.id))}
                  className="text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setParticipantIds([])}
                  className="text-slate-500 hover:underline"
                >
                  Ninguno
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-60 overflow-y-auto">
              {effectiveMembers.map((m) => {
                const isGiftTarget = isGift && giftForId === m.id;
                const isDisabledForOther = splitMode === 'for_other' && m.id === paidById;
                const checked = effectiveParticipants.includes(m.id);
                const computedShare = previewShares[m.id] ?? 0;

                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isGiftTarget || isDisabledForOther}
                        onChange={() => toggleParticipant(m.id)}
                        className="w-4 h-4 accent-teal-700 rounded"
                      />
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {m.name}
                      </span>
                      {m.phone && (
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {m.phone}
                        </span>
                      )}
                      {m.source === 'qr' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                          QR
                        </span>
                      )}
                    </label>

                    {splitMode === 'exact' && checked && (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Importe exacto de ${m.name}`}
                        value={exactStrs[m.id] ?? ''}
                        onChange={(e) =>
                          setExactStrs((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-24 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono text-xs"
                      />
                    )}

                    {splitMode === 'fixed_plus_equal' && checked && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          aria-label={`Aporte fijo de ${m.name}`}
                          value={fixedStrs[m.id] ?? ''}
                          onChange={(e) =>
                            setFixedStrs((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="Fijo"
                          className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono text-xs"
                        />
                        <span className="font-mono text-xs text-slate-500 w-16 text-right tabular-nums">
                          {formatMoney(computedShare, targetCurrency)}
                        </span>
                      </div>
                    )}

                    {(splitMode === 'equal' || splitMode === 'for_other') && (
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {checked ? formatMoney(computedShare, targetCurrency) : '—'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gift Mode & Notes */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isGift}
                onChange={(e) => {
                  setIsGift(e.target.checked);
                  if (e.target.checked && !giftForId) {
                    const candidate = effectiveMembers.find((m) => m.id !== paidById);
                    if (candidate) setGiftForId(candidate.id);
                  }
                }}
                className="w-4 h-4 accent-teal-700 rounded"
              />
              <Gift className="w-4 h-4 text-pink-600 dark:text-pink-400" />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Modo regalo (oculto para la persona regalada)
              </span>
            </label>

            {isGift && (
              <div>
                <label
                  htmlFor="new-exp-gift-for"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  ¿Quién recibe el regalo?
                </label>
                <select
                  id="new-exp-gift-for"
                  value={giftForId}
                  onChange={(e) => setGiftForId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">Selecciona una persona...</option>
                  {effectiveMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <input
              type="text"
              aria-label="Notas opcionales"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas opcionales (ej. mesa terraza, sin alcohol...)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="submit"
              className="w-full sm:w-auto py-2.5 px-6 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
            >
              Guardar gasto y calcular reparto
            </button>
          </div>
        </form>

        {/* Right 5 cols: Event QR Registration & Server URL */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <QrCode className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  QR de registro al evento
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tus amigos lo escanean para apuntarse con su nombre y teléfono.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => syncEventAttendees(true)}
              disabled={syncingQr}
              title="Actualizar amigos registrados por QR"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-4 h-4 ${syncingQr ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex flex-col items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Código QR para que los amigos se registren en este evento"
                className="w-52 h-52 rounded-lg border border-slate-200 bg-white p-2"
              />
            ) : (
              <div className="w-52 h-52 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs text-slate-500">
                Generando QR...
              </div>
            )}

            <div className="text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reparto estimado por persona
              </p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(perPersonEqual, targetCurrency)} / persona
              </p>
              {qrRegisteredCount > 0 && (
                <p className="text-xs text-teal-700 dark:text-teal-400 mt-0.5 font-medium">
                  {qrRegisteredCount} registrado{qrRegisteredCount === 1 ? '' : 's'} vía QR
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopyUrl}
              className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-teal-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedLink ? 'Enlace del evento copiado' : 'Copiar enlace de registro'}
            </button>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center break-all">
              URL del QR: <span className="font-mono">{shareOrigin}</span>
            </p>
          </div>

          {/* Public server URL field directly accessible */}
          <form
            onSubmit={handleSaveServerUrl}
            className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2"
          >
            <label
              htmlFor="new-exp-server-url"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              Dirección del servidor
            </label>
            <div className="flex gap-2">
              <input
                id="new-exp-server-url"
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://cuentas.aescote.es"
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Aplicar
              </button>
            </div>
            {serverUrlSavedMsg && (
              <p className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                {serverUrlSavedMsg}
              </p>
            )}
          </form>

          {/* Offline friend check-in fallback */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <label className="cursor-pointer w-full py-2 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 hover:border-teal-600">
              <ScanLine className="w-3.5 h-3.5" />
              Escanear QR de registro de un amigo (modo offline)
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleQrCheckinImageScan}
                className="sr-only"
              />
            </label>

            <div className="flex gap-1.5">
              <input
                type="text"
                aria-label="Pegar enlace de registro de amigo"
                value={checkinInput}
                onChange={(e) => setCheckinInput(e.target.value)}
                placeholder="Pegar código ?checkin=..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="button"
                onClick={handleImportOfflineCheckin}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-xs font-medium"
              >
                Importar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
