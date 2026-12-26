/* global document, getComputedStyle, KeyboardEvent, NodeFilter -- the functions given to run() work inside the page */
// Opens the app on a sample shop and measures every screen as a cashier meets it, on the smallest till it
// supports, in Arabic and English, light and dark:
//
//   * everything that can be pressed is at least 44 x 44 pixels;
//   * no text is under 12 pixels;
//   * text stands out from what is behind it by at least 4.5 to 1.
//
// On the way it pays, and checks that an exact cash sale takes three taps, that the next item begins the next
// sale, that leaving a table's bill with Escape does not put it on the next customer, and that a table's order
// reaches its bill at the price it was rung up at.
//
// Run from the project root:   npm run check:touch
// On Linux without a screen:   xvfb-run -a npm run check:touch
//
// This is an Electron program: the app ships in Electron, so nothing extra is installed to look at it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, BrowserWindow } from 'electron';
import { createServer } from 'vite';

const WIDTH = 1024;
const HEIGHT = 768;
const SCREENS = [
  'register',
  'tables',
  'kitchen',
  'dashboard',
  'inventory',
  'history',
  'customers',
  'shift',
  'qrmenu',
  'settings',
];
const LOOKS = [
  ['en', 'light'],
  ['ar', 'dark'],
  ['ar', 'light'],
  ['en', 'dark'],
];

const profile = mkdtempSync(join(tmpdir(), 'zirr-pos-check-'));
app.setPath('userData', profile);
// The app opens its own files here and nothing else, and Chromium's sandbox refuses to start as root.
app.commandLine.appendSwitch('no-sandbox');
// The app then fades where it would slide, so there is less to wait for.
app.commandLine.appendSwitch('force-prefers-reduced-motion');
app.on('window-all-closed', () => {});

/** A value as it is written in a script. JSON leaves four characters alone that a script reads differently. */
const literal = (value) =>
  JSON.stringify(value).replace(
    /[<>\u2028\u2029]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );

const DIALOG = '[role=dialog], [role=alertdialog]';
const PAYMENT = '#payment-modal';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fills the stores with a small café: products low and out of stock, open tables, tickets, sales, a shift. */
async function seed(language, theme) {
  const load = async (name) => {
    const module = await import(/* @vite-ignore */ `/src/stores/${name}.ts`);
    // What a store finds on disk replaces what was put in it before, so nothing goes in until it has looked.
    const store = Object.values(module).find((value) => value?.persist);
    while (!store.persist.hasHydrated()) await new Promise((resolve) => setTimeout(resolve, 20));
    return module;
  };
  const { useSettingsStore } = await load('settingsStore');
  const { useProductStore } = await load('productStore');
  const { useCustomerStore } = await load('customerStore');
  const { useTableStore } = await load('tableStore');
  const { useKdsStore } = await load('kdsStore');
  const { useShiftStore } = await load('shiftStore');
  const { useTabStore } = await load('tabStore');
  const { useAuthStore } = await load('authStore');
  const { commitSale } = await import(/* @vite-ignore */ '/src/services/saleService.ts');
  const { legacyProfile } = await import(/* @vite-ignore */ '/src/lib/businessProfile.ts');

  const user = { id: 'u1', name: 'Sami', role: 'admin', active: true, pin: '', createdAt: '' };
  const settings = useSettingsStore.getState();
  settings.setLanguage(language);
  settings.setDarkMode(theme === 'dark');
  useSettingsStore.setState({
    onboardingComplete: true,
    businessProfile: legacyProfile(),
    settings: { ...settings.settings, taxRate: 16, loyaltyPointValue: 0.01 },
    // A printer without an address, so that a sale ends the way it does when the receipt fails to print.
    printerConfig: { ...settings.printerConfig, type: 'network', ipAddress: '' },
  });
  const products = [
    ['Espresso', 1.5, 40],
    ['قهوة عربية', 1.25, 40],
    ['Chocolate cake with hazelnut cream', 14.25, 4],
    ['موهيتو فراولة', 3.25, 0],
  ];
  useProductStore.setState({
    categories: [{ id: 'c1', name: 'Hot drinks', color: 'blue' }],
    products: products.map(([name, price, stock], i) => ({
      id: `p${i}`,
      name,
      price,
      cost: price / 2,
      stock,
      minStock: 5,
      category: 'c1',
      sku: `SKU-10${i}`,
      image: '',
    })),
  });
  useCustomerStore.setState({
    customers: [
      {
        id: 'k1',
        name: 'Lina Haddad',
        phone: '0790000000',
        email: '',
        points: 80,
        joinedDate: '2026-01-01',
      },
      {
        id: 'k2',
        name: 'سامي خليل',
        phone: '0790000001',
        email: '',
        points: 1340,
        joinedDate: '2026-01-01',
      },
    ],
  });
  const staff = [
    user,
    { ...user, id: 'u2', name: 'Rana', role: 'manager' },
    { ...user, id: 'u3', name: 'سارة', role: 'cashier' },
  ];
  useAuthStore.setState({ users: staff, currentUser: user });

  useShiftStore.getState().openShift(user.name, 50);
  const shift = useShiftStore.getState();
  shift.addCashMovement({ type: 'pay_out', amount: 6.5, reason: 'Milk', performedBy: user.name });
  for (const [index, paymentMethod] of ['cash', 'card', 'mobile'].entries()) {
    commitSale({
      cartItems: [
        { productId: `p${index}`, productName: products[index][0], price: 2, cost: 1, quantity: 2 },
      ],
      discountType: 'none',
      discountValue: 0,
      paymentMethod,
      splitMode: false,
      splitPayments: [],
      cashPaidText: '100',
      selectedCustomerId: null,
      activeCustomerName: null,
      currentUser: user,
      currentShiftId: shift.currentShiftId,
      settings: useSettingsStore.getState().settings,
    });
  }
  const tab = useTabStore.getState().openTab({
    label: 'T5',
    customerId: null,
    customerName: null,
    openedBy: user.name,
  });
  const line = { productId: 'p1', productName: products[1][0], price: 1.25, cost: 1, quantity: 2 };
  useTabStore.getState().addRound(tab.id, [line], null);

  const now = Date.now();
  useTableStore.setState({
    tables: ['available', 'occupied', 'bill_requested', 'reserved'].map((status, i) => ({
      id: `t${i}`,
      name: `T${i + 1}`,
      seats: 4,
      section: 'Main Hall',
      status,
      totalAmount: status === 'bill_requested' ? 18.5 : undefined,
      activeSince: i === 1 || i === 2 ? new Date(now - 47 * 60_000).toISOString() : undefined,
    })),
  });
  for (const [i, orderType] of ['dine_in', 'takeaway', 'delivery'].entries()) {
    useKdsStore.getState().addTicket({
      orderNumber: `A1${i}`,
      orderType,
      tableNumber: '2',
      items: [{ productId: 'p1', productName: products[1][0], quantity: 2, notes: 'No sugar' }],
    });
  }
  // One ticket at each step and at each colour of the clock.
  useKdsStore.setState((state) => ({
    tickets: state.tickets.map((ticket, i) => ({
      ...ticket,
      status: ['pending', 'preparing', 'ready'][i % 3],
      createdAt: new Date(now - i * 6 * 60_000).toISOString(),
    })),
  }));
}

