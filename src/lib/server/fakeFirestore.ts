import type { Firestore } from "@google-cloud/firestore";

type DocData = Record<string, unknown>;

interface PendingWrite {
  ref: FakeDocumentRef;
  /** null deletes the document. */
  data: DocData | null;
}

interface QuerySpec {
  filters: Array<{ field: string; op: "==" | "<="; value: unknown }>;
  order: { field: string; direction: "asc" | "desc" } | null;
  limit: number;
  /** The last document of the previous page. */
  after?: [string, DocData];
}

const MAX_TRANSACTION_ATTEMPTS = 5;

const networkDelay = () => new Promise<void>((resolve) => setImmediate(resolve));

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "string" && typeof b === "string") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "number" && typeof b === "number") return a - b;
  throw new Error(`FakeFirestore cannot order ${typeof a} against ${typeof b}`);
}

/**
 * In-memory stand-in for the parts of Firestore that GcpFirestoreStore uses, for tests.
 * Anything it does not support throws instead of guessing.
 */
export class FakeFirestore {
  /** Billed document reads so far. */
  documentsRead = 0;
  /** Runs before every document or query read. Throw to make that read fail. */
  beforeRead: () => void = () => {};
  /**
   * Runs before every commit with its number of writes. Throw to make that commit fail, or wait
   * to let another writer get in first.
   */
  beforeCommit: (writeCount: number) => void | Promise<void> = () => {};

  private readonly collections = new Map<string, Map<string, DocData>>();
  private readonly revisions = new Map<string, number>();

  /** The one place the stand-in is passed off as the real client. */
  asClient(): Firestore {
    return this as unknown as Firestore;
  }

  /** Direct access to a collection's documents, for seeding and inspecting. */
  docs(collectionPath: string): Map<string, DocData> {
    let docs = this.collections.get(collectionPath);
    if (!docs) {
      docs = new Map();
      this.collections.set(collectionPath, docs);
    }
    return docs;
  }

  collection(name: string) {
    return new FakeCollection(this, name);
  }

  batch() {
    return new FakeBatch(this);
  }

  /** Like Firestore, runs the function again when something it read has changed before the commit. */
  async runTransaction<T>(run: (tx: FakeTransaction) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      const tx = new FakeTransaction(this);
      const result = await run(tx);
      await networkDelay();
      await this.beforeCommit(tx.writes.length);
      if (tx.readsAreCurrent()) {
        this.apply(tx.writes);
        return result;
      }
    }
    throw new Error("10 ABORTED: Too much contention on these documents.");
  }

  revision(path: string): number {
    return this.revisions.get(path) ?? 0;
  }

  apply(writes: PendingWrite[]) {
    for (const { ref, data } of writes) {
      if (data) this.docs(ref.collectionPath).set(ref.id, data);
      else this.docs(ref.collectionPath).delete(ref.id);
      for (const path of [ref.path, ref.collectionPath]) {
        this.revisions.set(path, this.revision(path) + 1);
      }
    }
  }
}

class FakeDocumentRef {
  readonly path: string;

  constructor(
    private readonly db: FakeFirestore,
    readonly collectionPath: string,
    readonly id: string,
  ) {
    if (!id || id.includes("/")) throw new Error(`Invalid document ID "${id}"`);
    this.path = `${collectionPath}/${id}`;
  }

  collection(name: string) {
    return new FakeCollection(this.db, `${this.path}/${name}`);
  }

  async get() {
    await networkDelay();
    this.db.beforeRead();
    this.db.documentsRead += 1;
    const stored = this.db.docs(this.collectionPath).get(this.id);
    const data = stored && structuredClone(stored);
    return { id: this.id, ref: this, exists: data !== undefined, data: () => data };
  }

  async set(data: DocData, ...options: unknown[]) {
    await new FakeBatch(this.db).set(this, data, ...options).commit();
  }
}

class FakeQuery {
  constructor(
    protected readonly db: FakeFirestore,
    readonly path: string,
    private readonly spec: QuerySpec = { filters: [], order: null, limit: Infinity },
  ) {}

  where(field: string, op: string, value: unknown) {
    if (op !== "==" && op !== "<=") throw new Error(`FakeFirestore does not support "${op}"`);
    return new FakeQuery(this.db, this.path, {
      ...this.spec,
      filters: [...this.spec.filters, { field, op, value }],
    });
  }

