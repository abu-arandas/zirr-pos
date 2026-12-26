import { useState } from 'react';
import type { TFunction } from 'i18next';
import { Cloud, DownloadCloud, RefreshCw, Save, Store, UploadCloud } from 'lucide-react';
import type { SupabaseConfig } from '../../types';
import { ZIRR_CLOUD, isZirrCloud } from '../../lib/supabase/zirrCloud';
import { useCloudHealthStore } from '../../stores/cloudHealthStore';

export interface SupabasePanelProps {
  t: TFunction;
  supabaseConfig: SupabaseConfig;
  sbUrl: string;
  sbKey: string;
  sbAuthEmail: string;
  sbAuthPassword: string;
  sbEnabled: boolean;
  sbStoreId: string;
  busy: null | 'test' | 'link' | 'push' | 'pull' | 'start';
  onSbUrlChange(value: string): void;
  onSbKeyChange(value: string): void;
  onSbAuthEmailChange(value: string): void;
  onSbAuthPasswordChange(value: string): void;
  onSbStoreIdChange(value: string): void;
  onToggleEnabled(value: boolean): void;
  onSaveConfig(): void;
  onTest(): void | Promise<void>;
  onPull(): void | Promise<void>;
  onPush(): void | Promise<void>;
  onStartShop(company: string, storeName: string): void | Promise<void>;
}

/**
 * Settings' cloud panel: the Supabase credentials, the store this terminal
 * syncs as, and the manual push/pull controls with the connection state.
 */
