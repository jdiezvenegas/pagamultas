import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Users, X } from 'lucide-react';
import type { CurrencyCode, FamilyUnit, Group, GroupType, Member } from '../types/finance';
import { CURRENCY_LIST } from '../utils/currency';

interface GroupModalProps {
  isOpen: boolean;
  editingGroup?: Group | null;
  defaultCurrency: CurrencyCode;
  currentUserName: string;
  currentUserPhone: string;
  onClose: () => void;
  onSave: (group: Group) => void;
}

export const GroupModal: React.FC<GroupModalProps> = ({
  isOpen,
  editingGroup,
  defaultCurrency,
  currentUserName,
  currentUserPhone,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(editingGroup?.name ?? '');
  const [type, setType] = useState<GroupType>(editingGroup?.type ?? 'friends');
  const [currency, setCurrency] = useState<CurrencyCode>(
    editingGroup?.currency ?? defaultCurrency
  );
  const [members, setMembers] = useState<Member[]>([]);
  const [families, setFamilies] = useState<FamilyUnit[]>(editingGroup?.families ?? []);
  const [newFamilyName, setNewFamilyName] = useState('');
  const [newFamilyMembers, setNewFamilyMembers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingGroup) {
      setName(editingGroup.name);
      setType(editingGroup.type);
      setCurrency(editingGroup.currency);
      setMembers(editingGroup.members);
      setFamilies(editingGroup.families);
    } else {
      setName('');
      setType('friends');
      setCurrency(defaultCurrency);
      setMembers([
        {
          id: `m-${Date.now()}-1`,
          name: currentUserName.trim() || 'Yo',
          phone: currentUserPhone.trim(),
          isCurrentUser: true,
        },
        { id: `m-${Date.now()}-2`, name: '', phone: '' },
      ]);
      setFamilies([]);
    }
    setNewFamilyName('');
    setNewFamilyMembers([]);
    setError(null);
  }, [isOpen, editingGroup, defaultCurrency, currentUserName, currentUserPhone]);

  if (!isOpen) return null;

  const handleAddMember = () => {
    setMembers((prev) => [
      ...prev,
      { id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: '', phone: '' },
    ]);
  };

  const handleRemoveMember = (id: string) => {
    if (members.length <= 2) return;
    setMembers((prev) => prev.filter((m) => m.id !== id));
    setFamilies((prev) =>
      prev
        .map((f) => ({ ...f, memberIds: f.memberIds.filter((mid) => mid !== id) }))
        .filter((f) => f.memberIds.length > 0)
    );
  };

  const handleAddFamily = () => {
    if (!newFamilyName.trim() || newFamilyMembers.length < 2) {
      setError('Para crear una familia o pareja indica un nombre y al menos 2 miembros.');
      return;
    }
    const famId = `fam-${Date.now()}`;
    setFamilies((prev) => [
      ...prev,
      { id: famId, name: newFamilyName.trim(), memberIds: newFamilyMembers },
    ]);
    setMembers((prev) =>
      prev.map((m) => (newFamilyMembers.includes(m.id) ? { ...m, familyId: famId } : m))
    );
    setNewFamilyName('');
    setNewFamilyMembers([]);
    setError(null);
  };

  const handleRemoveFamily = (famId: string) => {
    setFamilies((prev) => prev.filter((f) => f.id !== famId));
    setMembers((prev) =>
      prev.map((m) => (m.familyId === famId ? { ...m, familyId: undefined } : m))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validMembers = members
      .map((m) => ({ ...m, name: m.name.trim(), phone: m.phone?.trim() }))
      .filter((m) => m.name.length > 0);

    if (!name.trim()) {
      setError('Introduce un nombre para el grupo.');
      return;
    }
    if (validMembers.length < 2) {
      setError('Añade al menos 2 personas al grupo.');
      return;
    }
    if (!validMembers.some((m) => m.isCurrentUser)) {
      validMembers[0].isCurrentUser = true;
    }

    const validIds = new Set(validMembers.map((m) => m.id));
    const cleanedFamilies = families
      .map((f) => ({ ...f, memberIds: f.memberIds.filter((id) => validIds.has(id)) }))
      .filter((f) => f.memberIds.length >= 2);

    onSave({
      id: editingGroup?.id ?? `grp-${Date.now()}`,
      name: name.trim(),
      type,
      currency,
      members: validMembers,
      families: cleanedFamilies,
      createdAt: editingGroup?.createdAt ?? new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-modal-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="group-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editingGroup ? 'Editar grupo y familias' : 'Nuevo grupo o familia'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de grupo"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="group-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Nombre del grupo
              </label>
              <input
                id="group-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Cenas viernes, Viaje Asturias..."
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="group-currency"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Moneda base
              </label>
              <select
                id="group-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Tipo de grupo
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'friends', label: 'Amigos' },
                  { id: 'family', label: 'Familias / Parejas' },
                  { id: 'trip', label: 'Viaje' },
                  { id: 'home', label: 'Piso / Hogar' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setType(opt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    type === opt.id
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Participantes (nombre y teléfono opcional para Bizum/WhatsApp)
              </span>
              <button
                type="button"
                onClick={handleAddMember}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir persona
              </button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {members.map((m, idx) => (
                <div key={m.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`Nombre participante ${idx + 1}`}
                    value={m.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMembers((prev) =>
                        prev.map((item) => (item.id === m.id ? { ...item, name: val } : item))
                      );
                    }}
                    placeholder={`Persona ${idx + 1}`}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
                  />
                  <input
                    type="tel"
                    aria-label={`Teléfono Bizum de ${m.name || `participante ${idx + 1}`}`}
                    value={m.phone ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMembers((prev) =>
                        prev.map((item) => (item.id === m.id ? { ...item, phone: val } : item))
                      );
                    }}
                    placeholder="Teléfono Bizum"
                    className="w-36 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m.id)}
                    disabled={members.length <= 2}
                    aria-label={`Eliminar participante ${m.name || idx + 1}`}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Núcleos familiares o parejas (opcional)
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Agrupa parejas o familias para ver y liquidar sus saldos como una sola unidad.
            </p>

            {families.length > 0 && (
              <div className="space-y-2">
                {families.map((fam) => {
                  const names = fam.memberIds
                    .map((id) => members.find((m) => m.id === id)?.name || 'Miembro')
                    .join(' · ');
                  return (
                    <div
                      key={fam.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm"
                    >
                      <div>
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {fam.name}
                        </span>
                        <span className="text-slate-400 mx-2">·</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">{names}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFamily(fam.id)}
                        aria-label={`Eliminar familia ${fam.name}`}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Quitar
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
              <div className="sm:col-span-2 space-y-2">
                <input
                  type="text"
                  aria-label="Nombre de la familia o pareja"
                  value={newFamilyName}
                  onChange={(e) => setNewFamilyName(e.target.value)}
                  placeholder="Ej. Pareja o familia"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  {members
                    .filter((m) => m.name.trim())
                    .map((m) => {
                      const checked = newFamilyMembers.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setNewFamilyMembers((prev) =>
                              checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                            checked
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {m.name}
                        </button>
                      );
                    })}
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddFamily}
                className="py-2 px-3 rounded-lg border border-teal-700 text-teal-700 dark:text-teal-400 dark:border-teal-500 text-xs font-medium hover:bg-teal-50 dark:hover:bg-teal-950/40 whitespace-nowrap"
              >
                Crear familia
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium"
            >
              Guardar grupo
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
