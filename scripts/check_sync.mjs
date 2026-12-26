// Guards what a till must never lose to the cloud, by running the app's own sync code against a pretend one:
//
//   * a sale made while sync is switched off goes up when it is switched on again;
//   * a pull never takes a sale off the till that still has to go up;
//   * a till that lost its access keeps its products, customers, sales and staff, and carries on when it is back;
//   * a till that is not signed in sends nothing, says so, and keeps its sales;
//   * after a restart it signs itself in with the login kept on this computer;
//   * that login is written encrypted, or not at all.
//
// Run from the project root:   npm run check:sync
//
// Nothing here leaves this computer: fetch and WebSocket are replaced before the app's code is loaded.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

const { saveDeviceLogin, loadDeviceLogin, forgetDeviceLogin } = createRequire(import.meta.url)(
  '../electron/deviceLogin.cjs',
);

/* ── What a browser has and Node does not ─────────────────────────────────── */

/** One IndexedDB store in memory, as much of it as idb-keyval uses. */
const disk = new Map();
const request = (run) => {
  const req = { result: undefined };
  queueMicrotask(() => {
    req.result = run?.();
    req.onsuccess?.();
    req.oncomplete?.();
  });
  return req;
};
const objectStore = {
  get: (key) => request(() => structuredClone(disk.get(key))),
  put: (value, key) => void disk.set(key, structuredClone(value)),
  delete: (key) => void disk.delete(key),
  get transaction() {
    return request();
  },
};
globalThis.indexedDB = {
  open: () => request(() => ({ transaction: () => ({ objectStore: () => objectStore }) })),
};

let keptLogin = null;
globalThis.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
  electronAPI: {
    saveDeviceLogin: async (login) => Boolean((keptLogin = { ...login })),
    loadDeviceLogin: async () => keptLogin,
    forgetDeviceLogin: async () => void (keptLogin = null),
  },
};

/* ── The pretend cloud ────────────────────────────────────────────────────── */

const EMAIL = 'till@example.com';
const PASSWORD = 'right';
const STORE = 'shop-1';
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const EXPIRES = Math.floor(Date.now() / 1000) + 3600;
const TOKEN = [part({ alg: 'HS256', typ: 'JWT' }), part({ sub: 'u1', exp: EXPIRES }), 'c2ln'].join(
  '.',
);

const cloud = {};
const resetCloud = () =>
  Object.assign(cloud, {
    online: true,
    /** False once the subscription has run out: reads answer nothing, writes are refused. */
    open: true,
    tables: { products: {}, categories: {}, customers: {}, transactions: {}, user_accounts: {} },
    unsignedWrites: 0,
    signIns: 0,
    /** Runs at every request: what happens at the till while one is under way. */
    onRequest: null,
  });

const reply = (status, body) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

globalThis.fetch = async (input, init = {}) => {
  cloud.onRequest?.();
  if (!cloud.online) throw new TypeError('fetch failed');
  const url = new URL(typeof input === 'string' ? input : input.url);
  const headers = new Headers(init.headers);
  const method = init.method ?? 'GET';

  if (url.pathname === '/auth/v1/token') {
    cloud.signIns += 1;
    const { password, refresh_token: refresh } = JSON.parse(init.body);
    if (password !== PASSWORD && !refresh) {
      return reply(400, { code: 'invalid_credentials', message: 'Invalid login credentials' });
    }
    return reply(200, {
      access_token: TOKEN,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: EXPIRES,
      refresh_token: 'r',
      user: { id: 'u1', aud: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {} },
    });
  }

  const signedIn = headers.get('authorization') === `Bearer ${TOKEN}`;
  const allowed = signedIn && cloud.open;
  const name = url.pathname.split('/').pop().replace('user_accounts_public', 'user_accounts');
  if (url.pathname.includes('/rpc/')) {
    return name === 'pos_store_count' && signedIn
      ? reply(200, allowed ? 1 : 0)
      : reply(403, { code: '42501', message: 'permission denied' });
  }
  if (name === 'stores') return reply(200, allowed ? [{ id: STORE }] : []);
  const table = cloud.tables[name];
  if (!table) return reply(404, { code: 'PGRST205', message: 'no such table' });

  if (method === 'POST') {
    if (!signedIn) cloud.unsignedWrites += 1;
    if (!allowed) return reply(403, { code: '42501', message: 'row-level security' });
    for (const row of [JSON.parse(init.body)].flat()) table[row.id] = { ...table[row.id], ...row };
    return reply(201);
  }
  if (method === 'DELETE') {
    if (!allowed) return reply(204);
    const ids = (url.searchParams.get('id') ?? '').replace(/^in\.\(|\)$/g, '').split(',');
    for (const id of ids) delete table[id.replaceAll('"', '')];
    return reply(200, []);
  }
  const from = url.searchParams.get('id') ?? '';
  const rows = (allowed ? Object.values(table) : [])
    .filter((row) => !from.startsWith('gt.') || row.id > from.slice(3))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  return reply(200, rows.slice(0, Number(url.searchParams.get('limit') ?? 1000)));
};

