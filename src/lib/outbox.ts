import { get, set, del } from 'idb-keyval';
import type { Category, Customer, Product, SaleTransaction, UserAccount } from '../types';
import type { SyncTable } from './supabase';
import { shortId } from './utils/ids';

/**
 * The durable queue of cloud writes this terminal still owes the server.
 *
 * A sale is committed locally first and pushed afterwards — that is what makes
 * the register work with the internet down. The push used to be attempted once
 * and, on failure, logged to the console and dropped. A van reversing into the
 * fibre, a Supabase blip, a laptop lid closing mid-request: any of them ended
 * with a sale that the till has, the receipt says happened, the day's revenue
 * counts, and the cloud has never heard of. Nothing in the app knew, so nothing
 * ever retried, and the next Pull From Cloud could overwrite the local copy
 * with a snapshot that never contained it.
 *
 * So every write is written down here, in IndexedDB, before it is attempted,
 * and stays until the server has acknowledged it. Replay is in submission order
 * and stops at the first failure, because these operations are not independent:
 * a refund that reaches the server before the sale it refunds is a transaction
 * the server rejects or, worse, accepts against nothing.
 *
 * Every queued operation is an upsert keyed by primary key or a delete by id,
 * so replaying one twice is the same as replaying it once. That is what makes a
 * crash between "server accepted" and "entry removed" harmless, and why no
 * separate idempotency token is needed.
 */

/** One unit of work owed to the cloud. */
export type OutboxOperation =
  | {
      type: 'push';
      products?: Product[];
      categories?: Category[];
      customers?: Customer[];
      transactions?: SaleTransaction[];
      users?: UserAccount[];
    }
  | { type: 'delete'; table: SyncTable; ids: string[] };

/** A queued operation plus its replay bookkeeping. */
export interface OutboxEntry {
  id: string;
  operation: OutboxOperation;
  /** ISO timestamp of the local commit this entry belongs to. */
  createdAt: string;
  attempts: number;
  /** Epoch ms before which replay should not retry this entry. */
  nextAttemptAt: number;
  lastError?: string;
}

/** What one drain of the queue did. */
export interface FlushSummary {
  sent: number;
  /** Entries still queued afterwards, including ones not yet due. */
  pending: number;
  /** True when the drain stopped early because an operation failed. */
  blocked: boolean;
}

/**
 * Sends one queued entry. Resolves true only when the server has accepted it —
 * anything else (offline, rejected, thrown) leaves the entry queued.
 */
export type OperationSender = (entry: OutboxEntry) => Promise<boolean>;

const OUTBOX_KEY = 'pos-cloud-outbox';

/**
 * Retry ladder, in ms. Short enough that a passing network blip clears on its
 * own within a sale or two; long enough that a store that has been offline all
 * morning is not hammering a dead endpoint every five seconds. The last rung
 * repeats for as long as the outage lasts.
 */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 300_000, 900_000, 1_800_000];

const backoffFor = (attempts: number): number =>
  RETRY_DELAYS_MS[Math.min(Math.max(attempts, 1), RETRY_DELAYS_MS.length) - 1];

type Listener = (pending: number) => void;
const listeners = new Set<Listener>();

/**
 * Serializes every read-modify-write of the queue.
 *
 * Two sales rung up a second apart both read the array, both append their own
 * entry, and the second write lands last — so the first sale's push is gone,
 * which is precisely the failure this file exists to prevent. Chaining the
 * mutations through one promise makes that impossible.
 */
let tail: Promise<unknown> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work, work);
  // Swallow here only to keep the chain alive; the caller still sees the error.
  tail = result.catch(() => undefined);
  return result;
}

async function readEntries(): Promise<OutboxEntry[]> {
  try {
    const stored = await get<OutboxEntry[]>(OUTBOX_KEY);
    return Array.isArray(stored) ? stored : [];
  } catch (err) {
    // A browser with IndexedDB blocked (private mode, a locked profile) must
    // still be able to ring up sales; it simply cannot promise replay.
    console.warn('Cloud outbox unreadable:', err);
    return [];
  }
}

