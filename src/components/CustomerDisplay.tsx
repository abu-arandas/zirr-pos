import { useState, useEffect } from 'react';
import {
  ShoppingBag,
  CheckCircle2,
  QrCode,
  Sparkles,
  Maximize,
  Minimize,
  Clock,
  Flame,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { subscribeToCfd, CfdPayload } from '../lib/cfdChannel';
import { useTranslation } from 'react-i18next';
import { useSettingsStore } from '../stores/settingsStore';
import Logo from './Logo';

import { currencyDigits, formatAmount } from '../lib/money';
import { showTime } from '../lib/formatDate';
/**
 * The customer-facing display: a read-only mirror of the register, rendered on
 * a second monitor or tablet.
 *
 * It holds no cart state of its own and never writes back — everything arrives
 * over the CFD BroadcastChannel. A display that computed its own totals could
 * disagree with the till the customer is about to pay, so it only ever renders
 * what the register broadcast.
 *
 * Opened mid-sale it shows the idle screen rather than that sale: the channel
 * has no replay, so the first paint waits on the register's next broadcast.
 * See {@link CfdPayload}.
 */
export function CustomerDisplay() {
  const { t, i18n } = useTranslation();
  const settings = useSettingsStore((s) => s.settings);
  const language = useSettingsStore((s) => s.language);

  // This window has its own entry point, so App's language effect never runs
  // here: without this the display stayed in English and left to right on a
  // till set to Arabic. Same steps as App: catalogue, direction, lang, font.
  useEffect(() => {
    void i18n.changeLanguage(language);
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
    document.documentElement.classList.toggle('font-arabic', language === 'ar');
  }, [language, i18n]);

  const [cfdData, setCfdData] = useState<CfdPayload>({
    type: 'CFD_UPDATE',
    status: 'idle',
    storeName: settings.storeName,
    currency: settings.currency || '$',
    items: [],
    subtotal: 0,
    discount: 0,
    tax: 0,
    total: 0,
  });
  // The register's digits win over this window's own settings: the display shows
  // the sale as the register rang it up, and a payload carries everything needed
  // to do that — including how many fractional digits its amounts have.
  const fmtAmount = (n: number) => formatAmount(n, cfdData.digits ?? currencyDigits(settings));

  const [isFullscreen, setIsFullscreen] = useState(false);
  const readClock = () => showTime(new Date(), language);
  const [time, setTime] = useState(readClock);

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(showTime(new Date(), language));
    }, 1000);
    return () => clearInterval(timer);
  }, [language]);

  // An idle display gets no broadcasts, so also re-read the saved settings
  // every 15 seconds; one small IndexedDB read keeps a language switched at
  // the till from waiting for the next sale.
  useEffect(() => {
    const timer = setInterval(() => void useSettingsStore.persist.rehydrate(), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToCfd((payload) => {
      setCfdData(payload);
      // The till's settings live in IndexedDB, which tells no other window when
      // it changes, so a language switched while this display stays open would
      // never reach it. Re-reading the saved settings on each broadcast picks
      // the change up by the next scan or sale.
      void useSettingsStore.persist.rehydrate();
    });
    return unsubscribe;
  }, []);

  // The till keeps a finished sale up until the next one begins. The customer has read their change long
  // before that, so the display goes back to its welcome by itself.
  const thankedFor = cfdData.status === 'completed' ? cfdData.orderNumber : undefined;
  useEffect(() => {
    if (!thankedFor) return;
    const timer = setTimeout(() => setCfdData((shown) => ({ ...shown, status: 'idle' })), 20_000);
    return () => clearTimeout(timer);
  }, [thankedFor]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const isIdle = cfdData.status === 'idle' || cfdData.items.length === 0;
  const isCompleted = cfdData.status === 'completed';
  const isPaying = cfdData.status === 'paying';

  return (
    <div className="dark flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden select-none">
      {/* Top Brand Bar */}
      <header className="px-8 py-4 border-b border-border bg-card backdrop-blur-md flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-card bg-secondary border border-border flex items-center justify-center text-primary">
            <Logo size={24} tone="dark" />
          </div>
          <div>
            <h1 className="font-semibold text-lg text-foreground leading-tight">
              {cfdData.storeName || settings.storeName}
            </h1>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <span className="dot text-good" />
              {t('cfd.active')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground bg-card px-3 py-1.5 rounded-card border border-border">
            <Clock size={14} />
            <span>{time}</span>
          </div>
          <button
            onClick={toggleFullscreen}
            title={t('cfd.toggleFullscreen')}
            className="icon-btn border border-border bg-card hover:text-foreground"
          >
            {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden">
        <AnimatePresence mode="wait">
          {isCompleted ? (
            /* ── Completed / Thank You State ── */
            <motion.div
              key="completed"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex-1 flex flex-col items-center justify-center p-12 text-center"
            >
              <div className="size-24 rounded-full bg-good/10 border-2 border-good/30 flex items-center justify-center text-good mb-6 animate-bounce">
                <CheckCircle2 size={54} />
              </div>
              <h2 className="text-3xl font-semibold text-foreground mb-2">
                {t('cfd.thankYouTitle')}
              </h2>
              <p className="text-muted-foreground text-sm max-w-md mb-8">{t('cfd.thankYouBody')}</p>

              <div className="bg-card border border-border rounded-card p-6 min-w-[320px] max-w-sm space-y-3">
                <div className="flex justify-between items-center text-sm text-muted-foreground">
                  <span>{t('cfd.totalPaid')}</span>
                  <span className="font-semibold text-foreground">
                    {cfdData.currency}
                    {fmtAmount(cfdData.paidAmount ?? cfdData.total)}
                  </span>
                </div>
                {cfdData.changeDue !== undefined && cfdData.changeDue > 0 && (
                  <div className="flex justify-between items-center text-sm text-good border-t border-dashed border-border pt-2">
                    <span>{t('cfd.change')}</span>
                    <span className="font-semibold">
                      {cfdData.currency}
                      {fmtAmount(cfdData.changeDue)}
                    </span>
                  </div>
                )}
                {cfdData.orderNumber && (
                  <div className="flex justify-between items-center text-xs text-muted-foreground border-t border-border pt-2">
                    <span>{t('cfd.order')}</span>
                    <span className="font-semibold text-foreground">{cfdData.orderNumber}</span>
                  </div>
                )}
              </div>
            </motion.div>
          ) : isIdle ? (
            /* ── Idle / Welcome Promotions State ── */
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col lg:flex-row items-center justify-center p-8 lg:p-16 gap-12 max-w-6xl mx-auto"
            >
              <div className="flex-1 space-y-6">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 border border-primary/20 text-primary">
                  <Flame size={13} />
                  {t('cfd.welcome', { store: cfdData.storeName || settings.storeName })}
                </span>
                <h2 className="text-4xl lg:text-5xl font-semibold text-foreground leading-tight">
                  {t('cfd.idleHeadline')}
                </h2>
                <p className="text-muted-foreground text-base leading-relaxed max-w-lg">
                  {t('cfd.idleBody')}
                </p>

                <div className="flex items-center gap-4 pt-2">
                  <div className="p-3.5 rounded-card bg-card border border-border flex items-center gap-3">
                    <QrCode size={24} className="text-muted-foreground" />
                    <div>
                      <span className="text-xs font-semibold text-foreground block">
                        {t('cfd.contactlessTitle')}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t('cfd.contactlessBody')}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* The store's own identity. This panel used to advertise a
                  specific dish, its description and an 18.50 price as literals,
                  so every terminal running this build showed one shop's menu
                  item at a price nobody had set. Nothing here is invented. */}
              <div className="w-full max-w-md rounded-card border border-border bg-card p-8 shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 end-0 p-8 opacity-10 pointer-events-none">
                  <Sparkles size={160} />
                </div>
                <h3 className="text-2xl font-semibold text-foreground mb-2">
                  {cfdData.storeName || settings.storeName}
                </h3>
                {settings.storeAddress && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {settings.storeAddress}
                  </p>
                )}
                {settings.storePhone && (
                  <p className="text-xs text-muted-foreground mt-1">{settings.storePhone}</p>
                )}
              </div>
            </motion.div>
          ) : (
            /* ── Active Scanning / Cart State ── */
            <motion.div
              key="active-cart"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col lg:flex-row overflow-hidden"
            >
              {/* Left Items Column */}
              <div className="flex-1 flex flex-col border-b lg:border-b-0 lg:border-e border-border overflow-hidden bg-background">
                <div className="px-6 py-3 border-b border-border bg-card flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-semibold flex items-center gap-2">
                    <ShoppingBag size={14} />
                    {t('cfd.currentOrder', {
                      count: cfdData.items.reduce<number>((sum, i) => sum + i.quantity, 0),
                    })}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-3">
                  {cfdData.items.map((item) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="p-4 rounded-card border border-border bg-card flex items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="size-8 rounded-card bg-secondary border border-border text-xs font-semibold text-foreground flex items-center justify-center shrink-0">
                          {item.quantity}x
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-semibold text-sm text-foreground leading-snug">
                            {item.name}
                          </h4>
                          {item.variantName && (
                            <span className="text-xs text-muted-foreground block font-medium">
                              {item.variantName}
                            </span>
                          )}
                          {item.modifiers && item.modifiers.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {item.modifiers.map((m, idx) => (
                                <span
                                  key={idx}
                                  className="text-xs px-2 py-0.5 rounded-control bg-secondary text-foreground border border-border"
                                >
                                  +{m}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-end shrink-0">
                        <span className="text-base font-semibold text-foreground block num">
                          {cfdData.currency}
                          {fmtAmount(item.totalPrice)}
                        </span>
                        {item.quantity > 1 && (
                          <span className="text-xs text-muted-foreground">
                            @{cfdData.currency}
                            {fmtAmount(item.unitPrice)}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Right Order Summary & Payment Column */}
              <div className="w-full lg:w-96 flex flex-col justify-between p-6 bg-card/50">
                <div className="space-y-4">
                  <h3 className="font-semibold text-xs text-muted-foreground">
                    {t('cfd.orderSummary')}
                  </h3>

                  <div className="space-y-2.5 text-sm">
                    <div className="flex justify-between items-center text-muted-foreground">
                      <span>{t('cfd.subtotal')}</span>
                      <span className="text-foreground">
                        {cfdData.currency}
                        {fmtAmount(cfdData.subtotal)}
                      </span>
                    </div>
                    {cfdData.discount > 0 && (
                      <div className="flex justify-between items-center text-good">
                        <span>{t('cfd.discounts')}</span>
                        <span>
                          -{cfdData.currency}
                          {fmtAmount(cfdData.discount)}
                        </span>
                      </div>
                    )}
                    {cfdData.tax > 0 && (
                      <div className="flex justify-between items-center text-muted-foreground">
                        <span>{t('cfd.tax')}</span>
                        <span className="text-foreground">
                          {cfdData.currency}
                          {fmtAmount(cfdData.tax)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Big Total Box */}
                  <div className="p-5 rounded-card bg-card border border-border space-y-1">
                    <span className="text-xs text-muted-foreground block">{t('cfd.totalDue')}</span>
                    <span className="font-semibold text-4xl text-foreground block num">
                      {cfdData.currency}
                      {fmtAmount(cfdData.total)}
                    </span>
                  </div>

                  {/* Payment Prompt Pill */}
                  {isPaying && (
                    <motion.div
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 rounded-card border border-primary/40 bg-primary/10 flex items-center gap-3"
                    >
                      <QrCode size={28} className="text-primary animate-pulse shrink-0" />
                      <div>
                        <span className="text-xs font-semibold text-foreground block">
                          {t('cfd.payPromptTitle')}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {t('cfd.payPromptBody')}
                        </span>
                      </div>
                    </motion.div>
                  )}
                </div>

                <div className="pt-6 text-center text-xs text-muted-foreground">
                  {t('cfd.footer')}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
