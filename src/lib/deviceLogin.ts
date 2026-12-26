import type { DeviceLogin } from '../electron';

/**
 * The till's cloud login across restarts. It lives encrypted beside the app's data (electron/deviceLogin.cjs) and
 * never in IndexedDB. A plain browser has no such place, so there it is asked for again after a reload.
 */

const sameProject = (a: string, b: string): boolean => a.trim() === b.trim();

/** Keeps the login that has just worked. Failing to is not an error: the till asks for it after a restart. */
export async function keepDeviceLogin(login: DeviceLogin): Promise<void> {
  if (!login.email || !login.password) return;
  try {
    await window.electronAPI?.saveDeviceLogin?.(login);
  } catch (err) {
    console.warn('The device login was not kept:', err);
  }
}

/** The kept login for this project, or null. One that belongs to another project is never sent to this one. */
export async function keptDeviceLogin(url: string): Promise<DeviceLogin | null> {
  try {
    const login = (await window.electronAPI?.loadDeviceLogin?.()) ?? null;
    return login && sameProject(login.url, url) ? login : null;
  } catch (err) {
    console.warn('The device login could not be read:', err);
    return null;
  }
}

export async function forgetDeviceLogin(): Promise<void> {
  try {
    await window.electronAPI?.forgetDeviceLogin?.();
  } catch (err) {
    console.warn('The device login could not be removed:', err);
  }
}