async function writeEntries(entries: OutboxEntry[]): Promise<void> {
  if (entries.length === 0) await del(OUTBOX_KEY);
  else await set(OUTBOX_KEY, entries);
  // Every path that retires an entry — a successful send, dropOutboxEntries,
  // clearOutbox — ends here, so this is the one place the mirrors need to
  // catch up. Not awaited by the caller: a mirror that is briefly too
  // pessimistic keeps a local row a moment longer, which is the safe direction.
  void reconcileFromEntries(entries);
  for (const listener of listeners) listener(entries.length);
}

/** Reconciles both mirrors against the entries just written. */
function reconcileFromEntries(entries: OutboxEntry[]): void {
  const pushKeys = new Set<string>();
  const deleteKeys = new Set<string>();
  for (const entry of entries) {
    if (entry.operation.type === 'push') {
      for (const table of Object.keys(PUSH_FIELD) as SyncTable[]) {
        for (const row of entry.operation[PUSH_FIELD[table]] ?? []) {
          pushKeys.add(pendingKey(table, row.id));
        }
      }
    } else {
      for (const id of entry.operation.ids) {
        deleteKeys.add(pendingKey(entry.operation.table, id));
      }
    }
  }
  retire(pendingAt, pushKeys);
  retire(deletedAt, deleteKeys);
}

/**
 * Drops mirror entries the queue no longer holds, but never one added since
 * this write's entries were assembled — that one's own write has not landed.
 */
function retire(mirror: Map<string, number>, stillQueued: Set<string>): void {
  const startedAt = pendingSeq;
  for (const [key, addedAt] of mirror) {
    if (addedAt <= startedAt && !stillQueued.has(key)) mirror.delete(key);
  }
}

/** True when the operation carries nothing to send. */
export function isEmptyOperation(operation: OutboxOperation): boolean {
  if (operation.type === 'delete') return operation.ids.length === 0;
  return (
    (operation.products?.length ?? 0) === 0 &&
    (operation.categories?.length ?? 0) === 0 &&
    (operation.customers?.length ?? 0) === 0 &&
    (operation.transactions?.length ?? 0) === 0 &&
    (operation.users?.length ?? 0) === 0
  );
}

/** Newer rows over older ones with the same id, in the order they first came. */
function mergeRows<Row extends { id: string }>(older: Row[] = [], newer: Row[] = []): Row[] {
  const rows = new Map(older.map((row) => [row.id, row]));
  for (const row of newer) rows.set(row.id, row);
  return [...rows.values()];
}

type PushOperation = Extract<OutboxOperation, { type: 'push' }>;

const rowCount = (push: PushOperation): number =>
  [push.products, push.categories, push.customers, push.transactions, push.users].reduce(
    (sum, rows) => sum + (rows?.length ?? 0),
    0,
  );

/** How many rows one entry may gather while sync is off, so that sending it stays one ordinary request a table. */
const MAX_GATHERED_ROWS = 200;

/** The entry a drain is sending now. Nothing may join it: it leaves the queue as it was when it was read. */
let sendingId: string | null = null;

/**
 * Records an operation as owed. Returns the queued entry, or null when there
 * was nothing to queue.
 *
 * `gather` lets a push join the one queued just before it. A till whose sync is
 * switched off can trade for weeks, and one entry a sale would be thousands of
 * requests on the day it is switched on again.
 */
export async function enqueueOperation(
  operation: OutboxOperation,
  { gather = false }: { gather?: boolean } = {},
): Promise<OutboxEntry | null> {
  if (isEmptyOperation(operation)) return null;
  // Before the first await, deliberately. commitSale writes the sale to the
  // store synchronously and enqueues its push asynchronously, so marking after
  // an await would leave the sale unprotected for exactly as long as the
  // IndexedDB write takes — and a realtime pull landing in that window drops it.
  markPending(operation);
  markDeleted(operation);
  const entry: OutboxEntry = {
    id: `ob-${shortId()}`,
    operation,
    createdAt: new Date().toISOString(),
    attempts: 0,
    nextAttemptAt: 0,
  };
  return exclusive(async () => {
    const entries = await readEntries();
    const last = entries.at(-1);
    if (
      gather &&
      operation.type === 'push' &&
      last?.operation.type === 'push' &&
      last.id !== sendingId &&
      rowCount(last.operation) + rowCount(operation) <= MAX_GATHERED_ROWS
    ) {
      const older = last.operation;
      const joined: OutboxEntry = {
        ...last,
        operation: {
          type: 'push',
          products: mergeRows(older.products, operation.products),
          categories: mergeRows(older.categories, operation.categories),
          customers: mergeRows(older.customers, operation.customers),
          transactions: mergeRows(older.transactions, operation.transactions),
          users: mergeRows(older.users, operation.users),
        },
      };
      entries[entries.length - 1] = joined;
      await writeEntries(entries);
      return joined;
    }
    entries.push(entry);
    await writeEntries(entries);
    return entry;
  });
}

