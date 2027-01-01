// Guards the money rules a till cannot get wrong, by running the app's own sale, refund, tab and shift code:
//
//   * a sale's lines, discount, tax, payments and change always agree with its total;
//   * returning a sale piece by piece pays back exactly what was paid, points included;
//   * a returned unit pays back its own line, also when the sale holds the product with and without an add-on;
//   * a table's bill is recorded at the amount the operator was shown;
//   * the same loyalty points cannot be spent twice;
//   * a refund comes out of the shift that paid it, and a closed shift never changes;
//   * a sale that is brought back is the same sale, at today's prices and stock;
//   * Undo puts back exactly what was taken off, and never more than there is;
//   * cash is read the way it was keyed in, and Exact always pays the bill without change;
//   * a sale's number is its own for good;
//   * what a table orders is on its bill once, and in the kitchen once, also when the stations come later;
//   * a drawer counted by note and coin comes to what is in it.
//
// Run from the project root:   node scripts/check_money.mjs
//
// Vite loads the modules, so they resolve exactly as they do in the app and nothing extra is installed.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

// The stores persist to IndexedDB, which Node does not have. Reads find nothing and writes go nowhere.
const request = () => {
  const req = { result: undefined };
  queueMicrotask(() => {
    req.onsuccess?.();
    req.oncomplete?.();
  });
  return req;
};
const objectStore = {
  get: request,
  put: request,
  delete: request,
  get transaction() {
    return request();
  },
};
globalThis.indexedDB = {
  open: () => {
    const req = request();
    req.result = { transaction: () => ({ objectStore: () => objectStore }) };
    return req;
  },
};

let server;
const app = {};

before(async () => {
  server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
  });
  for (const file of [
    'components/register/openSale',
    'components/register/restoreSale',
    'components/register/useRegisterCart',
    'lib/cashPad',
    'lib/businessProfile',
    'lib/checkout',
    'lib/customerStats',
    'lib/dashboardMetrics',
    'lib/denominations',
    'lib/money',
    'lib/payments',
    'lib/pricing',
    'lib/refunds',
    'lib/regions',
    'lib/saleLabel',
    'lib/shiftReport',
    'lib/tabs',
    'services/refundService',
    'services/saleService',
    'services/tabService',
    'stores/authStore',
    'stores/customerStore',
    'stores/kdsStore',
    'stores/productStore',
    'stores/saleStore',
    'stores/settingsStore',
    'stores/shiftStore',
    'stores/tabStore',
    'stores/tableStore',
    'stores/transactionStore',
  ]) {
    Object.assign(app, await server.ssrLoadModule(`/src/${file}.ts`));
  }
});

after(() => server.close());

const settingsFor = (currencyCode, extra = {}) => ({
  ...app.useSettingsStore.getState().settings,
  currency: currencyCode,
  currencyCode,
  taxRate: 0,
  loyaltyPointsRate: 0,
  loyaltyPointValue: 0.01,
  ...extra,
});

const coffee = { productId: 'a', productName: 'Coffee', price: 10, cost: 2 };

const checkout = (extra = {}) => ({
  cartItems: [{ ...coffee, quantity: 2 }],
  discountType: 'none',
  discountValue: 0,
  paymentMethod: 'cash',
  splitMode: false,
  splitPayments: [],
  cashPaidText: '20',
  selectedCustomerId: null,
  activeCustomerName: null,
  currentUser: null,
  currentShiftId: app.useShiftStore.getState().currentShiftId,
  settings: settingsFor('JOD'),
  ...extra,
});

const sell = (extra) => {
  const result = app.commitSale(checkout(extra));
  assert.equal(result.success, true, result.error);
  return result.sale.transaction;
};

beforeEach(() => {
  app.useSettingsStore.setState({ settings: settingsFor('JOD') });
  app.useSettingsStore.setState({ businessProfile: app.profileFromTemplate('general-retail') });
  app.useKdsStore.setState({ tickets: [] });
  app.useTableStore.setState({ tables: [] });
  app.useProductStore.setState({
    products: [{ id: 'a', name: 'Coffee', price: 10, cost: 2, stock: 1000, category: 'c' }],
  });
  app.useCustomerStore.setState({ customers: [{ id: 'k', name: 'Sami', points: 100 }] });
  app.useTransactionStore.setState({ transactions: [] });
  app.useTabStore.setState({ tabs: [] });
  app.useSaleStore.setState({ sale: null });
  app.useAuthStore.setState({ currentUser: null });
  app.useShiftStore.setState({ shifts: [], currentShiftId: null, cashMovements: [], refunds: [] });
});

