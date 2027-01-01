import { useEffect, useRef, useState, type FormEvent } from 'react';
import { zirrCloudGap } from '../lib/supabase/zirrCloud';
import { startZirrShop } from '../lib/supabase/startShop';
import { AnimatePresence } from 'motion/react';
import {
  Settings as SettingsIcon,
  Cloud,
  Users,
  Printer as PrinterIcon,
  Monitor,
  Usb,
  Bluetooth,
  Wifi,
  AlertTriangle,
  ScanLine,
  ChefHat,
} from 'lucide-react';
import { StoreSettings, UserAccount, PrinterConfig, ScannerConfig, KitchenStation } from '../types';
import { useModalA11y } from '../lib/useModalA11y';
import { isModuleEnabled } from '../lib/businessProfile';
import { useBarcodeScanner } from '../lib/useBarcodeScanner';
import {
  BusinessProfilePanel,
  DangerZonePanel,
  KitchenPrinterPanel,
  PrinterPanel,
  ProfilePanel,
  ScannerPanel,
  SupabasePanel,
  UserModal,
  UsersPanel,
  VersionPanel,
} from './settings/index';
import { serialSupported, networkScanSupported } from '../lib/printing/printerDiscovery';
import { printReceipt } from '../lib/printing/hardwarePrint';
import { printFailureMessage } from '../lib/printing/outcomeMessage';
import { resolveReceiptLanguage } from '../lib/printing/receiptLanguage';
import { sampleReceiptTx } from '../lib/printing/sampleReceipt';
import { pullMessages, pullFailed } from './settings/pullOutcome';
import { adoptionFailed, adoptionMessages } from './settings/adoptionOutcome';
import { forgetDeviceLogin, keepDeviceLogin, keptDeviceLogin } from '../lib/deviceLogin';
import { usePrinterDiscovery } from './settings/usePrinterDiscovery';
import type { PrinterDiscovery } from './settings/ConnectedPrinters';
import { useTranslation } from 'react-i18next';
import {
  useSettingsStore,
  DEFAULT_SCANNER,
  DEFAULT_SETTINGS,
  DEFAULT_PRINTER,
  DEFAULT_KITCHEN_STATIONS,
  DEFAULT_SUPABASE,
} from '../stores/settingsStore';
import { useProductStore } from '../stores/productStore';
import { useCustomerStore } from '../stores/customerStore';
import { useTransactionStore } from '../stores/transactionStore';
import { useAuthStore } from '../stores/authStore';
import { hashPinSalted } from '../lib/hash';
import { shortId } from '../lib/utils/ids';
import { askConfirmation, notify } from '../lib/utils/ui';
import {
  sendWaitingNow,
  testCloudConnection,
  pushAllToCloud,
  pullAllFromCloud,
  pendingCloudWrites,
  syncToCloudIfEnabled,
  deleteUsersCloudIfEnabled,
} from '../lib/sync';
import { adoptCloudDatabase, resetCloudAdoption } from '../lib/cloudAdoption';
import { getSupabaseClient, resolveDeviceAuthConfigured } from '../lib/supabase';
import { storeScopeWarning } from '../lib/supabase/storeScope';
import { showTime } from '../lib/formatDate';
import { DEFAULT_EMAIL_TEMPLATE } from '../lib/emailTemplate';

/** What to tell an admin whose connection test did not pass. */
const CONNECTION_PROBLEMS = {
  signin: 'settings.cloudSignInRefused',
  access: 'settings.cloudNoAccess',
  failed: 'settings.connectionFailed',
} as const;

type SettingsTab =
  'profile' | 'printer' | 'kitchen_printer' | 'scanner' | 'supabase' | 'users' | 'danger';

/**
 * Settings screen: store identity, tax and loyalty rates, printer and scanner
 * hardware, receipt layouts, cloud sync, and staff accounts.
 */
