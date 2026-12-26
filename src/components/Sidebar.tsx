import {
  ShoppingBag,
  Package,
  History,
  Users,
  BarChart3,
  Settings,
  AlertTriangle,
  LogOut,
  Sun,
  Moon,
  QrCode,
  Clock,
  Building2,
  ChefHat,
  Grid3X3,
} from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import Logo from './Logo';
import { ScreenId, isScreenAvailable } from '../lib/access';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useSyncStatus, type SyncState } from '../lib/useSyncStatus';
import { useProductStore } from '../stores/productStore';
import { useKdsStore } from '../stores/kdsStore';
import { safeImageUrl } from '../lib/imageUrl';

interface SidebarProps {
  currentScreen: ScreenId;
  setScreen: (screen: ScreenId) => void;
  isSuperadmin?: boolean;
}

const NAV_ITEMS: Array<{ id: ScreenId; labelKey: string; icon: typeof ShoppingBag }> = [
  { id: 'register', labelKey: 'sidebar.register', icon: ShoppingBag },
  { id: 'tables', labelKey: 'sidebar.tables', icon: Grid3X3 },
  { id: 'kitchen', labelKey: 'sidebar.kitchen', icon: ChefHat },
  { id: 'dashboard', labelKey: 'sidebar.dashboard', icon: BarChart3 },
  { id: 'inventory', labelKey: 'sidebar.inventory', icon: Package },
  { id: 'history', labelKey: 'sidebar.transactions', icon: History },
  { id: 'customers', labelKey: 'sidebar.customers', icon: Users },
  { id: 'shift', labelKey: 'sidebar.shift', icon: Clock },
  { id: 'qrmenu', labelKey: 'sidebar.qrmenu', icon: QrCode },
  { id: 'fleet', labelKey: 'sidebar.fleet', icon: Building2 },
  { id: 'settings', labelKey: 'sidebar.settings', icon: Settings },
];

