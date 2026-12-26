import { lazy, Suspense, useState } from 'react';
import { Radio, BarChart3, Building2, PackageOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import FleetBoard from './FleetBoard';

const FleetDashboard = lazy(() => import('./FleetDashboard'));
const StoreAdmin = lazy(() => import('./StoreAdmin'));
const CatalogPush = lazy(() => import('./CatalogPush'));

interface FleetViewProps {
  orgId: string;
}

type Tab = 'live' | 'reports' | 'stores' | 'catalog';

/**
 * Super-admin surface container: a tab switch between the live "connected
 * stores" board (Phase 1), the consolidated cross-store reporting dashboard
 * (Phase 2), central store & staff management (Phase 3), and central catalog
 * push (Phase 4). Keeps the sidebar to a single Fleet entry.
 */
export default function FleetView({ orgId }: FleetViewProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('live');

  const tabs: Array<{ id: Tab; labelKey: string; icon: typeof Radio }> = [
    { id: 'live', labelKey: 'fleet.tab_live', icon: Radio },
    { id: 'reports', labelKey: 'fleet.tab_reports', icon: BarChart3 },
    { id: 'stores', labelKey: 'fleet.tab_stores', icon: Building2 },
    { id: 'catalog', labelKey: 'fleet.tab_catalog', icon: PackageOpen },
  ];

  return (
    <div className="flex-1 flex flex-col h-screen overflow-hidden bg-background text-foreground">
      <div className="shrink-0 flex flex-wrap items-center gap-1 px-6 py-3 border-b border-border bg-card/50">
        {tabs.map(({ id, labelKey, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            aria-current={tab === id ? 'page' : undefined}
            className={`flex items-center gap-2 px-3 rounded-control text-sm font-medium transition-colors ${
              tab === id ? 'chosen' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            <Icon size={16} />
            {t(labelKey)}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {tab === 'live' ? (
          <FleetBoard orgId={orgId} onAddStore={() => setTab('stores')} />
        ) : (
          <Suspense fallback={<div className="flex-1" />}>
            {tab === 'reports' ? (
              <FleetDashboard orgId={orgId} onAddStore={() => setTab('stores')} />
            ) : tab === 'stores' ? (
              <StoreAdmin orgId={orgId} />
            ) : (
              <CatalogPush orgId={orgId} />
            )}
          </Suspense>
        )}
      </div>
    </div>
  );
}