export default function Settings() {
  const {
    settings,
    setSettings,
    language,
    setLanguage,
    supabaseConfig,
    setSupabaseConfig,
    printerConfig,
    setPrinterConfig,
    scannerConfig,
    setScannerConfig,
    emailTemplate,
    setEmailTemplate,
    kitchenStations,
    setKitchenStations,
    receiptLayout,
    setReceiptLayout,
    kitchenLayout,
    setKitchenLayout,
    autoScanPrinters,
    setAutoScanPrinters,
    showProductImages,
    setShowProductImages,
    soundEffects,
    setSoundEffects,
    storeId,
    setStoreId,
    businessProfile,
    setBusinessProfile,
  } = useSettingsStore();
  const kitchenEnabled = isModuleEnabled(businessProfile, 'kitchen');
  const { products, categories, setProducts, setCategories } = useProductStore();
  const { customers, setCustomers } = useCustomerStore();
  const { transactions, setTransactions, deleteTransactions } = useTransactionStore();
  const { users, setUsers, currentUser, handleAddUser, handleUpdateUser, handleDeleteUser } =
    useAuthStore();
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // --- Staff account management state ---
  const [userModalOpen, setUserModalOpen] = useState(false);
  const userModalRef = useModalA11y(userModalOpen, () => setUserModalOpen(false));
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState<UserAccount['role']>('cashier');
  const [uPin, setUPin] = useState('');
  const [uActive, setUActive] = useState(true);

  // --- Printer config form state ---
  const [printerForm, setPrinterForm] = useState<PrinterConfig>(printerConfig);

  const {
    detectedPrinters,
    printersLoading,
    scanningNetwork,
    refreshPrinters,
    pairSerial,
    scanNetwork,
  } = usePrinterDiscovery(activeTab, autoScanPrinters);
  const handlePairSerial = pairSerial;
  const handleScanNetwork = scanNetwork;

  // What discovery found plus the controls that drive it, assembled once and
  // handed to whichever printer panel is open.
  const printerDiscovery: PrinterDiscovery = {
    detectedPrinters,
    printersLoading,
    scanningNetwork,
    onPairSerial: handlePairSerial,
    onScanNetwork: handleScanNetwork,
    onRefreshPrinters: refreshPrinters,
    serialSupported,
    networkScanSupported,
  };

  // One-click apply a discovered network printer to the config form.
  const handleUseNetworkPrinter = (ip: string) => {
    setPrinterForm((f) => ({ ...f, type: 'network', ipAddress: ip }));
  };

  // Applies a detected OS printer in one click. Without this the operator had
  // to read the name off the list and retype it into the Printer field by
  // hand, matching Windows' spelling exactly — the single most error-prone
  // step in setting a USB printer up. 'windows' is the right default because
  // it is the RAW spooler path: silent, and it carries the cash-drawer pulse
  // that the 'system' path cannot send.
  const handleUseSystemPrinter = (name: string) => {
    setPrinterForm((f) => ({
      ...f,
      type: f.type === 'system' ? 'system' : 'windows',
      printerName: name,
    }));
  };

  // --- Kitchen station routing form state ---
  const [stationForm, setStationForm] = useState<KitchenStation[]>(kitchenStations);
  const addStation = () =>
    setStationForm((prev) => [...prev, { id: `station-${shortId()}`, name: '', categoryIds: [] }]);
  const addStationFromPrinter = (pName: string, ipAddress?: string) => {
    setStationForm((prev) => [
      ...prev,
      {
        id: `station-${shortId()}`,
        name: pName,
        ipAddress: ipAddress || '',
        categoryIds: [],
      },
    ]);
  };
  const updateStation = (id: string, patch: Partial<KitchenStation>) =>
    setStationForm((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const removeStation = (id: string) => setStationForm((prev) => prev.filter((s) => s.id !== id));
  /**
   * Adds or removes one category from a kitchen station's routing. A station
   * with no categories is a catch-all, which is what the panel tells the
   * operator when they clear the last one.
   */
  const toggleStationCategory = (id: string, categoryId: string) =>
    setStationForm((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        return {
          ...s,
          categoryIds: s.categoryIds.includes(categoryId)
            ? s.categoryIds.filter((c) => c !== categoryId)
            : [...s.categoryIds, categoryId],
        };
      }),
    );
  /**
   * Saves the kitchen station routing, dropping unnamed stations and trimming
   * the addresses. A station with no name has no way to be identified on a
   * ticket, so it is discarded rather than saved blank.
   */
  const handleSaveStations = () => {
    // Drop stations with a blank name; trim IPs.
    const cleaned = stationForm
      .filter((s) => s.name.trim())
      .map((s) => ({
        ...s,
        name: s.name.trim(),
        ipAddress: s.ipAddress?.trim() || undefined,
        printerName: s.printerName?.trim() || undefined,
      }));
    setKitchenStations(cleaned);
    setStationForm(cleaned);
    notify(t('settings.stationsSaved'));
  };

  // --- Scanner config form state + live test ---
  const [scannerForm, setScannerForm] = useState<ScannerConfig>(scannerConfig);
  const [lastTestScan, setLastTestScan] = useState<{ code: string; at: string } | null>(null);
  useBarcodeScanner({
    onScan: (code) => setLastTestScan({ code, at: showTime(new Date()) }),
    // Live test uses the unsaved form values so thresholds can be tuned first.
    enabled: activeTab === 'scanner' && scannerForm.enabled,
    minLength: scannerForm.minLength,
    maxInterKeyMs: scannerForm.maxInterKeyMs,
  });

  // --- Supabase form state ---
  //
  // Seeded from the persisted config alone, never from DEFAULT_SUPABASE. These
  // fields used to fall back to it, which was harmless only while the defaults
  // were blank: a build that shipped real credentials in that constant put the
  // device password straight back into this form on every terminal, defeating
  // the partialize() above that deliberately keeps it out of IndexedDB.
  const [sbUrl, setSbUrl] = useState(supabaseConfig.url);
  const [sbKey, setSbKey] = useState(supabaseConfig.anonKey);
  const [sbAuthEmail, setSbAuthEmail] = useState(supabaseConfig.authEmail ?? '');
  const [sbAuthPassword, setSbAuthPassword] = useState(supabaseConfig.authPassword ?? '');
  // The kept login, for a form that opens before the terminal has loaded it, or with sync switched off. Saving a
  // form that came up blank would sign the terminal out.
  const [formOpenedWith] = useState(supabaseConfig);
  const loginRemoved = useRef(false);
  useEffect(() => {
    const { url, authEmail, authPassword } = formOpenedWith;
    if (!url || authPassword) return;
    void keptDeviceLogin(url).then((login) => {
      // Not over another account's address, and not after somebody has just taken the login out.
      if (!login || loginRemoved.current || (authEmail && authEmail !== login.email)) return;
      setSbAuthEmail((typed) => typed || login.email);
      setSbAuthPassword((typed) => typed || login.password);
    });
  }, [formOpenedWith]);

  const removeKeptLogin = () => {
    loginRemoved.current = true;
    void forgetDeviceLogin();
  };
  const [sbEnabled, setSbEnabled] = useState(supabaseConfig.enabled);
  const [sbStoreId, setSbStoreId] = useState(storeId);
  const [busy, setBusy] = useState<null | 'test' | 'link' | 'push' | 'pull' | 'start'>(null);

  const handleUpdateSetting = (key: keyof StoreSettings, value: string | number) => {
    setSettings({ ...settings, [key]: value });
  };

  const openAddUser = () => {
    setEditingUser(null);
    setUName('');
    setURole('cashier');
    setUPin('');
    setUActive(true);
    setUserModalOpen(true);
  };

  const openEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setUName(u.name);
    setURole(u.role);
    setUPin('');
    setUActive(u.active);
    setUserModalOpen(true);
  };

  /** Pushes one staff account to the cloud, when cloud sync is on. */
  const syncUserToCloud = (user: UserAccount) =>
    syncToCloudIfEnabled(undefined, undefined, undefined, undefined, [user]);

  /**
   * True when saving the form would leave no active admin — demoting or
   * deactivating the last one locks everybody out of the settings that could
   * undo it.
   */
  const wouldStrandTerminal = (user: UserAccount) => {
    const isLastActiveAdmin =
      user.role === 'admin' &&
      user.active &&
      users.filter((x) => x.role === 'admin' && x.active).length <= 1;
    return isLastActiveAdmin && (uRole !== 'admin' || !uActive);
  };

  /** Applies the form to an existing account. Returns false if it was blocked. */
  const saveEditedUser = async (user: UserAccount) => {
    if (wouldStrandTerminal(user)) {
      notify(t('settings.cannotDeleteLastAdmin'));
      return false;
    }
    const updated: UserAccount = {
      ...user,
      name: uName.trim(),
      role: uRole,
      active: uActive,
      // A blank PIN field means "leave it alone", not "clear it".
      pin: uPin ? await hashPinSalted(user.id, uPin) : user.pin,
    };
    handleUpdateUser(updated);
    syncUserToCloud(updated);
    return true;
  };

  /**
   * Creates the account the form describes. The id is settled first because the
   * PIN hash is salted with it, so it cannot be assigned after hashing.
   */
  const createUser = async () => {
    const newId = `user-${shortId()}`;
    const pinHash = await hashPinSalted(newId, uPin);
    const created = handleAddUser(uName.trim(), uRole, pinHash, newId);
    if (uActive) {
      syncUserToCloud(created);
      return;
    }
    const deactivated = { ...created, active: false };
    handleUpdateUser(deactivated);
    syncUserToCloud(deactivated);
  };

  /**
   * Validates the staff form and saves it, editing the selected account or
   * creating a new one.
   */
  const handleSubmitUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!uName.trim()) return;
    // An existing account keeps its PIN when the field is left blank; a new one
    // has to be given a 4-digit PIN.
    if ((!editingUser || uPin) && !/^\d{4}$/.test(uPin)) {
      notify(t('settings.pinMustBe4'));
      return;
    }

    if (editingUser) {
      if (!(await saveEditedUser(editingUser))) return;
    } else {
      await createUser();
    }
    setUserModalOpen(false);
  };

  /**
   * Deletes a staff account, locally and in the cloud. Refuses to remove the
   * signed-in operator or the last active admin — either would lock this
   * terminal out of the settings that could undo it.
   */
  const handleRemoveUser = async (u: UserAccount) => {
    if (currentUser && u.id === currentUser.id) {
      notify(t('settings.cannotDeleteSelf'));
      return;
    }
    const activeAdmins = users.filter((x) => x.role === 'admin' && x.active);
    if (u.role === 'admin' && u.active && activeAdmins.length <= 1) {
      notify(t('settings.cannotDeleteLastAdmin'));
      return;
    }
    if (!(await askConfirmation(t('settings.deleteUserConfirm', { name: u.name })))) return;
    handleDeleteUser(u.id);
    deleteUsersCloudIfEnabled([u.id]);
  };

  const handleSavePrinter = () => {
    setPrinterConfig(printerForm);
    notify(t('settings.printerSaved'));
  };

  // Prints the sample sale through the form as it stands, so a paper width,
  // receipt language or connection can be tried before it is saved. A test
  // print never opens the cash drawer.
  const handleTestPrint = async () => {
    const tx = sampleReceiptTx(resolveReceiptLanguage(printerForm));
    const outcome = await printReceipt(tx, settings, printerForm, false, receiptLayout);
    const failure = printFailureMessage(outcome, printerForm.type, t);
    notify(failure ?? t('settings.testPrintSent'), failure ? 'error' : 'success');
  };

  const handleSaveScanner = () => {
    setScannerConfig({
      enabled: scannerForm.enabled,
      minLength: Math.max(1, Math.floor(scannerForm.minLength) || 3),
      maxInterKeyMs: Math.max(10, Math.floor(scannerForm.maxInterKeyMs) || 50),
    });
    notify(t('settings.scannerSaved'));
  };

  // Pass this ONLY where an operation actually reached Supabase — the fields in
  // hand are then the ones it just used. A plain Save must not: after a restart
  // the credential inputs are blank whether or not a device account exists, and
  // reading that blank form as "no device account" would hand the terminal the
  // one badge that survives a restart. See resolveDeviceAuthConfigured.
  const observedDeviceAuth = () => ({ authEmail: sbAuthEmail, authPassword: sbAuthPassword });

  /**
   * Assembles the Supabase config to persist from the current form fields.
   * `observed` carries the credentials an operation actually reached the
   * server with, which is the only evidence that device auth is configured.
   */
  const buildConfig = (
    enabled: boolean,
    status: 'disconnected' | 'connected' | 'error',
    observed?: { authEmail: string; authPassword: string },
  ) => ({
    url: sbUrl.trim(),
    anonKey: sbKey.trim(),
    authEmail: sbAuthEmail.trim(),
    authPassword: sbAuthPassword,
    deviceAuthConfigured: resolveDeviceAuthConfigured(
      supabaseConfig.deviceAuthConfigured,
      observed,
    ),
    enabled,
    status,
  });

  const persistConfig = (
    status: 'disconnected' | 'connected' | 'error',
    observed?: { authEmail: string; authPassword: string },
  ) => {
    setSupabaseConfig(buildConfig(sbEnabled, status, observed));
  };

  const hasCreds = () => {
    if (!sbUrl.trim() || !sbKey.trim()) {
      notify(t('settings.missingCreds'));
      return false;
    }
    // Zirr Cloud is store-scoped for every terminal, so a till with no device
    // account or no Store ID can reach the project and still not sync a row.
    // Name the missing piece here instead of letting the upload fail later
    // with a message that reads like a network problem.
    const gap = zirrCloudGap({
      url: sbUrl,
      authEmail: sbAuthEmail,
      authPassword: sbAuthPassword,
      storeId: sbStoreId,
    });
    if (gap) {
      notify(
        t(gap === 'device' ? 'settings.zirrCloudNeedsDevice' : 'settings.zirrCloudNeedsStore'),
        'error',
      );
      return false;
    }
    // The Store ID in the form is the one the operator means to sync as, so it
    // takes effect now rather than only on Save.
    if (sbStoreId.trim() !== storeId) setStoreId(sbStoreId.trim());
    return true;
  };

  /** Opens a Zirr Cloud shop for this account and makes this terminal its first till. */
  const handleStartShop = async (company: string, storeName: string) => {
    if (!company.trim() || !storeName.trim()) {
      notify(t('settings.startShopMissing'), 'error');
      return;
    }
    if (!sbAuthEmail.trim() || !sbAuthPassword) {
      notify(t('settings.zirrCloudNeedsDevice'), 'error');
      return;
    }
    setBusy('start');
    const result = await startZirrShop({
      authEmail: sbAuthEmail,
      authPassword: sbAuthPassword,
      company,
      storeName,
    });
    setBusy(null);
    if (!result.ok) {
      notify(
        t(
          result.reason === 'signin'
            ? 'settings.startShopSignIn'
            : result.reason === 'taken'
              ? 'settings.startShopTaken'
              : 'settings.startShopFailed',
        ),
        'error',
      );
      return;
    }
    setSbStoreId(result.storeId);
    setStoreId(result.storeId);
    persistConfig(supabaseConfig.status);
    notify(t('settings.startShopDone', { store: storeName.trim() }));
  };

  const handleSaveConfig = async () => {
    persistConfig(supabaseConfig.status);
    // Saving the form with the login taken out is how a terminal is signed out for good.
    if (!sbAuthEmail.trim() && !sbAuthPassword) removeKeptLogin();
    // The store scope is what stamps store_id on every synced row. Without a
    // way to set it, multi-store mode was documented but unreachable, and
    // running multi-store-rls-enforce.sql would have locked terminals out of
    // their own data.
    const trimmed = sbStoreId.trim();
    setStoreId(trimmed);
    notify(t('settings.configSaved'));

    // Say so here rather than letting the operator discover it as a silent
    // failure later. Leaving this blank against a database holding several
    // stores is the misconfiguration that used to pull the whole fleet onto one
    // till; sync now refuses instead, which is safe but looks like nothing
    // happening unless somebody explains it.
    if (!trimmed && sbUrl.trim() && sbKey.trim()) {
      const client = getSupabaseClient(sbUrl.trim(), sbKey.trim());
      if (client && (await storeScopeWarning(client, trimmed))) {
        notify(t('settings.storeIdRequired'), 'error');
      }
    }
  };

  const handleToggleEnabled = (value: boolean) => {
    setSbEnabled(value);
    setSupabaseConfig(buildConfig(value, supabaseConfig.status));
  };

  /** Records that this login works, here and for the next start of the app. */
  const persistConnected = () => {
    persistConfig('connected', observedDeviceAuth());
    void keepDeviceLogin({
      url: sbUrl.trim(),
      email: sbAuthEmail.trim(),
      password: sbAuthPassword,
    });
  };

  const handleTest = async () => {
    if (!hasCreds()) return;
    setBusy('test');
    // The cloud code signs in with the stored login. Without this it tested whatever was saved last, and called a
    // wrong password a success.
    persistConfig('disconnected');
    const check = await testCloudConnection(sbUrl.trim(), sbKey.trim());
    if (check !== 'ok') {
      persistConfig('error');
      setBusy(null);
      notify(t(CONNECTION_PROBLEMS[check]), 'error');
      return;
    }
    persistConnected();
    notify(t('settings.connectionSuccess'));

    // Linking is the moment the merge belongs to. Leaving it to App's effect
    // would work — both go through the same once-per-project marker — but the
    // operator is standing here having just pressed the button, so this is
    // where the result is worth showing, and where a failure is worth naming.
    setBusy('link');
    const adoption = await adoptCloudDatabase();
    setBusy(null);
    const messages = adoptionMessages(adoption);
    if (messages.length === 0) {
      // Already linked to this project, so what is owed is only what has been waiting for this connection.
      void sendWaitingNow();
      return;
    }
    if (adoptionFailed(adoption)) persistConfig('error');
    notify(
      messages.map((m) => t(m.key, m.params)).join(' '),
      adoptionFailed(adoption) ? 'error' : 'info',
    );
  };

  /**
   * Uploads this terminal's catalog, customers, staff and transactions to the
   * cloud, and records whether the attempt connected.
   */
  const handlePush = async () => {
    if (!hasCreds()) return;
    setBusy('push');
    persistConfig('disconnected');
    const ok = await pushAllToCloud(sbUrl.trim(), sbKey.trim(), {
      products,
      categories,
      customers,
      users,
      transactions,
    });
    if (ok) persistConnected();
    else persistConfig('error');
    setBusy(null);
    notify(ok ? t('settings.pushSuccess') : t('settings.pushFailed'), ok ? 'success' : 'error');
  };

  /**
   * Replaces this terminal's data with the cloud's, after confirmation.
   * Anything local that never reached the cloud is lost, which is what the
   * warning is for.
   */
  const handlePull = async () => {
    if (!hasCreds()) return;
    // A pull overwrites local data with the server's copy. If this terminal is
    // still carrying writes the server has never accepted, that copy cannot
    // contain them — so say how many are about to be thrown away rather than
    // asking the generic question.
    const owed = await pendingCloudWrites();
    const warning =
      owed > 0 ? t('settings.pullWarningPending', { count: owed }) : t('settings.pullWarning');
    if (!(await askConfirmation(warning))) return;
    setBusy('pull');
    persistConfig('disconnected');
    const data = await pullAllFromCloud(sbUrl.trim(), sbKey.trim());
    setBusy(null);
    if (!data || data === 'no-access') {
      persistConfig('error');
      notify(t(data ? 'settings.cloudNoAccess' : 'settings.pullFailed'), 'error');
      return;
    }
    // `null` means that table failed to load; an empty array means it loaded
    // and the cloud genuinely has no rows. Applying only non-empty results
    // conflated the two and then reported success either way, so a terminal
    // could be told "pull complete" having silently kept its stale local
    // transactions. Report which tables failed instead.
    const messages = pullMessages(data);
    const failed = pullFailed(data);

    if (data.categories) setCategories(data.categories);
    if (data.products) setProducts(data.products);
    if (data.customers) setCustomers(data.customers);
    // Never let a pull leave the terminal with no way back in: an empty
    // user_accounts table would wipe every local login.
    if (data.users !== 'denied' && data.users?.length) setUsers(data.users);
    if (data.transactions) setTransactions(data.transactions);

    if (failed) persistConfig('error');
    else persistConnected();
    // Every line that applies, joined — not the first one that matches. A failed
    // table and a refused staff read are independent, and an if/else chain let
    // the first hide the second, so a terminal that hit a blip on transactions
    // while also running anonymously never learned why its staff list was empty.
    notify(messages.map((m) => t(m.key, m.params)).join(' '));
  };

  /**
   * Deletes every transaction on this terminal, and in the cloud when sync is
   * on, after confirmation. Sales history is the audit trail, so this asks
   * before it acts and cannot be undone afterwards.
   */
  const handleDeleteAllTransactions = async () => {
    if (await askConfirmation(t('settings.confirmDeleteAllTransactions'))) {
      // deleteTransactions already propagates the deletion to the cloud; calling
      // deleteTransactionsCloudIfEnabled here as well doubled the largest
      // request the app makes.
      deleteTransactions(transactions.map((tx) => tx.id));
      notify(t('settings.transactionsDeleted'));
    }
  };

  /**
   * Restores every store setting to its default, after confirmation.
   * Transactions, customers and staff accounts are left alone.
   */
  const handleResetDefaults = async () => {
    if (await askConfirmation(t('settings.confirmResetDefaults'))) {
      setSettings(DEFAULT_SETTINGS);
      setPrinterConfig(DEFAULT_PRINTER);
      setPrinterForm(DEFAULT_PRINTER);
      setScannerConfig(DEFAULT_SCANNER);
      setScannerForm(DEFAULT_SCANNER);
      setEmailTemplate(DEFAULT_EMAIL_TEMPLATE);
      setKitchenStations(DEFAULT_KITCHEN_STATIONS);
      setStationForm(DEFAULT_KITCHEN_STATIONS);
      setAutoScanPrinters(true);
      setShowProductImages(false);
      // Same class of per-terminal toggle as the two above, and it sits beside
      // them in the Profile panel. Leaving it out made Reset restore two of
      // three sibling switches.
      setSoundEffects(true);
      setSupabaseConfig(DEFAULT_SUPABASE);
      setSbUrl('');
      setSbKey('');
      setSbAuthEmail('');
      setSbAuthPassword('');
      setSbEnabled(false);
      setStoreId('');
      setSbStoreId('');
      // The marker records a link that this reset has just undone. Left set,
      // re-linking the same project would skip the merge and go straight to
      // live sync, leaving whatever is local to be pushed up piecemeal.
      resetCloudAdoption();
      removeKeptLogin();
      notify(t('settings.defaultsReset'));
    }
  };

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: typeof SettingsIcon;
    danger?: boolean;
  }> = [
    { id: 'profile', label: t('settings.generalTab'), icon: SettingsIcon },
    { id: 'printer', label: t('settings.printerTab'), icon: PrinterIcon },
    // Kitchen printers and stations belong to the kitchen module.
    ...(kitchenEnabled
      ? [
          {
            id: 'kitchen_printer' as const,
            label: t('settings.kitchenPrinterTab'),
            icon: ChefHat,
          },
        ]
      : []),
    { id: 'scanner', label: t('settings.scannerTab'), icon: ScanLine },
    { id: 'supabase', label: t('settings.supabaseSync'), icon: Cloud },
    { id: 'users', label: t('settings.usersTab'), icon: Users },
    {
      id: 'danger',
      label: t('settings.dangerZone'),
      icon: AlertTriangle,
      danger: true,
    },
  ];

  const printerTypes = [
    { id: 'windows', label: t('settings.printerWindows'), icon: Usb },
    { id: 'network', label: t('settings.printerNetwork'), icon: Wifi },
    { id: 'system', label: t('settings.printerSystem'), icon: Monitor },
    { id: 'serial', label: t('settings.printerSerial'), icon: Usb },
    { id: 'bluetooth', label: t('settings.printerBluetooth'), icon: Bluetooth },
  ] as const;

  return (
    // `flex-1 min-w-0` is load-bearing, not decoration. This is a flex item of
    // <main id="desktop-view-container">, and a flex item defaults to
    // `min-width: auto` — it refuses to shrink below its content's intrinsic
    // minimum. Measured at a 390px viewport, that minimum was 973px, and since
    // <main> is `overflow-hidden` the extra 583px was CLIPPED rather than
    // scrollable: the tab strip ran off one edge, the Pull/Push buttons off the
    // other, and nothing could reach them. Every sibling screen escapes this by
    // carrying `overflow-hidden` on its own root, which zeroes its automatic
    // minimum size; this one does not, so it says so explicitly.
    <div className="h-full flex-1 min-w-0 flex flex-col bg-background text-foreground">
      <div className="shrink-0 bg-card border-b border-border px-6 py-4 flex flex-col gap-4">
        <div>
          <h2 className="page-title">{t('settings.systemControlCenter')}</h2>
        </div>

        {/* Tabs */}
        <nav
          role="tablist"
          aria-label={t('settings.systemControlCenter')}
          className="flex gap-1 overflow-x-auto no-scrollbar"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3 rounded-control text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive ? 'chosen' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <Icon size={16} />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-background">
        <div className="w-full mx-auto">
          <div key={activeTab}>
            {/* Profile / Store Tab */}
            {activeTab === 'profile' && (
              <div className="space-y-5">
                <BusinessProfilePanel
                  t={t}
                  profile={businessProfile}
                  onChange={setBusinessProfile}
                />
                <ProfilePanel
                  t={t}
                  settings={settings}
                  language={language}
                  emailTemplate={emailTemplate}
                  showProductImages={showProductImages}
                  onShowProductImagesChange={setShowProductImages}
                  soundEffects={soundEffects}
                  onSoundEffectsChange={setSoundEffects}
                  onUpdateSetting={handleUpdateSetting}
                  onLanguageChange={setLanguage}
                  onEmailTemplateChange={setEmailTemplate}
                />
                <VersionPanel t={t} />
              </div>
            )}

            {activeTab === 'printer' && (
              <PrinterPanel
                discovery={printerDiscovery}
                t={t}
                printerForm={printerForm}
                onPrinterFormChange={setPrinterForm}
                autoScanPrinters={autoScanPrinters}
                printerTypes={printerTypes}
                receiptLayout={receiptLayout}
                kitchenEnabled={kitchenEnabled}
                onUseNetworkPrinter={handleUseNetworkPrinter}
                onUseSystemPrinter={handleUseSystemPrinter}
                onAutoScanPrintersChange={setAutoScanPrinters}
                onSavePrinter={handleSavePrinter}
                onTestPrint={handleTestPrint}
                onReceiptLayoutChange={setReceiptLayout}
              />
            )}

            {activeTab === 'kitchen_printer' && (
              <KitchenPrinterPanel
                discovery={printerDiscovery}
                t={t}
                categories={categories}
                stationForm={stationForm}
                kitchenLayout={kitchenLayout}
                onAddStation={addStation}
                onAddStationFromPrinter={addStationFromPrinter}
                onUpdateStation={updateStation}
                onRemoveStation={removeStation}
                onToggleStationCategory={toggleStationCategory}
                onSaveStations={handleSaveStations}
                onKitchenLayoutChange={setKitchenLayout}
              />
            )}

            {activeTab === 'scanner' && (
              <ScannerPanel
                t={t}
                scannerForm={scannerForm}
                onScannerFormChange={setScannerForm}
                lastTestScan={lastTestScan}
                onSaveScanner={handleSaveScanner}
              />
            )}

            {activeTab === 'supabase' && (
              <SupabasePanel
                t={t}
                supabaseConfig={supabaseConfig}
                sbUrl={sbUrl}
                sbKey={sbKey}
                sbAuthEmail={sbAuthEmail}
                sbAuthPassword={sbAuthPassword}
                sbEnabled={sbEnabled}
                sbStoreId={sbStoreId}
                busy={busy}
                onSbUrlChange={setSbUrl}
                onSbKeyChange={setSbKey}
                onSbAuthEmailChange={setSbAuthEmail}
                onSbAuthPasswordChange={setSbAuthPassword}
                onSbStoreIdChange={setSbStoreId}
                onToggleEnabled={handleToggleEnabled}
                onSaveConfig={handleSaveConfig}
                onTest={handleTest}
                onStartShop={handleStartShop}
                onPull={handlePull}
                onPush={handlePush}
              />
            )}

            {activeTab === 'users' && (
              <UsersPanel
                t={t}
                users={users}
                currentUser={currentUser}
                onAddUser={openAddUser}
                onEditUser={openEditUser}
                onRemoveUser={handleRemoveUser}
              />
            )}

            {activeTab === 'danger' && (
              <DangerZonePanel
                t={t}
                onDeleteAllTransactions={handleDeleteAllTransactions}
                onResetDefaults={handleResetDefaults}
              />
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Staff Modal */}
      <AnimatePresence>
        {userModalOpen && (
          <UserModal
            t={t}
            modalRef={userModalRef}
            editingUser={editingUser}
            userName={uName}
            userRole={uRole}
            userPin={uPin}
            userActive={uActive}
            onUserNameChange={setUName}
            onUserRoleChange={setURole}
            onUserPinChange={setUPin}
            onUserActiveChange={setUActive}
            onClose={() => setUserModalOpen(false)}
            onSubmit={handleSubmitUser}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
