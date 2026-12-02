import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Building2,
  Plus,
  Pencil,
  Power,
  Users,
  Trash2,
  Save,
  X,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { askConfirmation, notify } from '../lib/utils/ui';
import { Store, Membership, Role } from '../types';
import {
  listStores,
  listMemberships,
  upsertStore,
  setStoreStatus,
  setMembership,
  removeMembership,
} from '../lib/fleetClient';
import {
  StoreFormInput,
  StoreFormErrors,
  validateStoreForm,
  normalizeStoreForm,
  slugifyStoreId,
  ASSIGNABLE_ROLES,
} from '../lib/storeForm';

interface StoreAdminProps {
  orgId: string;
}

type Draft = StoreFormInput & { id?: string };

const EMPTY_DRAFT: Draft = { name: '', address: '', timezone: 'UTC', currency: '$' };

// memberships.user_id is a UUID referencing auth.users. The field takes free
// text, so a mistyped id used to reach the database and come back as an
// unexplained no-op.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FLD =
  'w-full bg-background border border-input focus:ring-1 focus:ring-ring text-foreground text-sm px-3 py-2 rounded-lg focus:outline-none placeholder:text-muted-foreground transition-colors';

/**
 * Central store & staff management (Phase 3). A super-admin can create, rename,
 * and suspend/activate stores, and manage each store's cloud memberships
 * (role per Supabase user). Every write is RLS-gated to a super-admin on the
 * backend; this screen is the convenience surface.
 */