const report = (shiftId) => {
  const { shifts, cashMovements, refunds } = app.useShiftStore.getState();
  const shift = shifts.find((s) => s.id === shiftId);
  const { transactions } = app.useTransactionStore.getState();
  const summary = app.summarizeShift(app.shiftActivity(shiftId, transactions, refunds), 3);
  const { expectedCash, ...figures } = summary;
  const movements = cashMovements.filter((m) => m.shiftId === shiftId);
  return { ...figures, expected: expectedCash(shift.openingFloat, movements) };
};

const openShift = (float) => app.useShiftStore.getState().openShift('Ehab', float).id;

test("a table's bill is recorded at the amount shown", () => {
  const tab = app.useTabStore.getState().openTab({ label: 'Table 5', customerId: null });
  app.useTabStore.getState().addRound(tab.id, [{ ...coffee, quantity: 2 }], null);
  const live = app.useTabStore.getState().tabs.find((t) => t.id === tab.id);
  // The register can have the next order in its cart by now, with a discount of its own.
  const nextOrder = checkout({ discountType: 'percentage', discountValue: 50 });
  const result = app.settleTab({ ...nextOrder, tabId: tab.id });
  assert.equal(result.success, true);
  assert.equal(result.sale.transaction.total, app.tabTotal(live, settingsFor('JOD')));
  assert.equal(result.sale.transaction.cashChange, 0);
});

test('the same points cannot pay for two orders', () => {
  const redeem = { discountType: 'loyalty', discountValue: 100, selectedCustomerId: 'k' };
  assert.equal(sell(redeem).discount, 1);
  const stock = app.useProductStore.getState().products[0].stock;
  const again = app.commitSale(checkout(redeem));
  assert.deepEqual(again, { success: false, error: 'insufficient-points' });
  assert.equal(app.useProductStore.getState().products[0].stock, stock, 'a refusal writes nothing');
  assert.equal(app.useTransactionStore.getState().transactions.length, 1);
  assert.equal(app.useCustomerStore.getState().customers[0].points, 0);
});

test('points need a customer who still exists', () => {
  const orphan = { discountType: 'loyalty', discountValue: 5, selectedCustomerId: 'gone' };
  assert.equal(app.commitSale(checkout(orphan)).error, 'insufficient-points');
});

test('one point worth less than the smallest coin costs one point', () => {
  app.useCustomerStore.setState({ customers: [{ id: 'k', name: 'Sami', points: 1 }] });
  const settings = settingsFor('USD', { loyaltyPointValue: 0.005 });
  const sale = sell({
    discountType: 'loyalty',
    discountValue: 1,
    selectedCustomerId: 'k',
    settings,
  });
  assert.equal(sale.discountValue, 1);
});

test("an older sale's refund comes out of today's drawer", () => {
  const yesterday = openShift(100);
  const sale = sell();
  const card = sell({ paymentMethod: 'card', cashPaidText: '' });
  app.useShiftStore.getState().closeShift(yesterday, 120, '', 'Ehab');
  const closed = report(yesterday);
  assert.equal(closed.expected, 120);

  const today = openShift(50);
  app.commitRefund(sale.id, { 0: 1 }, 'Ehab', 0, 0);
  app.commitRefund(sale.id, { 0: 1 }, 'Ehab', 0, 0);
  app.commitRefund(card.id, { 0: 2 }, 'Ehab', 0, 0);

  assert.deepEqual(report(yesterday), closed, 'a closed shift never changes');
  const now = report(today);
  assert.equal(now.cashRefunds, 20);
  assert.equal(now.expected, 30, 'float less the cash paid back');
  assert.equal(now.cardSales, -20, 'a card refund is not drawer cash');
  assert.equal(now.grossSales, -40);
});