/** Lets every channel join, which is what makes the till refresh all its tables. */
globalThis.WebSocket = class {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 0;
  constructor() {
    queueMicrotask(() => {
      this.readyState = 1;
      this.onopen?.({});
    });
  }
  send(text) {
    const message = JSON.parse(text);
    const [joinRef, ref, topic, event, payload] = Array.isArray(message)
      ? message
      : [message.join_ref, message.ref, message.topic, message.event, message.payload];
    const changes = event === 'phx_join' ? (payload.config?.postgres_changes ?? []) : [];
    const answer = {
      status: 'ok',
      response: { postgres_changes: changes.map((change, i) => ({ id: i + 1, ...change })) },
    };
    const data = Array.isArray(message)
      ? [joinRef, ref, topic, 'phx_reply', answer]
      : { join_ref: joinRef, ref, topic, event: 'phx_reply', payload: answer };
    queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }
  close() {
    this.readyState = 3;
    this.onclose?.({ code: 1000, reason: '', wasClean: true });
  }
};

/* ── The app ──────────────────────────────────────────────────────────────── */

let server;
const app = {};
const quiet = { warn: console.warn, error: console.error };

before(async () => {
  // What a till logs about a cloud that refuses it is expected here.
  console.warn = () => {};
  console.error = () => {};
  server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
  });
  for (const file of [
    'lib/cloudAdoption',
    'lib/cloudLink',
    'lib/deviceLogin',
    'lib/outbox',
    'lib/realtimeSync',
    'lib/sync',
    'lib/supabase/zirrCloud',
    'stores/authStore',
    'stores/cloudHealthStore',
    'stores/customerStore',
    'stores/productStore',
    'stores/settingsStore',
    'stores/transactionStore',
  ]) {
    Object.assign(app, await server.ssrLoadModule(`/src/${file}.ts`));
  }
});

after(async () => {
  app.stopRealtimeSync?.();
  app.stopCloudLink?.();
  Object.assign(console, quiet);
  await server?.close();
});

const settings = () => app.useSettingsStore.getState();
const configure = (change) =>
  settings().setSupabaseConfig({ ...settings().supabaseConfig, ...change });
const problem = () => app.useCloudHealthStore.getState().problem;
const salesHere = () => app.useTransactionStore.getState().transactions.map((sale) => sale.id);
const salesInCloud = () => Object.keys(cloud.tables.transactions).sort();
const owed = () => app.pendingOperationCount();

const makeSale = (id) => ({
  id,
  timestamp: '2026-12-26T10:00:00.000Z',
  items: [{ productId: 'p1', productName: 'Tea', price: 1, cost: 0, quantity: 1 }],
  subtotal: 1,
  tax: 0,
  discount: 0,
  total: 1,
  paymentMethod: 'cash',
  status: 'completed',
  cashierId: 'u1',
  cashierName: 'Rana',
});

/** What saleService does with a sale: on the till first, then owed to the cloud. */
const sell = async (id) => {
  const sale = makeSale(id);
  app.useTransactionStore.setState((state) => ({ transactions: [sale, ...state.transactions] }));
  await app.syncToCloudIfEnabled(undefined, undefined, undefined, [sale]);
};