/** Takes everything out again, as on a shop's first day. */
async function emptyTheShop() {
  const put = async (name, state) => {
    const module = await import(/* @vite-ignore */ `/src/stores/${name}.ts`);
    Object.values(module)
      .find((value) => value?.persist)
      .setState(state);
  };
  await put('productStore', { products: [], categories: [] });
  await put('customerStore', { customers: [] });
  await put('transactionStore', { transactions: [] });
  await put('tableStore', { tables: [] });
  await put('tabStore', { tabs: [] });
  await put('kdsStore', { tickets: [] });
}

/** Runs in the page: what breaks the rules on the open window, or on the screen when there is none. */
function measure() {
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((value) => {
      const share = value / 255;
      return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // A canvas turns any colour the browser knows into red, green and blue, on top of what is behind it.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const paint = (colour, behind) => {
    pen.fillStyle = `rgb(${behind.join(',')})`;
    pen.fillRect(0, 0, 1, 1);
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const ancestors = (element) => {
    const list = [];
    for (let node = element; node; node = node.parentElement) list.push(node);
    return list;
  };
  const isShown = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== 'hidden';
  };
  const root =
    [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].pop() ?? document.body;
  const found = new Set();

  const pressed =
    'button, a[href], select, summary, [role=button], [role=tab], [role=checkbox], input:not([type=hidden])';
  for (const element of root.querySelectorAll(pressed)) {
    if (!isShown(element)) continue;
    const isTick = element.matches('input[type=checkbox], input[type=radio]');
    const box = ((isTick && element.closest('label')) || element).getBoundingClientRect();
    // Layout works in fractions of a pixel.
    if (Math.min(box.width, box.height) >= 43.5) continue;
    const name = element.ariaLabel || element.textContent.trim() || element.id || element.tagName;
    found.add(
      `small target: ${name.slice(0, 40)} (${Math.round(box.width)} x ${Math.round(box.height)})`,
    );
  }

  const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (words.nextNode()) {
    const text = words.currentNode.textContent.trim();
    const element = words.currentNode.parentElement;
    if (!text || !isShown(element) || element.closest('script, style')) continue;
    const style = getComputedStyle(element);
    const size = parseFloat(style.fontSize);
    if (size < 12) found.add(`small text: ${text.slice(0, 40)} (${size}px)`);

    // What cannot be used is dimmed on purpose.
    if (element.closest(':disabled, [aria-disabled=true]')) continue;
    const chain = ancestors(element);
    let behind = [255, 255, 255];
    for (const node of [...chain].reverse())
      behind = paint(getComputedStyle(node).backgroundColor, behind);
    const opacity = chain.reduce((total, node) => total * getComputedStyle(node).opacity, 1);
    const ink = paint(style.color, behind).map((v, i) => v * opacity + behind[i] * (1 - opacity));
    const [dark, light] = [luminance(ink), luminance(behind)].sort((a, b) => a - b);
    const contrast = (light + 0.05) / (dark + 0.05);
    if (contrast < 4.5) found.add(`pale text: ${text.slice(0, 40)} (${contrast.toFixed(2)} to 1)`);
  }
  return [...found];
}

/** Resolves once nothing on the page is still fading or sliding in. */
async function settle() {
  const isMoving = () =>
    document
      .getAnimations()
      .some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
  const deadline = Date.now() + 2_000;
  do await new Promise((resolve) => setTimeout(resolve, 150));
  while (isMoving() && Date.now() < deadline);
}

/** Opens the app in one language and theme, goes through its screens, and lists what breaks the rules. */
async function inspect(url, language, theme) {
  const window = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    useContentSize: true,
    // A partition of its own, so that each look starts from an empty till.
    webPreferences: {
      offscreen: true,
      backgroundThrottling: false,
      partition: `${language}-${theme}`,
    },
  });

  // An error inside the page comes back with its message, which executeJavaScript would drop.
  const run = async (fn, ...args) => {
    const call = `(${fn})(${args.map(literal).join(',')})`;
    const { value, error } = await window.webContents.executeJavaScript(
      `(async () => { try { return { value: await ${call} } } catch (e) { return { error: String(e?.stack ?? e) } } })()`,
    );
    if (error) {
      const shown = await window.webContents.executeJavaScript('document.body.innerText');
      throw new Error(`${language} ${theme}: ${error}\nThe page showed: ${shown.slice(0, 300)}`);
    }
    return value;
  };
  /** Resolves once something matches: screens and windows are fetched the first time they open. */
  const appears = (selector) =>
    run(async (s) => {
      const deadline = Date.now() + 10_000;
      while (!document.querySelector(s)) {
        if (Date.now() > deadline) throw new Error(`nothing matches ${s}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }, selector);
  /** Presses something and waits for what it opens, if it opens anything. */
  const click = async (selector, opens = 'body') => {
    await appears(selector);
    await run((s) => document.querySelector(s).click(), selector);
    await appears(opens);
    await run(settle);
  };
  const open = async (screen) => {
    await click(`#nav-btn-${screen}`);
    await appears(`#nav-btn-${screen}[aria-current=page]`);
    await run(settle);
  };

  const textOf = (selector) => run((s) => document.querySelector(s)?.textContent ?? null, selector);
  const isShown = (selector) => run((s) => document.querySelector(s) !== null, selector);
  const isPressed = (selector) =>
    run((s) => document.querySelector(s)?.getAttribute('aria-pressed') === 'true', selector);

  let views = 0;
  const problems = [];
  const expect = (holds, rule) => {
    if (!holds) throw new Error(`${language} ${theme}: ${rule}`);
  };
  const look = async (name) => {
    views += 1;
    let found = await run(measure);
    if (found.length > 0) {
      // Something may still have been moving: only what is there a moment later counts.
      await wait(700);
      const again = new Set(await run(measure));
      found = found.filter((item) => again.has(item));
    }
    problems.push(...found.map((item) => `${language} ${theme}, ${name}: ${item}`));
  };

  await window.loadURL(url);
  await appears('#root > *');
  await run(seed, language, theme);
  await appears('#nav-btn-register');

  for (const screen of SCREENS) {
    await open(screen);
    await look(screen);
    const tabs = await run(() => document.querySelectorAll('main [role=tab]').length);
    for (let i = 1; i < tabs; i += 1) {
      await run((index) => document.querySelectorAll('main [role=tab]')[index].click(), i);
      await run(settle);
      await look(`${screen}, tab ${i + 1}`);
    }
  }

  await open('inventory');
  await click('#inventory-row-p0', '#product-panel');
  await look('a product being edited');
  await click('#product-panel .icon-btn');
  await open('history');
  await click('.sale-number', '#receipt-view-section');
  await look('one sale');
  await open('customers');
  await click('#crm-card-k1');
  await look('one customer');
  await open('shift');
  await click('#count-drawer-btn', DIALOG);
  await click('[role=dialog] li button:last-child');
  await look('counting the drawer');
  await click('#use-count-btn');

  // An order travels from the table to the register, onto the bill and back to the table, at one price.
  await open('tables');
  await click('#edit-tables-btn');
  await look('tables being edited');
  await click('#edit-tables-btn');
  await click('#table-t2', '#table-panel');
  await look('a table that asked for its bill');
  await click('#table-t0', '#table-panel');
  await look('a free table');
  await click('.table-main-action', '#serving-table');
  await click('.product-card');
  await look("a table's order");
  const ordered = await textOf('#cart-pricing-summary [aria-live] .num');
  await click('#add-to-bill-btn');
  expect((await textOf('#serving-table')) === null, 'the register still serves the table');
  await open('tables');
  await click('#table-t0', '#table-total');
  await look('a table with an order');
  expect((await textOf('#table-total')) === ordered, "the table's bill is not what was ordered");
  await click('.table-main-action', '#serving-table');
  await click('#serving-table .icon-btn');
  await click('.product-card');
  await click('.product-card');
  await look('a sale');
  await click('#cart-promos-box button');
  await look('adding a discount');
  await click('#cart-promos-box button:last-child');
  await click('#hold-order-btn', DIALOG);
  await look('naming a parked order');
  await click('[role=dialog] .btn-primary, [role=alertdialog] .btn-primary');
  await click('#open-held-orders-btn', DIALOG);
  await look('parked orders');
  await click('[role=dialog] .btn-primary');
  await click('#cart-items-container .icon-btn.ms-auto');
  await look('a line just removed');
  await click('#undo-remove-btn');

  await click('#open-tabs-btn', DIALOG);
  await look('open tabs');
  await click('.settle-tab-btn', PAYMENT);
  await look("paying a table's bill");
  const tabBill = await textOf('#amount-to-pay');
  await run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  await run(settle);
  await click('#cart-section .btn-main', PAYMENT);
  expect(
    (await textOf('#amount-to-pay')) !== tabBill,
    "after Escape the next checkout still asks for the table's bill",
  );
  await click('#split-toggle-btn');
  await look('splitting a payment');
  await click('#pay-method-cash');
  await look('paying in cash');
  await click('.pad-key');
  await look('too little cash');
  await click('.quick-cash-btn');
  await click('#complete-order-btn', '#sale-done-panel');
  await look('a finished sale whose receipt did not print');
  expect((await textOf('#cart-section')) === null, 'the finished sale is not where the cart was');

  // From the last item, an exact cash sale is Checkout, Exact and Complete Order: the cash is remembered.
  await click('.product-card');
  await look('the next sale, with the receipt still to print');
  await click('#cart-section .btn-main', PAYMENT);
  expect(await isPressed('#pay-method-cash'), 'the payment window forgot that cash was used last');
  await click('.quick-cash-btn');
  await click('#complete-order-btn', '#sale-done-panel');

  await run(emptyTheShop);
  for (const screen of ['register', 'tables', 'kitchen', 'dashboard', 'inventory', 'history']) {
    await open(screen);
    expect(await textOf('main [data-empty-state] p'), `${screen} says nothing while it is empty`);
    await look(`${screen}, still empty`);
  }
  await click('main [data-empty-state] button');
  expect(
    await isShown('#nav-btn-register[aria-current=page]'),
    'an empty log does not lead to the register',
  );

  await click('#sidebar-user-card button:last-child');
  await look('the lock screen');

  window.destroy();
  return { views, problems };
}

async function main() {
  const server = await createServer({
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
    logLevel: 'error',
    // Its own cache, found out in full before the first page: a library that turns up later reloads the page.
    cacheDir: join(profile, 'vite'),
    optimizeDeps: { entries: ['index.html', 'src/**/*.tsx'] },
  });
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;

  // Two at a time: more would slow each other down until screens are measured half drawn.
  const results = [];
  for (let i = 0; i < LOOKS.length; i += 2) {
    const pair = LOOKS.slice(i, i + 2);
    results.push(...(await Promise.all(pair.map((look) => inspect(url, ...look)))));
  }
  await server.close();

  const views = results.reduce((total, result) => total + result.views, 0);
  const problems = results.flatMap((result) => result.problems);
  if (problems.length > 0) {
    console.error(problems.slice(0, 60).join('\n'));
    console.error(`\n${problems.length} problem(s) on ${views} views.`);
    return 1;
  }
  console.log(`Every button, word and colour is within the rules on ${views} views.`);
  return 0;
}

app
  .whenReady()
  .then(main)
  .catch((error) => {
    console.error(error);
    return 1;
  })
  .then((code) => {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    app.exit(code);
  });