test('a refund in the same shift still nets to zero', () => {
  const shift = openShift(100);
  const sale = sell();
  app.commitRefund(sale.id, { 0: 2 }, 'Ehab', 0, 0);
  const now = report(shift);
  assert.equal(now.grossSales, 0);
  assert.equal(now.cashSales, 20);
  assert.equal(now.cashRefunds, 20);
  assert.equal(now.expected, 100);
});

test('refunds made before they were recorded stay with their sale', () => {
  const shift = openShift(100);
  const sale = sell();
  app.useTransactionStore.setState({
    transactions: [{ ...sale, status: 'refunded', refundedAmount: undefined }],
  });
  assert.equal(report(shift).expected, 100);
  app.useTransactionStore.setState({
    transactions: [{ ...sale, status: 'partial', refundedAmount: 10 }],
  });
  assert.equal(report(shift).expected, 110);
});

const shot = {
  groupId: 'g',
  groupName: 'Extras',
  optionId: 'shot',
  optionName: 'Extra shot',
  priceDelta: 5,
};
const withShot = { ...coffee, price: 15, modifiers: [shot] };

test('one product sold with and without an add-on is returned line by line', () => {
  const shift = openShift(100);
  const stock = () => app.useProductStore.getState().products[0].stock;
  const sale = sell({
    cartItems: [
      { ...coffee, quantity: 2 },
      { ...withShot, quantity: 1 },
    ],
    cashPaidText: '35',
  });
  assert.equal(sale.total, 35);
  assert.deepEqual(app.refundableQuantities(sale), [2, 1]);
  assert.equal(stock(), 997);

  const plain = app.commitRefund(sale.id, { 0: 1 }, 'Ehab', 0, 0);
  assert.equal(plain.computation.refundAmount, 10, 'one plain coffee and nothing else');
  assert.equal(plain.transaction.status, 'partial');
  assert.deepEqual(app.refundableQuantities(plain.transaction), [1, 1]);
  assert.equal(stock(), 998);
  const [best] = app.topProducts([plain.transaction], 5, 3);
  assert.deepEqual([best.quantity, best.revenue], [2, 25], 'the best sellers lose that one only');

  const rest = app.commitRefund(sale.id, { 0: 1, 1: 1 }, 'Ehab', 0, 0);
  assert.equal(rest.computation.refundAmount, 25);
  assert.equal(rest.transaction.status, 'refunded');
  assert.equal(stock(), 1000, 'every unit is back on the shelf');
  assert.equal(report(shift).expected, 100);
});

test('a return recorded by 1.1.0, without its line, is never paid twice', () => {
  const sale = sell({
    cartItems: [
      { ...coffee, quantity: 2 },
      { ...withShot, quantity: 1 },
    ],
    cashPaidText: '35',
  });
  const old = (quantity, refundedAmount, items = sale.items) => ({
    ...sale,
    items,
    status: 'partial',
    refundedItems: [{ productId: 'a', quantity }],
    refundedAmount,
  });
  // It paid one unit of both lines for "one coffee": 10 and 15.
  const left = app.refundableQuantities(old(1, 25));
  assert.deepEqual(left, [1, 0]);
  assert.equal(app.computeRefund(old(1, 25), left, 0, 0, 3).refundAmount, 10);

  // With the add-on first it could pay back more than the sale: two of each for one with the shot and three plain.
  const items = [
    { ...withShot, quantity: 1 },
    { ...coffee, quantity: 3 },
  ];
  const points = { customerId: 'k', pointsEarned: 45 };
  const overpaid = { ...old(2, 50, items), ...points, subtotal: 45, total: 45 };
  const rest = app.computeRefund(overpaid, app.refundableQuantities(overpaid), 1, 0, 3);
  assert.equal(rest.refundAmount, 0);
  assert.equal(rest.refundedAmount, 50, 'what left the drawer stays on record');
  assert.equal(rest.pointsReversal, 0, 'the points went back with that money');
  assert.equal(rest.status, 'refunded');
});