  orderBy(field: string, direction: "asc" | "desc" = "asc") {
    if (this.spec.order) throw new Error("FakeFirestore supports one orderBy");
    return new FakeQuery(this.db, this.path, { ...this.spec, order: { field, direction } });
  }

  startAfter(last: { id: string; data: () => DocData }) {
    if (!this.spec.order) throw new Error("FakeFirestore needs an orderBy before startAfter");
    return new FakeQuery(this.db, this.path, { ...this.spec, after: [last.id, last.data()] });
  }

  limit(limit: number) {
    if (!Number.isInteger(limit) || limit < 0) throw new Error(`Invalid query limit ${limit}`);
    return new FakeQuery(this.db, this.path, { ...this.spec, limit });
  }

  count() {
    return {
      get: async () => {
        await networkDelay();
        this.db.beforeRead();
        const count = this.matches().length;
        // Aggregations bill one read per 1,000 index entries.
        this.db.documentsRead += Math.max(1, Math.ceil(count / 1000));
        return { data: () => ({ count }) };
      },
    };
  }

  async get() {
    await networkDelay();
    this.db.beforeRead();
    const docs = this.matches().map(([id, stored]) => {
      const data = structuredClone(stored);
      return {
        id,
        ref: new FakeDocumentRef(this.db, this.path, id),
        exists: true,
        data: () => data,
      };
    });
    this.db.documentsRead += Math.max(1, docs.length);
    return { empty: docs.length === 0, size: docs.length, docs };
  }

  private matches(): Array<[string, DocData]> {
    const { filters, limit, after } = this.spec;
    const inequality = filters.find((f) => f.op !== "==");
    const order =
      this.spec.order ??
      (inequality ? { field: inequality.field, direction: "asc" as const } : null);
    if (order && filters.some((f) => f.field !== order.field)) {
      throw new Error("9 FAILED_PRECONDITION: The query requires an index.");
    }

    // Filtering or ordering by a field leaves out documents that lack it.
    const rows = [...this.db.docs(this.path)].filter(
      ([, data]) =>
        (!order || data[order.field] !== undefined) &&
        filters.every(({ field, op, value }) =>
          op === "=="
            ? data[field] === value
            : typeof data[field] === typeof value && compareValues(data[field], value) <= 0,
        ),
    );
    // Ties, and queries with no order, go by document ID.
    const sign = order?.direction === "desc" ? -1 : 1;
    const compare = ([idA, a]: [string, DocData], [idB, b]: [string, DocData]) =>
      sign * ((order ? compareValues(a[order.field], b[order.field]) : 0) || compareValues(idA, idB));
    rows.sort(compare);
    return rows.filter((row) => !after || compare(row, after) > 0).slice(0, limit);
  }
}

class FakeCollection extends FakeQuery {
  doc(id: string) {
    return new FakeDocumentRef(this.db, this.path, id);
  }
}

class WriteList {
  readonly writes: PendingWrite[] = [];

  set(ref: FakeDocumentRef, data: DocData, ...options: unknown[]) {
    if (options.length > 0) throw new Error("FakeFirestore does not support SetOptions");
    // The JSON round trip drops undefined fields, as ignoreUndefinedProperties does.
    this.writes.push({ ref, data: JSON.parse(JSON.stringify(data)) as DocData });
    return this;
  }

  delete(ref: FakeDocumentRef) {
    this.writes.push({ ref, data: null });
    return this;
  }
}

class FakeBatch extends WriteList {
  private committed = false;

  constructor(private readonly db: FakeFirestore) {
    super();
  }

  async commit() {
    if (this.committed) throw new Error("Cannot modify a WriteBatch that has been committed.");
    this.committed = true;
    await networkDelay();
    await this.db.beforeCommit(this.writes.length);
    this.db.apply(this.writes);
  }
}

class FakeTransaction extends WriteList {
  private readonly reads = new Map<string, number>();

  constructor(private readonly db: FakeFirestore) {
    super();
  }

  get(target: FakeDocumentRef | FakeQuery) {
    if (this.writes.length > 0) {
      throw new Error(
        "Firestore transactions require all reads to be executed before all writes.",
      );
    }
    if (!this.reads.has(target.path)) {
      this.reads.set(target.path, this.db.revision(target.path));
    }
    return target.get();
  }

  getAll(...refs: FakeDocumentRef[]) {
    return Promise.all(refs.map((ref) => this.get(ref)));
  }

  readsAreCurrent(): boolean {
    return [...this.reads].every(([path, revision]) => this.db.revision(path) === revision);
  }
}