export default function StoreAdmin({ orgId }: StoreAdminProps) {
  const { t } = useTranslation();
  const [stores, setStores] = useState<Store[]>([]);
  const [members, setMembers] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<StoreFormErrors>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [memberUserId, setMemberUserId] = useState('');
  const [memberRole, setMemberRole] = useState<Role>('cashier');

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [s, m] = await Promise.all([listStores(orgId), listMemberships(orgId)]);
      setStores(s);
      setMembers(m);
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [s, m] = await Promise.all([listStores(orgId), listMemberships(orgId)]);
        if (cancelled) return;
        setStores(s);
        setMembers(m);
      } catch (err) {
        console.error('Failed to load stores:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  const membersByStore = useMemo(() => {
    const map = new Map<string, Membership[]>();
    for (const m of members) {
      if (!m.storeId) continue; // org-wide super-admins aren't shown per store
      const list = map.get(m.storeId) ?? [];
      list.push(m);
      map.set(m.storeId, list);
    }
    return map;
  }, [members]);

  /**
   * Validates and saves the store form, creating a store or updating one. A
   * new store's id is derived from the org and name, so it stays readable in
   * the fleet views rather than being an opaque key.
   */
  const saveStore = async () => {
    if (!draft) return;
    const errs = validateStoreForm(draft);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    const norm = normalizeStoreForm(draft);
    const id =
      draft.id ??
      slugifyStoreId(
        `${orgId}-${norm.name}`,
        stores.map((s) => s.id),
      );
    const existing = stores.find((s) => s.id === id);
    const record: Store = {
      id,
      orgId,
      name: norm.name,
      address: norm.address,
      timezone: norm.timezone,
      currency: norm.currency,
      status: existing?.status ?? 'active',
      lastSeenAt: existing?.lastSeenAt ?? null,
      createdAt: existing?.createdAt ?? '',
    };
    setBusy(true);
    const ok = await upsertStore(record);
    setBusy(false);
    if (!ok) {
      notify(t('storeAdmin.saveFailed'), 'error');
      return;
    }
    setDraft(null);
    setErrors({});
    await reload();
  };

  /**
   * Suspends an active store, or reactivates a suspended one. Suspending asks
   * first — a suspended store's terminals stop syncing.
   */
  const toggleStatus = async (s: Store) => {
    if (
      s.status === 'active' &&
      !(await askConfirmation(t('storeAdmin.confirmSuspend', `Suspend ${s.name}?`)))
    ) {
      return;
    }
    setBusy(true);
    const ok = await setStoreStatus(s.id, s.status === 'active' ? 'suspended' : 'active');
    setBusy(false);
    if (!ok) notify(t('storeAdmin.statusFailed'), 'error');
    await reload();
  };

  /**
   * Grants a user access to one store in the given role. The id is checked
   * against the UUID shape first: the backend would reject anything else, and
   * a typo is much easier to explain here than as a failed round trip.
   */
  const addMember = async (storeId: string) => {
    const uid = memberUserId.trim();
    if (!uid) return;
    if (!UUID_RE.test(uid)) {
      notify(t('storeAdmin.invalidUserId'), 'error');
      return;
    }
    setBusy(true);
    const ok = await setMembership({ userId: uid, orgId, storeId, role: memberRole });
    setBusy(false);
    if (!ok) {
      notify(t('storeAdmin.memberFailed'), 'error');
      return;
    }
    setMemberUserId('');
    setMemberRole('cashier');
    await reload();
  };

  const changeRole = async (m: Membership, role: Role) => {
    if (!m.storeId) return;
    setBusy(true);
    const ok = await setMembership({ userId: m.userId, orgId, storeId: m.storeId, role });
    setBusy(false);
    if (!ok) notify(t('storeAdmin.memberFailed'), 'error');
    await reload();
  };

  /**
   * Revokes a user's access to one store, after confirmation.
   */
  const dropMember = async (m: Membership) => {
    if (!m.storeId) return;
    if (
      !(await askConfirmation(t('storeAdmin.confirmRemove', `Remove ${m.userId} from this store?`)))
    ) {
      return;
    }
    setBusy(true);
    const ok = await removeMembership(m.userId, orgId, m.storeId);
    setBusy(false);
    if (!ok) notify(t('storeAdmin.memberFailed'), 'error');
    await reload();
  };

  return (
    <div id="store-admin-root" className="flex-1 flex flex-col min-h-0 overflow-hidden p-6">
      <div className="mb-5 shrink-0 flex flex-wrap items-center justify-between gap-3">
        <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
          <h2 className="font-semibold tracking-tight text-foreground text-lg sm:text-xl flex items-center gap-2">
            <Building2 className="text-foreground" size={20} /> {t('storeAdmin.title')}
          </h2>
          <p className="text-muted-foreground text-xs mt-0.5">{t('storeAdmin.subtitle')}</p>
        </motion.div>
        <div className="flex items-center gap-2">
          <button
            onClick={reload}
            disabled={loading || busy}
            aria-label={t('fleet.refresh')}
            className="btn-secondary h-8 px-2.5 rounded-lg"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={() => {
              setDraft(EMPTY_DRAFT);
              setErrors({});
            }}
            className="btn-primary h-8 px-3 text-xs flex items-center gap-1.5"
          >
            <Plus size={14} /> {t('storeAdmin.addStore')}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-4 pe-1 pb-6">
        {/* New/edit store form */}
        {draft && (
          <div className="bg-card border border-border rounded-xl p-5 shadow-2xs">
            <h3 className="font-semibold text-foreground text-sm mb-4">
              {draft.id ? t('storeAdmin.editStore') : t('storeAdmin.newStore')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label={t('storeAdmin.name')}
                error={errors.name && t(`storeAdmin.err_${errors.name}`)}
              >
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className={FLD}
                  placeholder={t('storeAdmin.namePlaceholder')}
                />
              </Field>
              <Field label={t('storeAdmin.address')}>
                <input
                  value={draft.address ?? ''}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  className={FLD}
                />
              </Field>
              <Field
                label={t('storeAdmin.timezone')}
                error={errors.timezone && t(`storeAdmin.err_${errors.timezone}`)}
              >
                <input
                  value={draft.timezone}
                  onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                  className={FLD}
                  placeholder="Asia/Amman"
                />
              </Field>
              <Field
                label={t('storeAdmin.currency')}
                error={errors.currency && t(`storeAdmin.err_${errors.currency}`)}
              >
                <input
                  value={draft.currency}
                  onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
                  className={FLD}
                  placeholder="$"
                />
              </Field>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <button
                onClick={saveStore}
                disabled={busy}
                className="btn-primary h-8 px-3 text-xs flex items-center gap-1.5"
              >
                <Save size={13} /> {t('storeAdmin.save')}
              </button>
              <button
                onClick={() => {
                  setDraft(null);
                  setErrors({});
                }}
                className="btn-secondary h-8 px-3 text-xs flex items-center gap-1.5"
              >
                <X size={13} /> {t('storeAdmin.cancel')}
              </button>
            </div>
          </div>
        )}

        {/* Store list */}
        {stores.length === 0 && !loading ? (
          <div className="bg-card border border-border rounded-xl py-20 flex flex-col items-center justify-center text-muted-foreground gap-3">
            <Building2 size={36} className="opacity-20" />
            <p className="font-mono text-xs">{t('storeAdmin.noStores')}</p>
          </div>
        ) : (
          stores.map((s) => {
            const roster = membersByStore.get(s.id) ?? [];
            const expanded = expandedId === s.id;
            return (
              <div
                key={s.id}
                className="bg-card border border-border rounded-xl shadow-2xs overflow-hidden"
              >
                <div className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground truncate">
                        {s.name}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-md border ${
                          s.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                            : 'text-muted-foreground bg-secondary/60 border-border'
                        }`}
                      >
                        {t(`storeAdmin.status_${s.status}`)}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {s.currency} · {s.timezone} · {roster.length} {t('storeAdmin.membersLabel')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <IconBtn
                      title={t('storeAdmin.manageStaff')}
                      onClick={() => setExpandedId(expanded ? null : s.id)}
                      active={expanded}
                    >
                      <Users size={15} />
                    </IconBtn>
                    <IconBtn
                      title={t('storeAdmin.editStore')}
                      onClick={() =>
                        setDraft({
                          id: s.id,
                          name: s.name,
                          address: s.address ?? '',
                          timezone: s.timezone,
                          currency: s.currency,
                        })
                      }
                    >
                      <Pencil size={15} />
                    </IconBtn>
                    <IconBtn
                      title={
                        s.status === 'active' ? t('storeAdmin.suspend') : t('storeAdmin.activate')
                      }
                      onClick={() => toggleStatus(s)}
                      danger={s.status === 'active'}
                    >
                      <Power size={15} />
                    </IconBtn>
                  </div>
                </div>

                {/* Staff roster */}
                {expanded && (
                  <div className="border-t border-border px-5 py-3.5 bg-muted/20">
                    {roster.length === 0 ? (
                      <p className="text-[11px] font-mono text-muted-foreground mb-3">
                        {t('storeAdmin.noMembers')}
                      </p>
                    ) : (
                      <ul className="space-y-2 mb-4">
                        {roster.map((m) => (
                          <li key={m.userId} className="flex items-center justify-between gap-3">
                            <span
                              className="text-[11px] font-mono text-foreground truncate"
                              title={m.userId}
                            >
                              {m.userId.slice(0, 12)}…
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <select
                                aria-label={`${t('storeAdmin.roleLabel')} — ${m.userId}`}
                                value={m.role}
                                onChange={(e) => changeRole(m, e.target.value as Role)}
                                disabled={busy}
                                className="bg-background border border-input text-foreground text-[11px] font-medium px-2 py-1 rounded-md focus:outline-none focus:ring-1 focus:ring-ring"
                              >
                                {ASSIGNABLE_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {t(`storeAdmin.role_${r}`)}
                                  </option>
                                ))}
                              </select>
                              <IconBtn
                                title={t('storeAdmin.removeMember')}
                                onClick={() => dropMember(m)}
                                danger
                              >
                                <Trash2 size={13} />
                              </IconBtn>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    {/* Add member */}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={memberUserId}
                        onChange={(e) => setMemberUserId(e.target.value)}
                        aria-label={t('storeAdmin.userIdPlaceholder')}
                        placeholder={t('storeAdmin.userIdPlaceholder')}
                        className={`${FLD} flex-1 min-w-45 font-mono text-[11px] py-1.5`}
                      />
                      <select
                        aria-label={t('storeAdmin.roleLabel')}
                        value={memberRole}
                        onChange={(e) => setMemberRole(e.target.value as Role)}
                        className="bg-background border border-input text-foreground text-[11px] font-medium px-2 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-ring"
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {t(`storeAdmin.role_${r}`)}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => addMember(s.id)}
                        disabled={busy || !memberUserId.trim()}
                        className="btn-primary h-8 px-3 text-xs flex items-center gap-1.5"
                      >
                        <Plus size={13} /> {t('storeAdmin.addMember')}
                      </button>
                    </div>
                    <p className="text-[10px] font-mono text-muted-foreground mt-2 flex items-center gap-1.5">
                      <ShieldCheck size={12} className="text-muted-foreground" />
                      {t('storeAdmin.memberHint')}
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* RLS enforcement callout */}
        <div className="bg-card border border-border rounded-xl p-4 shadow-2xs">
          <h3 className="font-semibold text-foreground text-xs uppercase tracking-wider flex items-center gap-2 mb-1">
            <ShieldCheck size={14} className="text-foreground" /> {t('storeAdmin.rlsTitle')}
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t('storeAdmin.rlsBody')}{' '}
            <code className="font-mono text-foreground bg-muted px-1.5 py-0.5 rounded text-[11px]">
              src/db/multi-store-rls-enforce.sql
            </code>
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * A labelled form field with room for its validation message.
 */
function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <div className="mt-1">{children}</div>
      {error && <span className="text-[11px] font-mono text-destructive mt-1 block">{error}</span>}
    </label>
  );
}

/**
 * Square icon button used across the store rows, with a tooltip for the
 * action it performs and a danger variant for the destructive ones.
 */
function IconBtn({
  children,
  title,
  onClick,
  danger,
  active,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`size-8 rounded-lg flex items-center justify-center transition-colors ${
        active
          ? 'bg-secondary text-foreground'
          : danger
            ? 'text-muted-foreground hover:text-destructive hover:bg-destructive/10'
            : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60'
      }`}
    >
      {children}
    </button>
  );
}