test('random sales, payments and returns always add up', () => {
  // Fixed seed: a failure here is the same failure on every machine.
  let seed = 20261226;
  const random = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  const pick = (values) => values[int(0, values.length - 1)];

  for (let run = 0; run < 40000; run += 1) {
    const settings = settingsFor(pick(['JOD', 'USD', 'JPY']), {
      taxRate: pick([0, 5, 8, 16, 16.5]),
      loyaltyPointsRate: pick([0, 0.5, 1, 10]),
      loyaltyPointValue: pick([0, 0.005, 0.01, 0.05]),
    });
    const digits = app.currencyDigits(settings);
    const unit = 10 ** -digits;
    const same = (a, b, what) =>
      assert.ok(Math.abs(a - b) < unit * 0.4, `${what}: ${a} is not ${b} (run ${run})`);
    const discountType = pick(['none', 'percentage', 'fixed', 'loyalty']);
    const request = checkout({
      // The fourth and fifth lines are the first two products again, with an add-on and at their own price.
      cartItems: Array.from({ length: int(1, 5) }, (_, i) => ({
        productId: `p${i % 3}`,
        productName: `P${i % 3}`,
        modifiers: i < 3 ? undefined : [shot],
        price: int(1, 60 / unit) * unit,
        cost: 0,
        quantity: int(1, 6),
      })),
      discountType,
      discountValue: discountType === 'percentage' ? int(0, 130) : int(0, 5000),
      paymentMethod: 'card',
      selectedCustomerId: discountType === 'loyalty' ? 'k' : pick(['k', null]),
      settings,
    });
    const built = app.buildSaleTransaction(request);
    assert.equal(built.success, true);
    const sale = built.transaction;
    same(sale.subtotal - sale.discount + sale.tax, sale.total, 'total');
    assert.ok(sale.total >= 0 && sale.discount <= sale.subtotal + unit * 0.4, `run ${run}`);

    if (sale.total > 2 * unit) {
      const card = app.roundMoney(sale.total / 3, digits);
      const cash = app.roundMoney(sale.total - card, digits);
      const pay = (amount) =>
        app.buildSaleTransaction({
          ...request,
          splitMode: true,
          splitPayments: [
            { method: 'card', amount: card },
            { method: 'cash', amount: app.roundMoney(amount, digits) },
          ],
        });
      const split = pay(cash + int(0, 5));
      assert.equal(split.success, true, `split payment refused (run ${run})`);
      const taken = Object.values(app.tenderBreakdown(split.transaction, digits));
      same(
        taken.reduce((sum, amount) => sum + amount, 0),
        sale.total,
        'split payment',
      );
      assert.equal(pay(cash - unit).success, false, `short payment accepted (run ${run})`);
    }

    // Give the sale back in random pieces.
    let current = sale;
    let paidBack = 0;
    let points = 0;
    for (;;) {
      const left = Object.entries(app.refundableQuantities(current)).filter(([, q]) => q > 0);
      if (left.length === 0) break;
      const [line, quantity] = pick(left);
      const units = int(1, quantity);
      const refund = app.computeRefund(
        current,
        { [line]: units },
        settings.loyaltyPointsRate,
        settings.loyaltyPointValue,
        digits,
      );
      assert.ok(refund && refund.refundAmount >= 0, `refund (run ${run})`);
      // Each piece is worth its own line's share, give or take the rounding before it and after it.
      const share = (sale.total * sale.items[line].price * units) / sale.subtotal;
      assert.ok(
        Math.abs(refund.refundAmount - share) < unit * 1.1,
        `a return of ${share} paid back ${refund.refundAmount} (run ${run})`,
      );
      paidBack += refund.refundAmount;
      points += refund.pointsReversal;
      current = {
        ...current,
        status: refund.status,
        refundedItems: refund.refundedItems,
        refundedAmount: refund.refundedAmount,
      };
    }
    same(paidBack, sale.total, 'returned in pieces');
    if (sale.customerId) assert.equal(points + built.pointsDelta, 0, `points (run ${run})`);
  }
});

const ehab = { id: 'e', name: 'Ehab' };
const sara = { id: 's', name: 'Sara' };
const openSale = (extra = {}, operator = ehab) =>
  app.useSaleStore.getState().saveSale(
    {
      items: [{ ...coffee, quantity: 2 }],
      customerId: 'k',
      discountType: 'percentage',
      discountInput: '10',
      loyaltyPointsToUse: 0,
      ...extra,
    },
    operator,
  );

