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

/** What the till is in the middle of: it updates at opening only when that is nothing. */
export interface TillActivity {
  /** A shift, a bill, a held order or a sale is open. */
  openWork: boolean;
  /** When the last sale was made, in milliseconds, or null before the first one. */
  lastSaleAt: number | null;
  language: string;
}

/** How the look for a new version went at the last opening (electron/updateFlow.cjs). */
export interface UpdateStatus {
  outcome: string | null;
  /** The newer version this till has found and not installed yet. */
  waiting: string | null;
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
      reportActivity?: (activity: TillActivity) => void;
      // Null in the browser version and in a development build, which don't update themselves.
      getUpdateStatus?: () => Promise<UpdateStatus | null>;
    };
  }
}