export function SupabasePanel({
  t,
  supabaseConfig,
  sbUrl,
  sbKey,
  sbAuthEmail,
  sbAuthPassword,
  sbEnabled,
  sbStoreId,
  busy,
  onSbUrlChange,
  onSbKeyChange,
  onSbAuthEmailChange,
  onSbAuthPasswordChange,
  onSbStoreIdChange,
  onToggleEnabled,
  onSaveConfig,
  onTest,
  onPull,
  onPush,
  onStartShop,
}: SupabasePanelProps) {
  const [shopCompany, setShopCompany] = useState('');
  const [shopStore, setShopStore] = useState('');
  const zirr = isZirrCloud(sbUrl);
  const problem = useCloudHealthStore((state) => state.problem);
  const keepsLogin = Boolean(window.electronAPI?.saveDeviceLogin);
  return (
    <div className="bg-card border border-border rounded-card max-w-4xl mx-auto overflow-hidden shadow-2xs">
      <div className="px-5 py-3.5 border-b border-border bg-secondary/20 flex items-center justify-between">
        <h3 className="section-title flex items-center gap-2">
          <Cloud size={16} className="text-muted-foreground" />
          {t('settings.supabaseConfig')}
        </h3>
        <div className="flex items-center gap-2">
          <span className="label">{t('settings.status')}</span>
          {supabaseConfig.status === 'connected' && (
            <span className="badge badge-good">
              <span className="dot text-good"></span>
              {t('settings.statusConnected')}
            </span>
          )}
          {supabaseConfig.status === 'disconnected' && (
            <span className="badge">
              <span className="dot text-muted-foreground"></span>
              {t('settings.statusDisconnected')}
            </span>
          )}
          {supabaseConfig.status === 'error' && (
            <span className="badge badge-bad">
              <span className="dot text-bad"></span>
              {t('settings.statusError')}
            </span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {supabaseConfig.enabled && problem && (
          <p
            role="alert"
            className="rounded-card border border-bad/30 bg-bad/10 p-4 text-sm text-bad leading-relaxed"
          >
            {t(problem === 'signin' ? 'settings.cloudNeedsSignIn' : 'settings.cloudNoAccess')}
          </p>
        )}

        <div className="rounded-card border border-border p-4 bg-secondary/15 flex flex-wrap items-center gap-3">
          <p className="flex-1 min-w-[14rem] text-xs text-muted-foreground leading-relaxed">
            {zirr ? t('settings.zirrCloudActive') : t('settings.zirrCloudHint')}
          </p>
          <button
            type="button"
            onClick={() => {
              onSbUrlChange(ZIRR_CLOUD.url);
              onSbKeyChange(ZIRR_CLOUD.anonKey);
            }}
            disabled={busy !== null || zirr}
            className="btn-secondary"
          >
            <Cloud size={14} />
            {t('settings.useZirrCloud')}
          </button>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          {t('settings.syncSetupHint')}
        </p>

        <div className="space-y-3.5">
          <div>
            <label htmlFor="set-supabase-url" className="label block mb-1.5">
              {t('settings.supabaseUrl')}
            </label>
            <input
              id="set-supabase-url"
              type="url"
              dir="ltr"
              placeholder="https://YOUR_PROJECT.supabase.co"
              value={sbUrl}
              onChange={(e) => onSbUrlChange(e.target.value)}
              className="field w-full"
            />
          </div>

          <div>
            <label htmlFor="set-supabase-anon-key" className="label block mb-1.5">
              {t('settings.supabaseAnonKey')}
            </label>
            <input
              id="set-supabase-anon-key"
              type="password"
              dir="ltr"
              placeholder="eyJhbGciOi..."
              value={sbKey}
              onChange={(e) => onSbKeyChange(e.target.value)}
              className="field w-full"
            />
          </div>
        </div>

        <div className="rounded-card border border-border p-4 bg-secondary/15">
          <p className="text-xs text-muted-foreground mb-3">
            {t('settings.deviceAuthHint')}{' '}
            {t(keepsLogin ? 'settings.deviceLoginKept' : 'settings.deviceLoginNotKept')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="set-device-email" className="label block mb-1.5">
                {t('settings.deviceEmail')}
              </label>
              <input
                id="set-device-email"
                type="email"
                dir="ltr"
                autoComplete="off"
                placeholder="terminal@store.com"
                value={sbAuthEmail}
                onChange={(e) => onSbAuthEmailChange(e.target.value)}
                className="field w-full"
              />
            </div>
            <div>
              <label htmlFor="set-device-password" className="label block mb-1.5">
                {t('settings.devicePassword')}
              </label>
              <input
                id="set-device-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                placeholder="••••••••"
                value={sbAuthPassword}
                onChange={(e) => onSbAuthPasswordChange(e.target.value)}
                className="field w-full"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="set-store-id" className="label block mb-1.5">
            {t('settings.storeIdLabel')}
          </label>
          <input
            id="set-store-id"
            type="text"
            dir="ltr"
            placeholder={t('settings.storeIdPlaceholder')}
            value={sbStoreId}
            onChange={(e) => onSbStoreIdChange(e.target.value)}
            className="field w-full"
          />
          <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
            {t('settings.storeIdHint')}
          </p>
        </div>

        {zirr && !sbStoreId.trim() && (
          <div className="rounded-card border border-border p-4 bg-secondary/15 space-y-3">
            <div>
              <h4 className="section-title flex items-center gap-2">
                <Store size={14} className="text-muted-foreground" />
                {t('settings.startShopTitle')}
              </h4>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                {t('settings.startShopHint')}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="set-shop-company" className="label block mb-1.5">
                  {t('settings.startShopCompany')}
                </label>
                <input
                  id="set-shop-company"
                  type="text"
                  value={shopCompany}
                  onChange={(e) => setShopCompany(e.target.value)}
                  className="field w-full"
                />
              </div>
              <div>
                <label htmlFor="set-shop-store" className="label block mb-1.5">
                  {t('settings.startShopStore')}
                </label>
                <input
                  id="set-shop-store"
                  type="text"
                  value={shopStore}
                  onChange={(e) => setShopStore(e.target.value)}
                  className="field w-full"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onStartShop(shopCompany, shopStore)}
              disabled={busy !== null}
              className="btn-primary"
            >
              <Store size={14} />
              {busy === 'start' ? t('settings.startShopWorking') : t('settings.startShop')}
            </button>
          </div>
        )}

        <label className="flex items-start gap-3 p-3 bg-secondary/20 border border-border rounded-control cursor-pointer hover:bg-secondary/30 transition-colors">
          <input
            type="checkbox"
            checked={sbEnabled}
            onChange={(e) => onToggleEnabled(e.target.checked)}
            className="mt-0.5"
          />
          <div>
            <span className="block text-xs font-semibold text-foreground">
              {t('settings.enableSync')}
            </span>
            <span className="block text-xs text-muted-foreground mt-0.5">
              {t('settings.enableSyncHint')}
            </span>
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button onClick={onSaveConfig} disabled={busy !== null} className="btn-primary">
            <Save size={14} />
            {t('settings.saveConfig')}
          </button>
          <button onClick={onTest} disabled={busy !== null} className="btn-secondary">
            <RefreshCw size={13} className={busy === 'test' ? 'animate-spin' : ''} />
            {busy === 'test'
              ? t('settings.testing')
              : busy === 'link'
                ? t('settings.merging')
                : t('settings.testConnection')}
          </button>
          <div className="flex-1"></div>
          <button onClick={onPull} disabled={busy !== null} className="btn-secondary">
            <DownloadCloud size={14} />
            {busy === 'pull' ? t('settings.pulling') : t('settings.pullFromCloud')}
          </button>
          <button onClick={onPush} disabled={busy !== null} className="btn-secondary">
            <UploadCloud size={14} />
            {busy === 'push' ? t('settings.pushing') : t('settings.pushToCloud')}
          </button>
        </div>
      </div>
    </div>
  );
}