/**
 * Drains run one at a time, and a drain requested while one is running waits
 * rather than being dropped. Dropping it loses wake-ups that matter: the
 * reconnect drain is exactly the one that would arrive while a doomed attempt
 * from a moment ago is still timing out.
 *
 * This is a separate chain from `exclusive`, deliberately. That one guards the
 * stored array and is held only in short sections; this one serializes whole
 * drains, network calls included.
 */
let drainChain: Promise<unknown> = Promise.resolve();

/**
 * Replays queued operations in submission order until one fails or the queue
 * runs dry. An entry whose backoff has not elapsed blocks the drain rather than
 * being skipped — letting later entries past it would reorder the writes.
 *
 * The queue lock is taken around each read and each write, never across the
 * network call in between. Holding it for the whole drain would be simpler, but
 * it would mean a sale rung up during a slow drain waits on that network before
 * its own push is written down — and "written down before it is attempted" is
 * the entire promise of this file. Taking the lock in short sections instead
 * leaves a window in which a sale can append while a send is in flight, so the
 * result is applied surgically to the queue as it is *then*, rather than by
 * writing back an array read before that append existed.
 */
export function flushOutbox(send: OperationSender, now?: number): Promise<FlushSummary> {
  const run = drainChain.then(
    () => drainOnce(send, now),
    () => drainOnce(send, now),
  );
  // Swallow here only to keep the chain alive; the caller still sees the error.
  drainChain = run.catch(() => undefined);
  return run;
}

async function drainOnce(send: OperationSender, at?: number): Promise<FlushSummary> {
  // Resolved here rather than as a parameter default, so a drain that waited
  // behind another judges backoffs against the clock it actually ran at.
  const now = at ?? Date.now();
  let sent = 0;
  let blocked = false;

  for (;;) {
    const retriesBefore = retryRequests;
    const head = await exclusive(async () => {
      const first = (await readEntries())[0] ?? null;
      if (first && first.nextAttemptAt <= now) sendingId = first.id;
      return first;
    });
    if (!head) break;
    if (head.nextAttemptAt > now) {
      blocked = true;
      break;
    }

    let accepted = false;
    let failure: string | undefined;
    try {
      accepted = await send(head);
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }

    const advanced = await exclusive(async () => {
      sendingId = null;
      const entries = await readEntries();
      // Anything but our own entry at the head means the queue was cleared
      // under us; leave it alone and let the next drain start over.
      if (entries[0]?.id !== head.id) return false;

      if (accepted) entries.shift();
      else
        entries[0] = {
          ...head,
          attempts: head.attempts + 1,
          // Asked to try again while this attempt was under way, which began before the reason to do so.
          nextAttemptAt: retryRequests === retriesBefore ? now + backoffFor(head.attempts + 1) : 0,
          lastError: failure ?? 'rejected by the server',
        };

      await writeEntries(entries);
      return accepted;
    });

    if (!advanced) {
      blocked = true;
      break;
    }
    sent += 1;
  }

  return { sent, pending: await pendingOperationCount(), blocked };
}

/** How often `retryOutboxNow` was called, so that an attempt under way can tell it happened meanwhile. */
let retryRequests = 0;

/**
 * Lets the queue be tried again at once. The backoff is for a server that keeps failing; once the till has a
 * connection or a login again, waiting out the half hour it had reached would only keep sales off the cloud.
 */
