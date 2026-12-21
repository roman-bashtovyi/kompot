// Data access for one space. Every statement this class builds is limited to
// its space (`space_id = ?`), so a route can't forget the scope: routes only
// supply the column list or the SET clause, never the WHERE.

export const COLLECTIONS = ['tasks', 'wishes', 'ideas', 'shopping'] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** Soft-deleted rows stay this long, so "Undo" and restore work. */
const TRASH_KEEP_MS = 30 * 24 * 3600 * 1000;

/** Column names come from our own code, never from requests; this guards against typos. */
const COLUMN = /^[a-z_]+$/;

export class SpaceStore {
  constructor(
    private readonly db: D1Database,
    readonly spaceId: number,
  ) {}

  /** Everything not in the trash, newest first. */
  async list<T>(table: Collection): Promise<T[]> {
    const { results } = await this.db
      .prepare(`SELECT * FROM ${table} WHERE space_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`)
      .bind(this.spaceId)
      .all<T>();
    return results;
  }

  /** Rows with these ids that are still open (not done, not deleted). */
  async openByIds<T>(table: Collection, ids: number[]): Promise<T[]> {
    if (!ids.length) return [];
    const { results } = await this.db
      .prepare(
        `SELECT * FROM ${table} WHERE space_id = ? AND id IN (${ids.map(() => '?').join(',')})
         AND deleted_at IS NULL AND done_at IS NULL ORDER BY created_at`,
      )
      .bind(this.spaceId, ...ids)
      .all<T>();
    return results;
  }

  insert<T>(table: Collection, values: Record<string, unknown>): Promise<T> {
    return this.insertMany<T>(table, [values]).then((rows) => rows[0]!);
  }

  /** Inserts rows in one transaction and returns them as stored. */
  async insertMany<T>(table: Collection, rows: Record<string, unknown>[]): Promise<T[]> {
    if (!rows.length) return [];
    const statements = rows.map((values) => {
      const columns = ['space_id', ...Object.keys(values)];
      if (!columns.every((c) => COLUMN.test(c))) throw new Error(`Bad column in ${columns.join(',')}`);
      return this.db
        .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) RETURNING *`)
        .bind(this.spaceId, ...Object.values(values));
    });
    const results = await this.db.batch<T>(statements);
    return results.flatMap((r) => r.results);
  }

  /**
   * Updates one row that is not in the trash. `set` is a SET clause with `?`
   * placeholders for `params`, e.g. `title = ?, notes = ?`.
   */
  update<T>(table: Collection, id: number, set: string, ...params: unknown[]): Promise<T | null> {
    return this.db
      .prepare(`UPDATE ${table} SET ${set} WHERE id = ? AND space_id = ? AND deleted_at IS NULL RETURNING *`)
      .bind(...params, id, this.spaceId)
      .first<T>();
  }

  /** Updates every row of the space that is not in the trash and matches `where`. Returns how many changed. */
  async updateWhere(table: Collection, set: string, setParams: unknown[], where: string, whereParams: unknown[] = []): Promise<number> {
    const { meta } = await this.db
      .prepare(`UPDATE ${table} SET ${set} WHERE space_id = ? AND deleted_at IS NULL AND (${where})`)
      .bind(...setParams, this.spaceId, ...whereParams)
      .run();
    return meta.changes;
  }

  /** Moves a row to the trash, and empties trash older than 30 days. */
  async softDelete(table: Collection, id: number): Promise<void> {
    const now = Date.now();
    await this.db.batch([
      this.db.prepare(`UPDATE ${table} SET deleted_at = ? WHERE id = ? AND space_id = ?`).bind(now, id, this.spaceId),
      this.db.prepare(`DELETE FROM ${table} WHERE space_id = ? AND deleted_at < ?`).bind(this.spaceId, now - TRASH_KEEP_MS),
    ]);
  }

  restore<T>(table: Collection, id: number): Promise<T | null> {
    return this.db
      .prepare(`UPDATE ${table} SET deleted_at = NULL WHERE id = ? AND space_id = ? RETURNING *`)
      .bind(id, this.spaceId)
      .first<T>();
  }

  // ---- Pictures -------------------------------------------------------------

  /** Which of these picture keys belong to this space. */
  async ownFileKeys(keys: string[]): Promise<Set<string>> {
    if (!keys.length) return new Set();
    const { results } = await this.db
      .prepare(`SELECT key FROM files WHERE space_id = ? AND key IN (${keys.map(() => '?').join(',')})`)
      .bind(this.spaceId, ...keys)
      .all<{ key: string }>();
    return new Set(results.map((r) => r.key));
  }

  /** Stores a picture and returns its key. */
  async insertFile(bytes: ArrayBuffer, mime: string, by: number): Promise<string> {
    const key = crypto.randomUUID();
    await this.db
      .prepare('INSERT INTO files (key, space_id, mime, data, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(key, this.spaceId, mime, bytes, by, Date.now())
      .run();
    return key;
  }
}