test('a sale left open comes back unchanged', () => {
  app.useAuthStore.setState({ currentUser: ehab });
  openSale();
  const { cart, customerId, discountType, discountInput, leftBy, changed } = app.readOpenSale();
  assert.deepEqual(app.snapshotCart(cart), [
    { ...coffee, variantId: undefined, variantName: undefined, modifiers: undefined, quantity: 2 },
  ]);
  assert.deepEqual(
    { customerId, discountType, discountInput, leftBy, changed },
    { customerId: 'k', discountType: 'percentage', discountInput: '10', leftBy: null, changed: [] },
  );
});

test('a sale comes back at the price and stock of now, and says so', () => {
  openSale({
    items: [
      { ...coffee, quantity: 2 },
      { productId: 'b', productName: 'Tea', price: 4, cost: 1, quantity: 5 },
      { productId: 'gone', productName: 'Cake', price: 3, cost: 1, quantity: 1 },
    ],
  });
  app.useProductStore.setState({
    products: [
      { id: 'a', name: 'Coffee', price: 12, cost: 2, stock: 1000, category: 'c' },
      { id: 'b', name: 'Tea', price: 4, cost: 1, stock: 3, category: 'c' },
    ],
  });
  const { cart, changed } = app.readOpenSale();
  assert.deepEqual(
    app.snapshotCart(cart).map(({ productId, price, quantity }) => [productId, price, quantity]),
    [
      ['a', 12, 2],
      ['b', 4, 3],
    ],
  );
  assert.deepEqual(changed.toSorted(), ['Cake', 'Coffee', 'Tea']);
});

test('lines that share stock cannot come back with more than there is', () => {
  const large = {
    groupId: 'g',
    groupName: 'Size',
    optionId: 'l',
    optionName: 'Large',
    priceDelta: 1,
  };
  app.useProductStore.setState({
    products: [{ id: 'a', name: 'Coffee', price: 10, cost: 2, stock: 3, category: 'c' }],
  });
  openSale({
    items: [
      { ...coffee, quantity: 2 },
      { ...coffee, quantity: 2, modifiers: [large] },
    ],
  });
  const { cart, changed } = app.readOpenSale();
  assert.deepEqual(
    cart.map((line) => line.quantity),
    [2, 1],
  );
  assert.deepEqual(changed, ['Coffee']);
});

test('a product split into variants since is not brought back without one', () => {
  openSale();
  const small = { id: 'v1', sku: 'S', stock: 5, options: { Size: 'Small' } };
  app.useProductStore.setState({
    products: [
      {
        id: 'a',
        name: 'Coffee',
        price: 10,
        cost: 2,
        stock: 5,
        category: 'c',
        variantTypes: [{ id: 't', name: 'Size', options: ['Small'] }],
        variants: [small],
      },
    ],
  });
  const { cart, changed } = app.readOpenSale();
  assert.equal(cart.length, 0);
  assert.deepEqual(changed, ['Coffee']);
});