export async function retryOutboxNow(): Promise<void> {
  retryRequests += 1;
  return exclusive(async () => {
    const entries = await readEntries();
    if (!entries.some((entry) => entry.nextAttemptAt > 0)) return;
    await writeEntries(entries.map((entry) => ({ ...entry, nextAttemptAt: 0 })));
  });
}

/** How many operations are still owed to the cloud. */
export async function pendingOperationCount(): Promise<number> {
  return exclusive(async () => (await readEntries()).length);
}

/** The queued entries, oldest first. Exposed for diagnostics and tests. */
export async function peekOutbox(): Promise<OutboxEntry[]> {
  return exclusive(readEntries);
}

/**
 * Drops queued entries. `kind` narrows it to one operation type — a successful
 * full push makes every queued incremental push redundant (it sent the same
 * rows, in their newest form), while queued deletes still have to run.
 *
 * Prefer `dropOutboxEntries` for that case: by the time a full push finishes,
 * the queue may hold entries that were added while it was uploading, whose rows
 * the snapshot never contained.
 */
export async function clearOutbox(kind?: OutboxOperation['type']): Promise<void> {
  return exclusive(async () => {
    const entries = kind
      ? (await readEntries()).filter((entry) => entry.operation.type !== kind)
      : [];
    await writeEntries(entries);
  });
}

/**
 * Drops exactly these entries by id, leaving everything else queued.
 *
 * This is how work is retired as superseded without a race. A full push takes
 * as long as it takes, and the register keeps trading throughout: clearing
 * every queued push when it finishes would also throw away the sale rung up
 * while it was uploading, whose rows were never in the snapshot it sent.
 * Naming the ids observed before the upload started cannot do that.
 */
export async function dropOutboxEntries(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const dropping = new Set(ids);
  return exclusive(async () => {
    const entries = (await readEntries()).filter((entry) => !dropping.has(entry.id));
    await writeEntries(entries);
  });
}

/**
 * Subscribes to the pending count. Fires on every queue mutation; returns an
 * unsubscribe function.
 */
export function subscribeToOutbox(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The push-operation field each synced table's rows are queued under. */
const PUSH_FIELD = {
  products: 'products',
  categories: 'categories',
  customers: 'customers',
  transactions: 'transactions',
  user_accounts: 'users',
} as const satisfies Record<SyncTable, keyof Extract<OutboxOperation, { type: 'push' }>>;

/**
 * An in-memory mirror of which rows the queue still owes, so the answer can be
 * had SYNCHRONOUSLY.
 *
 * Asking the queue on disk is asynchronous, and that is the whole problem. A
 * realtime pull that reads the pending ids, awaits, and only then applies the
 * snapshot has a window in between — and a sale committed in that window is in
 * the store but not yet in the answer, so the merge drops it. The window is not
 * theoretical either: commitSale writes the transaction synchronously and
 * enqueues its push asynchronously, so every sale spends a few milliseconds
 * existing locally with nothing on disk to say so.
 *
 * Keeping the mirror in memory closes it: `markPending` runs synchronously
 * inside `enqueueOperation` before its first await, and the merge reads the
 * mirror at the instant it applies.
 *
 * Errs toward saying "pending". A false positive means the local copy wins over
 * the server's for a moment longer than needed; a false negative means a sale
 * disappears. Those are not comparable, so `prune` only ever drops an id it has
 * confirmed absent from disk, and never one added since it started reading.
 */
const pendingKey = (table: SyncTable, id: string) => `${table}\u0000${id}`;

/** Insertion order, so a prune cannot retire an id added while it was reading. */
let pendingSeq = 0;
const pendingAt = new Map<string, number>();

function markPending(operation: OutboxOperation): void {
  if (operation.type !== 'push') return;
  for (const table of Object.keys(PUSH_FIELD) as SyncTable[]) {
    for (const row of operation[PUSH_FIELD[table]] ?? []) {
      pendingSeq += 1;
      pendingAt.set(pendingKey(table, row.id), pendingSeq);
    }
  }
}

/** Ids the queue on disk still carries, as pending keys. */
async function pendingKeysOnDisk(): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const entry of await readEntries()) {
    if (entry.operation.type !== 'push') continue;
    for (const table of Object.keys(PUSH_FIELD) as SyncTable[]) {
      for (const row of entry.operation[PUSH_FIELD[table]] ?? []) {
        keys.add(pendingKey(table, row.id));
      }
    }
  }
  return keys;
}