function getInitials(name: string) {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** What the badge means for whoever is at the till, when it means anything. */
function syncHint(t: TFunction, state: SyncState, pending: number): string | undefined {
  if (state === 'signin') return t('sidebar.syncSigninHint');
  if (state === 'access') return t('sidebar.syncAccessHint');
  return pending > 0 ? t('sidebar.syncPendingHint', { count: pending }) : undefined;
}

/** Visual sync-status pill shown in the sidebar bottom controls area. */
function SyncBadge() {
  const { t } = useTranslation();
  const { state, pending } = useSyncStatus();
  if (state === 'off') return null;

  const cls = {
    synced: 'sync-badge sync-online',
    syncing: 'sync-badge sync-syncing',
    error: 'sync-badge sync-error',
    offline: 'sync-badge sync-offline',
    signin: 'sync-badge sync-error',
    access: 'sync-badge sync-error',
  }[state];

  // The count is the message. "Offline" tells an operator the link is down;
  // "Offline · 12" tells them twelve sales are sitting on this machine and
  // nowhere else, which is the fact that decides whether they keep trading,
  // call someone, or think twice before closing the drawer.
  //
  // The count keeps its dot: on the narrow rail the two may go to a line of their own.
  const word = t(`sidebar.sync_${state}`);
  const label = pending > 0 ? `${word} ·\u00a0${pending}` : word;

  return (
    <span
      className={cls}
      // The badge is a glyph and a word; the tooltip is where the operator
      // finds out what it actually means for them.
      title={syncHint(t, state, pending)}
      aria-live="polite"
    >
      <span className="dot" />
      {label}
    </span>
  );
}

/**
 * Primary navigation. Shows only the screens the signed-in role may open, and
 * reveals the fleet board only to a resolved super-admin.
 *
 * Below the `xl` breakpoint it is a narrow rail, each icon over its name: at full width it took a quarter of
 * a 1024-pixel till, and the catalogue paid for it.
 */
export default function Sidebar({ currentScreen, setScreen, isSuperadmin }: SidebarProps) {
  const { currentUser, setCurrentUser } = useAuthStore();
  const { settings, darkMode, setDarkMode, businessProfile } = useSettingsStore();
  const { products } = useProductStore();
  const { t } = useTranslation();

  const lowStockCount = products.filter((p) => p.stock <= p.minStock && p.stock > 0).length;
  const kdsActiveCount = useKdsStore(
    (s) => s.tickets.filter((t) => t.status !== 'completed').length,
  );

  // A screen needs the role AND the business profile: a retail terminal has no
  // Tables or Kitchen entry. The Fleet board is additionally gated on a resolved
  // super-admin membership, so it's hidden unless the cloud account is actually
  // a super-admin.
  const allowedItems = NAV_ITEMS.filter(
    (item) =>
      (!currentUser || isScreenAvailable(item.id, currentUser.role, businessProfile)) &&
      (item.id !== 'fleet' || isSuperadmin),
  );

  return (
    <aside
      id="sidebar-container"
      className="app-panel flex flex-col w-24 xl:w-60 h-screen transition-colors duration-200 relative shrink-0 border-e"
    >
      {/* ── Brand ── */}
      <div id="brand-header" className="p-3 xl:p-4 border-b border-border">
        <div className="flex items-center justify-center xl:justify-start gap-3">
          <div className="size-9 rounded-control flex items-center justify-center shrink-0 overflow-hidden bg-secondary border border-border">
            {safeImageUrl(settings.storeLogo) ? (
              <img
                src={safeImageUrl(settings.storeLogo)}
                alt={t('receiptCfg.tg_logo')}
                className="size-full object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <Logo size={28} />
            )}
          </div>
          <div className="hidden xl:block min-w-0">
            <h1 className="section-title truncate" title={settings.storeName}>
              {settings.storeName || 'POS'}
            </h1>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="dot text-good" />
              <span className="text-xs text-muted-foreground">{t('sidebar.posTerminal')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Navigation ── */}
      <nav
        id="sidebar-navigation"
        aria-label={t('sidebar.mainNavigation')}
        className="flex-1 min-h-0 p-1.5 xl:p-3 space-y-1 overflow-y-auto scrollbar-none"
      >
        {allowedItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentScreen === item.id;
          const badge =
            item.id === 'inventory' && lowStockCount > 0
              ? lowStockCount
              : item.id === 'kitchen' && kdsActiveCount > 0
                ? kdsActiveCount
                : undefined;

          return (
            <button
              key={item.id}
              id={`nav-btn-${item.id}`}
              onClick={() => setScreen(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex items-center justify-center xl:justify-between w-full px-0 xl:px-3 py-1.5 xl:py-2.5 rounded-control text-xs font-medium transition-colors group ${
                isActive ? 'chosen' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <div className="flex flex-col xl:flex-row items-center gap-0.5 xl:gap-2.5 min-w-0 max-w-full z-10">
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} />
                <span className="max-w-full truncate">{t(item.labelKey)}</span>
              </div>

              {badge !== undefined && (
                <span
                  id={`nav-badge-${item.id}`}
                  className="badge badge-warn absolute top-1 inset-e-1 xl:static bg-card"
                >
                  <AlertTriangle size={8} className="hidden xl:block" />
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ── Bottom Controls ── */}
      <div className="px-1 xl:px-3 pb-2 xl:pb-3 pt-2 space-y-2 border-t border-border">
        <div className="flex justify-center xl:justify-start empty:hidden">
          <SyncBadge />
        </div>

        {/* User card. On the rail its two buttons stand side by side under the name, without a frame that
            would leave them no room. */}
        <div
          id="sidebar-user-card"
          className="flex flex-col xl:flex-row items-center justify-between gap-1 xl:p-1.5 xl:ps-2.5 rounded-control xl:bg-secondary/50 xl:border border-border"
        >
          {currentUser && (
            <div className="flex flex-col xl:flex-row items-center gap-1 xl:gap-2.5 min-w-0 max-w-full">
              <div className="size-7 rounded-control bg-secondary text-foreground flex items-center justify-center font-semibold text-xs shrink-0">
                {getInitials(currentUser.name)}
              </div>
              <div className="min-w-0 max-w-full text-center xl:text-start">
                <p className="text-foreground text-xs font-semibold truncate leading-tight">
                  {currentUser.name.split(' ')[0]}
                </p>
                <span className="text-xs text-muted-foreground hidden xl:inline-block">
                  {t(`storeAdmin.role_${currentUser.role}`)}
                </span>
              </div>
            </div>
          )}

          <div className="flex shrink-0">
            {/* Dark mode toggle */}
            <button
              onClick={() => setDarkMode(!darkMode)}
              className="icon-btn hover:text-foreground hover:bg-muted"
              aria-label={darkMode ? t('sidebar.lightMode') : t('sidebar.darkMode')}
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {currentUser && (
              <button
                onClick={() => setCurrentUser(null)}
                title={t('sidebar.lockTerminal')}
                aria-label={t('sidebar.lockTerminal')}
                className="icon-btn hover:text-bad hover:bg-bad/10"
              >
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