const until = async (what, done) => {
  for (let i = 0; i < 200; i += 1) {
    if (await done()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`Waited five seconds for ${what}`);
};

/** Joins live sync and waits until the refresh that follows has been dealt with. */
const pullLive = async () => {
  assert.equal(await app.startRealtimeSync(), true);
  await new Promise((resolve) => setTimeout(resolve, 900));
};

const everythingHere = () => ({
  products: app.useProductStore.getState().products.length,
  customers: app.useCustomerStore.getState().customers.length,
  sales: salesHere().length,
  staff: app.useAuthStore.getState().users.length,
});

beforeEach(async () => {
  app.stopRealtimeSync();
  app.stopCloudLink();
  resetCloud();
  keptLogin = null;
  await app.clearOutbox();
  app.useCloudHealthStore.setState({ problem: null });
  app.useProductStore.setState({
    products: [
      {
        id: 'p1',
        name: 'Tea',
        sku: 'T1',
        barcode: '1',
        price: 1,
        cost: 0,
        stock: 9,
        minStock: 1,
        categoryId: 'c1',
        variants: [],
        modifiers: [],
      },
    ],
    categories: [{ id: 'c1', name: 'Drinks', color: 'badge-blue' }],
  });
  app.useCustomerStore.setState({
    customers: [{ id: 'k1', name: 'Omar', phone: '0790000000', points: 0, totalSpent: 0 }],
  });
  app.useTransactionStore.setState({ transactions: [] });
  app.useAuthStore.setState({
    users: [
      { id: 'u1', name: 'Rana', role: 'admin', pin: 'x', active: true, createdAt: '2026-12-01' },
    ],
  });
  settings().setStoreId(STORE);
  settings().setCloudAdoptedFor('');
  settings().setSupabaseConfig({
    url: app.ZIRR_CLOUD.url,
    anonKey: app.ZIRR_CLOUD.anonKey,
    authEmail: EMAIL,
    authPassword: PASSWORD,
    enabled: true,
    status: 'connected',
  });
  assert.equal((await app.adoptCloudDatabase()).outcome, 'adopted');
});

/* ── The rules ────────────────────────────────────────────────────────────── */

test('a sale goes up as it is made', async () => {
  await sell('s1');
  assert.deepEqual(salesInCloud(), ['s1']);
  assert.equal(await owed(), 0);
});

test('sales made while sync is off go up when it is switched on, and stay on the till', async () => {
  configure({ enabled: false });
  await sell('s1');
  await sell('s2');
  assert.deepEqual(salesInCloud(), []);
  assert.equal(await owed(), 1, 'sales made while sync is off are gathered into one entry');

  // Live sync refreshes before the queue has gone up: the sales must survive that too.
  configure({ enabled: true });
  await pullLive();
  assert.deepEqual(salesHere().sort(), ['s1', 's2']);

  await app.retryPendingCloudWrites();
  assert.deepEqual(salesInCloud(), ['s1', 's2']);
  await pullLive();
  assert.deepEqual(salesHere().sort(), ['s1', 's2']);
  assert.equal(await owed(), 0);
});

test('a sale deleted while sync is off stays deleted', async () => {
  await sell('s1');
  configure({ enabled: false });
  app.useTransactionStore.getState().deleteTransactions(['s1']);
  await until('the deletion to be queued', async () => (await owed()) === 1);
  configure({ enabled: true });
  await app.retryPendingCloudWrites();
  assert.deepEqual(salesInCloud(), []);
});

test('nothing is queued on a till that was never linked', async () => {
  settings().setCloudAdoptedFor('');
  configure({ enabled: false });
  await sell('s1');
  assert.equal(await owed(), 0);
});

test('a day of sales with sync off becomes a handful of entries', async () => {
  configure({ enabled: false });
  for (let i = 0; i < 450; i += 1) await sell(`s${i}`);
  assert.equal(await owed(), 3);
  configure({ enabled: true });
  await app.retryPendingCloudWrites();
  assert.equal(salesInCloud().length, 450);
});

test('a till that lost its access keeps everything, and carries on when it is back', async () => {
  await sell('s1');
  const before = everythingHere();
  cloud.open = false;

  await pullLive();
  assert.deepEqual(everythingHere(), before);
  assert.equal(problem(), 'access');

  await sell('s2');
  assert.equal(await owed(), 1);
  assert.equal(await app.pullAllFromCloud(app.ZIRR_CLOUD.url, app.ZIRR_CLOUD.anonKey), 'no-access');

  cloud.open = true;
  const pulled = await app.pullAllFromCloud(app.ZIRR_CLOUD.url, app.ZIRR_CLOUD.anonKey);
  assert.deepEqual(
    pulled.transactions.map((sale) => sale.id),
    ['s1'],
  );
  assert.equal(problem(), null, 'a pull that worked clears the warning');

  app.useCloudHealthStore.setState({ problem: 'access' });
  await app.checkCloudLink({ now: true });
  assert.equal(problem(), null);
  assert.deepEqual(salesInCloud(), ['s1', 's2']);
  await pullLive();
  assert.deepEqual(salesHere().sort(), ['s1', 's2']);
});

test('rows another till deleted still go, while the cloud knows this one', async () => {
  await sell('s1');
  await sell('s2');
  delete cloud.tables.transactions.s1;
  await pullLive();
  assert.deepEqual(salesHere(), ['s2']);
  assert.equal(problem(), null);
});

test('a till without its login sends nothing, says so and keeps its sales', async () => {
  configure({ authEmail: undefined, authPassword: undefined });
  await sell('s1');
  assert.equal(cloud.unsignedWrites, 0);
  assert.equal(problem(), 'signin');
  assert.equal(await owed(), 1);
  assert.equal((await app.peekOutbox())[0].attempts, 0, 'waiting for a login is not a failed try');
});

test('after a restart it signs itself in with the login kept on this computer', async () => {
  await app.keepDeviceLogin({ url: app.ZIRR_CLOUD.url, email: EMAIL, password: PASSWORD });
  configure({ authEmail: undefined, authPassword: undefined });
  await sell('s1');
  await app.checkCloudLink();
  assert.equal(problem(), null);
  assert.deepEqual(salesInCloud(), ['s1']);
});

test('without internet it does not ask for a login it already has', async () => {
  await app.keepDeviceLogin({ url: app.ZIRR_CLOUD.url, email: EMAIL, password: PASSWORD });
  configure({ authEmail: undefined, authPassword: undefined, status: 'error' });
  cloud.online = false;
  await app.checkCloudLink({ now: true });
  assert.equal(problem(), null);
});

test('settings changed during a check are not called connected by it', async () => {
  configure({ status: 'error' });
  cloud.onRequest = () => {
    cloud.onRequest = null;
    configure({ anonKey: 'another-key' });
  };
  await app.checkCloudLink({ now: true });
  assert.equal(settings().supabaseConfig.anonKey, 'another-key');
  assert.equal(settings().supabaseConfig.status, 'error');
});

test('a connection that comes back during a failing try is used at once', async () => {
  configure({ enabled: false });
  await sell('s1');
  let fail;
  const drained = app.flushOutbox(() => new Promise((resolve) => (fail = () => resolve(false))));
  await until('the try to begin', () => Boolean(fail));
  await app.retryOutboxNow();
  fail();
  await drained;
  assert.equal((await app.peekOutbox())[0].nextAttemptAt, 0);

  await app.flushOutbox(async () => false);
  assert.ok(
    (await app.peekOutbox())[0].nextAttemptAt > Date.now(),
    'an ordinary failure still waits',
  );
});

test('a login kept for another project is never used', async () => {
  await app.keepDeviceLogin({ url: 'https://other.example', email: EMAIL, password: PASSWORD });
  configure({ authEmail: undefined, authPassword: undefined });
  await app.checkCloudLink({ now: true });
  assert.equal(problem(), 'signin');
  assert.equal(settings().supabaseConfig.authPassword, undefined);
});

test('a refused login and a store that is not shown are not called connected', async () => {
  const { url, anonKey } = app.ZIRR_CLOUD;
  assert.equal(await app.testCloudConnection(url, anonKey), 'ok');
  cloud.open = false;
  assert.equal(await app.testCloudConnection(url, anonKey), 'access');
  configure({ authEmail: 'other@example.com', authPassword: 'wrong' });
  assert.equal(await app.testCloudConnection(url, anonKey), 'signin');
  cloud.online = false;
  assert.equal(await app.testCloudConnection(url, anonKey), 'signin');
});

test('the kept login is encrypted on disk, or not there at all', () => {
  const folder = mkdtempSync(join(tmpdir(), 'zirr-login-'));
  const file = join(folder, 'device-login.bin');
  const flip = (bytes) => Buffer.from(bytes.map((byte) => byte ^ 0x5a));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (text) => flip(Buffer.from(text)),
    decryptString: (bytes) => flip(bytes).toString(),
  };
  const login = { url: 'https://a.example', email: EMAIL, password: PASSWORD };
  try {
    const locked = { ...safeStorage, isEncryptionAvailable: () => false };
    assert.equal(saveDeviceLogin({ file, safeStorage: locked }, login), false);
    assert.equal(existsSync(file), false);

    assert.equal(saveDeviceLogin({ file, safeStorage }, { ...login, extra: 1 }), true);
    assert.equal(readFileSync(file).includes(PASSWORD), false);
    assert.deepEqual(loadDeviceLogin({ file, safeStorage }), login);
    assert.equal(saveDeviceLogin({ file, safeStorage }, { url: login.url, email: EMAIL }), false);

    forgetDeviceLogin({ file });
    assert.equal(loadDeviceLogin({ file, safeStorage }), null);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