/**
 * Reconciles the mirror with the queue on disk. Called after every mutation,
 * and once at startup so a terminal that restarts holding a backlog knows about
 * it before the first pull.
 */
async function prunePending(): Promise<void> {
  const startedAt = pendingSeq;
  const onDisk = await pendingKeysOnDisk();
  for (const [key, addedAt] of pendingAt) {
    // Only retire what was already there when the read began. Anything added
    // since is in flight and its own write has not landed yet.
    if (addedAt <= startedAt && !onDisk.has(key)) pendingAt.delete(key);
  }
  for (const key of onDisk) {
    if (!pendingAt.has(key)) {
      pendingSeq += 1;
      pendingAt.set(key, pendingSeq);
    }
  }
}

// Seeded once at import: a terminal restarted mid-outage starts with a backlog
// and no enqueue to announce it.
void prunePending();

/**
 * Row ids this terminal has written locally and the server has not accepted yet.
 *
 * Synchronous on purpose — see the mirror above. A realtime pull reads this at
 * the moment it applies the snapshot, so there is no gap for a sale to fall
 * into.
 *
 * Only pushes count. A queued DELETE means the row is already gone locally, and
 * the pulled snapshot may legitimately still contain it — reinstating it here
 * would undo the delete the operator just made. See `queuedDeleteIds`.
 */
export function pendingPushIds(table: SyncTable): Set<string> {
  const prefix = `${table}\u0000`;
  const ids = new Set<string>();
  for (const key of pendingAt.keys()) {
    if (key.startsWith(prefix)) ids.add(key.slice(prefix.length));
  }
  // A row with a queued delete is on its way OUT. Leaving it here would have
  // the merge treat it as local-wins and keep resurrecting it from the pulled
  // snapshot until the delete lands.
  for (const id of queuedDeleteIds(table)) ids.delete(id);
  return ids;
}

/**
 * Rows this terminal has deleted locally and the server has not accepted the
 * deletion of yet.
 *
 * The pulled snapshot still contains them — the server has not been told — so a
 * merge that simply applied it would put a row the operator just deleted back
 * on the screen, and keep doing so on every pull until the delete drained. The
 * local absence is the newer fact, so these are dropped from the snapshot.
 */
export function queuedDeleteIds(table: SyncTable): Set<string> {
  const ids = new Set<string>();
  for (const key of deletedAt.keys()) {
    const prefix = `${table}\u0000`;
    if (key.startsWith(prefix)) ids.add(key.slice(prefix.length));
  }
  return ids;
}

/** Same mirror, for queued deletes. */
const deletedAt = new Map<string, number>();

function markDeleted(operation: OutboxOperation): void {
  if (operation.type !== 'delete') return;
  for (const id of operation.ids) {
    pendingSeq += 1;
    deletedAt.set(pendingKey(operation.table, id), pendingSeq);
  }
}

/** Reconciles the delete mirror, on the same rules as prunePending. */
async function pruneDeleted(): Promise<void> {
  const startedAt = pendingSeq;
  const onDisk = new Set<string>();
  for (const entry of await readEntries()) {
    if (entry.operation.type !== 'delete') continue;
    for (const id of entry.operation.ids) onDisk.add(pendingKey(entry.operation.table, id));
  }
  for (const [key, addedAt] of deletedAt) {
    if (addedAt <= startedAt && !onDisk.has(key)) deletedAt.delete(key);
  }
  for (const key of onDisk) {
    if (!deletedAt.has(key)) {
      pendingSeq += 1;
      deletedAt.set(key, pendingSeq);
    }
  }
}

void pruneDeleted();

/** Both mirrors, after a queue mutation. Exported for tests. */
export async function reconcileOutboxMirrors(): Promise<void> {
  await prunePending();
  await pruneDeleted();
}
