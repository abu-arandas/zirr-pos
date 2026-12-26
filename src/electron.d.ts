export {};

// Public (customer-safe) shape pushed to the LAN-exposed QR-menu server.
// Deliberately excludes cost, stock counts, and non-menu settings.
export interface PublicMenuProduct {
  id: string;
  name: string;
  price: number;
  category: string;
  image: string;
  inStock: boolean;
  /**
   * True when `price` is the cheapest of several variants rather than the one
   * price of the item. The menu says "from" in front of it; a flat figure would
   * have a customer read the small latte's price and be charged for a large.
   *
   * Variant names themselves are deliberately NOT sent: this payload is served
   * to any phone on the LAN, and the menu is a price list, not a stock report.
   */
  priceFrom?: boolean;
}

export interface PublicMenuCategory {
  id: string;
  name: string;
  color: string;
}

export interface PublicMenuSettings {
  storeName: string;
  storeLogo?: string;
  currency: string;
  /** Fractional digits of the store currency, so the menu prices to the same precision as the till. */
  digits?: number;
}

// Subset of electron-updater's UpdateInfo that the renderer actually reads.
export interface UpdateInfo {
  version?: string;
  releaseName?: string | null;
  releaseDate?: string;
}

/** The Supabase Auth account a till syncs as, and the project it belongs to. */
export interface DeviceLogin {
  url: string;
  email: string;
  password: string;
}

declare global {
  interface Window {
    // Injected by electron/preload.cjs when running inside Electron.
    // Undefined in a plain browser.
    electronAPI?: {
      // LAN address + actual port of the embedded QR-menu server.
      getMenuInfo: () => Promise<{ ip: string; port: number; running?: boolean }>;
      updateMenuData: (data: {
        products: PublicMenuProduct[];
        categories: PublicMenuCategory[];
        settings: PublicMenuSettings;
      }) => void;
      // The till's cloud login, encrypted by the operating system (electron/deviceLogin.cjs).
      // Undefined in builds from before it was kept.
      saveDeviceLogin?: (login: DeviceLogin) => Promise<boolean>;
      loadDeviceLogin?: () => Promise<DeviceLogin | null>;
      forgetDeviceLogin?: () => Promise<void>;
      // Streams raw ESC/POS bytes to a network printer over TCP; resolves true on success.
      printEscpos?: (payload: { ip: string; port: number; data: number[] }) => Promise<boolean>;
      // Silently prints a receipt HTML document to a named OS printer (no dialog).
      printHtml?: (payload: { html: string; deviceName?: string }) => Promise<boolean>;
      // Streams raw ESC/POS bytes to a named local/USB Windows printer via the
      // spooler (RAW datatype) — silent receipt + cash-drawer pulse.
      printRaw?: (payload: { printerName: string; data: number[] }) => Promise<boolean>;
      // Lists the OS printers visible to the app window (undefined pre-upgrade builds).
      listPrinters?: () => Promise<
        Array<{
          name: string;
          displayName: string;
          description: string;
          status: number;
          isDefault: boolean;
        }>
      >;
      // Scans the local /24 subnet for open TCP 9100 hosts; resolves responding IPs.
      scanNetworkPrinters?: (opts?: { port?: number; timeoutMs?: number }) => Promise<string[]>;
      // The preload strips Electron's IpcRendererEvent before calling back, so
      // these receive the message alone — see electron/preload.cjs for why the
      // event must not cross the bridge.
      onMenuServerError?: (callback: (message: string) => void) => () => void;
      checkForUpdates?: () => Promise<{
        status: string;
        version?: string;
        error?: string;
        // Why the updater is behaving as it is — see electron/updatePolicy.cjs.
        policy?: string;
        // False when the build is unsigned: a downloaded update waits for an
        // operator to apply it via installUpdate().
        installSilently?: boolean;
      }>;
      installUpdate?: () => Promise<boolean>;
      onUpdateAvailable?: (callback: (info: UpdateInfo) => void) => () => void;
      onUpdateDownloaded?: (callback: (info: UpdateInfo) => void) => () => void;
    };
  }
}