test('Undo puts a line back where it was, and adds to one rung up since', () => {
  const line = (id, quantity, stock = 5) => ({
    product: { id, name: id, price: 10, cost: 2, stock, category: 'c' },
    quantity,
  });
  const lines = (cart) => cart.map((item) => [item.product.id, item.quantity]);
  const [a, b, c] = [line('a', 1), line('b', 2), line('c', 3)];

  assert.deepEqual(lines(app.putBack([a, c], { lines: [b], index: 1 })), [
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
  // The cart has shrunk since: the line goes to the end rather than nowhere.
  assert.deepEqual(lines(app.putBack([], { lines: [c], index: 2 })), [['c', 3]]);
  // Rung up again since, and there are five.
  assert.deepEqual(lines(app.putBack([line('c', 1)], { lines: [c], index: 0 })), [['c', 4]]);
  assert.deepEqual(lines(app.putBack([line('c', 4)], { lines: [c], index: 0 })), [['c', 5]]);
  // The whole sale at once.
  assert.deepEqual(lines(app.putBack([], { lines: [a, b, c], index: 0 })), [
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ]);
});

test('a sale that is brought back spends only the points the customer still has', () => {
  openSale({ discountType: 'loyalty', loyaltyPointsToUse: 80 });
  app.useCustomerStore.setState({ customers: [{ id: 'k', name: 'Sami', points: 30 }] });
  const reduced = app.readOpenSale();
  assert.equal(reduced.loyaltyPointsToUse, 30);
  assert.equal(reduced.pointsReduced, true);

  app.useCustomerStore.setState({ customers: [] });
  const gone = app.readOpenSale();
  assert.equal(gone.discountType, 'none');
  assert.equal(gone.customerId, null);
});

test('a sale stays with whoever started it until someone takes it over', () => {
  openSale();
  // The register saves on every change, whoever is signed in by then.
  openSale({ discountInput: '20' }, sara);
  app.useAuthStore.setState({ currentUser: sara });
  assert.deepEqual(app.readOpenSale().leftBy, ehab);

  app.useSaleStore.getState().claimSale(sara);
  assert.equal(app.readOpenSale().leftBy, null);
});

test("another operator does not inherit an empty cart's customer", () => {
  openSale({ items: [] });
  app.useAuthStore.setState({ currentUser: sara });
  assert.equal(app.readOpenSale().customerId, null);
});

test('an emptied register keeps nothing', () => {
  openSale();
  openSale({ items: [], customerId: null, discountType: 'none', discountInput: '' });
  assert.equal(app.useSaleStore.getState().sale, null);
});

test('the number pad builds the amount that was pressed', () => {
  const { pressPadKey } = app;
  const press = (keys, digits = 3) =>
    keys.reduce((amount, key) => pressPadKey(amount, key, digits), '');
  assert.equal(press(['5', '.', '7', '5', '0']), '5.750');
  assert.equal(
    press(['5', '.', '7', '5', '0', '9']),
    '5.750',
    'a fourth decimal has nowhere to go',
  );
  assert.equal(press(['.', '5']), '0.5');
  assert.equal(press(['0', '0', '5']), '5');
  assert.equal(press(['5', '.', '.', '2']), '5.2');
  assert.equal(press(['1', '2', 'back']), '1');
  assert.equal(press(['back']), '');
  assert.equal(press(['5', '.', '2'], 0), '52', 'a currency without small change has no point');
  assert.equal(press([...'123456789']), '12345678', 'a stray scan cannot become a fortune');
});

test('cash is read from any keyboard', () => {
  const { cleanAmount } = app;
  assert.equal(cleanAmount('٢٥٫٥', 3), '25.5');
  assert.equal(cleanAmount('۲۵', 3), '25');
  assert.equal(cleanAmount('10,5', 3), '10.5');
  assert.equal(cleanAmount('-10', 3), '10');
  assert.equal(cleanAmount('JOD 10.250', 3), '10.250');
  assert.equal(cleanAmount('abc', 3), '');
});

test('the notes offered always cover the bill', () => {
  const { likelyNotes } = app;
  assert.deepEqual(likelyNotes(5.8, 3), [6, 10, 20, 50, 100]);
  assert.deepEqual(likelyNotes(0.75, 3), [1, 5, 10, 20, 50]);
  assert.deepEqual(likelyNotes(20, 3), [50, 100]);
  assert.deepEqual(likelyNotes(15_750, 0), [16_000, 20_000, 50_000, 100_000]);
  assert.deepEqual(likelyNotes(0, 3), []);
  for (let i = 0; i < 2_000; i += 1) {
    const digits = i % 4;
    const total = Number((Math.random() * 10 ** (i % 6)).toFixed(digits));
    const notes = likelyNotes(total, digits);
    assert.ok(notes.length <= 5, `${total}: ${notes}`);
    assert.ok(
      notes.every((note, at) => note > (at === 0 ? total : notes[at - 1])),
      `${total}: ${notes}`,
    );
  }
});

test('Exact pays the bill to the last fil, without change', () => {
  for (let i = 0; i < 500; i += 1) {
    const price = 1 + Math.floor(Math.random() * 30_000);
    const request = checkout({
      cartItems: [{ ...coffee, price: price / 1000, quantity: 1 + (i % 4) }],
      settings: settingsFor('JOD', { taxRate: 16 }),
    });
    const { totalAmount } = app.calculateOrderTotals(
      request.cartItems,
      request.discountType,
      request.discountValue,
      request.settings,
    );
    const cashPaidText = app.formatAmount(totalAmount, app.currencyDigits(request.settings));
    const result = app.buildSaleTransaction({ ...request, cashPaidText });
    assert.ok(result.success, `${cashPaidText}: ${result.error}`);
    assert.equal(result.transaction.cashChange, 0);
    assert.equal(result.transaction.cashPaid, result.transaction.total);
  }
});

test('a sale keeps its number, and no other sale gets it', () => {
  const numbers = () => app.useTransactionStore.getState().transactions.map((t) => t.saleNumber);
  const first = sell().saleNumber;
  assert.ok(first >= app.FIRST_SALE_NUMBER);
  const refused = checkout({ cartItems: [{ ...coffee, quantity: 5_000 }], cashPaidText: '99999' });
  assert.equal(app.commitSale(refused).success, false);
  const second = sell();
  assert.equal(second.saleNumber, first + 1, 'a refused sale uses up no number');

  // A cloud from before sales had numbers sends them back without.
  const store = app.useTransactionStore.getState();
  store.setTransactions(store.transactions.map((sale) => ({ ...sale, saleNumber: undefined })));
  assert.deepEqual(numbers(), [first + 1, first]);

  app.useTransactionStore.setState({ transactions: [] });
  assert.equal(sell().saleNumber, first + 2, 'a number is not given out again after a deletion');

  // Another till, or a backup, may be ahead of this one.
  store.setTransactions([{ ...second, id: 'elsewhere', saleNumber: first + 500 }]);
  assert.equal(sell().saleNumber, first + 501);
});

test('a sale is called by its number, and an old one by its code', () => {
  assert.equal(app.saleLabel({ id: 'TX-ABCDEFGH-1234', saleNumber: 1042 }), '1042');
  assert.equal(app.receiptNumber({ id: 'TX-ABCDEFGH-1234' }), 'TX-ABCDEFGH-1234');
  assert.equal(app.saleLabel({ id: 'TX-ABCDEFGH-1234' }), 'TX-ABCDEFGH');
});

test('what a table orders is on its bill once, and in the kitchen once', () => {
  const stations = app.useSettingsStore.getState().kitchenStations;
  app.useSettingsStore.setState({
    businessProfile: app.legacyProfile(),
    kitchenStations:
      stations.length > 0 ? stations : [{ id: 's', name: 'Kitchen', categoryIds: ['c'] }],
  });
  const table = { id: 't1', name: 'T1', seats: 4, section: 'Main', status: 'available' };
  app.useTableStore.setState({ tables: [table] });
  const by = { addedBy: 'Ehab', customer: null };
  const tableNow = () => app.useTableStore.getState().tables[0];
  const cooked = () =>
    app.useKdsStore
      .getState()
      .tickets.flatMap((ticket) => ticket.items)
      .reduce((sum, item) => sum + item.quantity, 0);

  assert.equal(app.addToTable(table, [], by), null, 'nothing ordered opens no bill');
  const tab = app.addToTable(table, [{ ...coffee, quantity: 2 }], by);
  assert.equal(tableNow().status, 'occupied');
  assert.equal(app.addToTable(table, [{ ...coffee, quantity: 1 }], by).id, tab.id, 'one bill');
  assert.equal(cooked(), 3, 'the kitchen hears of each round when it is ordered');

  const live = app.tabOfTable(app.useTabStore.getState().tabs, table.id);
  const shown = app.tabTotal(live, settingsFor('JOD'));
  assert.equal(shown, 30);
  const paid = app.settleTab({ ...checkout({ cashPaidText: '30' }), tabId: tab.id });
  assert.equal(paid.success, true, paid.error);
  assert.equal(paid.sale.transaction.total, shown);
  assert.deepEqual(paid.sale.kitchenItems, [], 'nothing is left to cook');
  assert.equal(cooked(), 3, 'paying does not cook the order again');
  assert.equal(tableNow().status, 'available');
  assert.equal(app.tabOfTable(app.useTabStore.getState().tabs, table.id), undefined);
  assert.equal(sell().total, 20);
  assert.equal(cooked(), 5, 'an order without a table goes to the kitchen when it is paid');
});

test('an order made before there were kitchen stations is cooked when it is paid', () => {
  const tickets = () => app.useKdsStore.getState().tickets.length;
  const table = { id: 't2', name: 'T2', seats: 2, section: 'Main', status: 'available' };
  app.useTableStore.setState({ tables: [table] });
  const before = tickets();

  app.useSettingsStore.setState({ businessProfile: app.legacyProfile(), kitchenStations: [] });
  const tab = app.addToTable(table, [{ ...coffee, quantity: 1 }], {
    addedBy: 'Ehab',
    customer: null,
  });
  assert.equal(tickets(), before, 'no station, no ticket');

  app.useSettingsStore.setState({
    kitchenStations: [{ id: 's', name: 'Kitchen', categoryIds: ['c'] }],
  });
  const paid = app.settleTab({ ...checkout({ cashPaidText: '10' }), tabId: tab.id });
  assert.equal(paid.success, true, paid.error);
  assert.equal(paid.sale.kitchenItems.length, 1, 'the order was not lost');
  assert.equal(tickets(), before + 1);
});

test('a drawer counted by note and coin comes to what is in it', () => {
  const { countTotal, currencyDigits, denominationsFor, roundMoney } = app;
  const pieces = { 20: 2, 5: 2, 1: 5, 0.25: 3 };
  assert.equal(countTotal({ pieces, other: 0.22 }, 3), 55.97);
  assert.equal(countTotal({ pieces: { 0.1: 3, 0.05: 1 }, other: 0 }, 3), 0.35);
  assert.equal(countTotal({ pieces: {}, other: 0 }, 3), 0);
  assert.equal(denominationsFor({ currency: 'JOD ' }), denominationsFor({ currencyCode: 'jod' }));
  assert.equal(denominationsFor({ currency: '$' }), null, 'a dollar sign may be any dollar');
  for (const code of app.CURRENCY_CODES) {
    const known = denominationsFor({ currencyCode: code });
    if (!known) continue;
    const values = [...known.notes, ...known.coins];
    assert.deepEqual(
      values,
      [...new Set(values)].sort((a, b) => b - a),
      `${code}: largest first, each once`,
    );
    const digits = currencyDigits(code);
    assert.ok(
      values.every((value) => value > 0 && roundMoney(value, digits) === value),
      `${code}: a till can record every one of them`,
    );
  }
});

test('a new till starts with the money of where it stands', () => {
  const { currencyForCountry, suggestCountry } = app;
  assert.equal(currencyForCountry(suggestCountry('Asia/Amman', 'en-US')), 'JOD');
  assert.equal(
    suggestCountry('Asia/Riyadh', 'ar-KW'),
    'KW',
    'Windows gives Kuwait the time of Riyadh',
  );
  assert.equal(suggestCountry('Asia/Riyadh', 'en-US'), 'SA');
  assert.equal(suggestCountry('Etc/UTC', 'ar-JO'), 'JO');
  assert.equal(suggestCountry('Etc/UTC', 'ar'), undefined);
});

test('a customer has spent what they paid less what they got back', () => {
  const day = 86_400_000;
  const now = Date.now();
  const sale = (customerId, total, daysAgo, extra = {}) => ({
    id: `${customerId}${total}`,
    customerId,
    total,
    date: new Date(now - daysAgo * day).toISOString(),
    status: 'completed',
    ...extra,
  });
  const people = ['k', 'm', 'n'].map((id) => ({ id, name: id, points: 0 }));
  const book = app.customerBook(
    people,
    [
      sale('k', 10, 40),
      sale('k', 5.5, 35, { status: 'partial', refundedAmount: 1.5 }),
      sale('m', 9, 2),
      sale('n', 100, 1, { status: 'refunded', refundedAmount: 100 }),
      sale(null, 50, 0),
    ],
    3,
    now,
  );
  assert.equal(book.byId.get('k').totalSpent, 14);
  assert.equal(book.byId.has('n'), false, 'a sale returned in full was no visit');
  assert.deepEqual(
    book.best.map((record) => record.customer.id),
    ['k', 'm'],
  );
  assert.deepEqual(
    book.away.map((record) => record.customer.id),
    ['k'],
  );
  assert.equal(book.recent, 1);
});
