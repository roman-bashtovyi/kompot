// Spaces: one private space per couple. This module is the only place that
// knows how people get into a space; everything else just receives a Space.

export interface Space {
  id: number;
  /** One or two Telegram ids, the creator first. */
  members: number[];
}

/** At most this many people share a space. */
export const SPACE_SIZE = 2;

/** The space a person is in, or null. */
export async function spaceOf(db: D1Database, userId: number): Promise<Space | null> {
  const { results } = await db
    .prepare(
      `SELECT other.space_id, other.user_id FROM members me
       JOIN members other ON other.space_id = me.space_id
       WHERE me.user_id = ? ORDER BY other.joined_at, other.user_id`,
    )
    .bind(userId)
    .all<{ space_id: number; user_id: number }>();
  const first = results[0];
  return first ? { id: first.space_id, members: results.map((r) => r.user_id) } : null;
}

/** The other person in the space, if they have joined. */
export function partnerOf(space: Space, me: number): number | null {
  return space.members.find((id) => id !== me) ?? null;
}

/** People from ADMIN_IDS may start a space without a code and hand out codes. */
export function adminIds(env: Env): number[] {
  return String(env.ADMIN_IDS ?? '')
    .split(',')
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
}

/** 18 random characters, safe in a Telegram start parameter ([A-Za-z0-9_-]). */
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Starts a space with `userId` as its first member. The caller has checked
 * that they may (admin, or a code). Returns null if they are already in one.
 */
export async function createSpace(db: D1Database, userId: number): Promise<Space | null> {
  if (await spaceOf(db, userId)) return null;
  const now = Date.now();
  // One transaction: the space and its first member appear together.
  await db.batch([
    db.prepare('INSERT INTO spaces (invite_code, created_by, created_at) VALUES (?, ?, ?)').bind(newCode(), userId, now),
    db.prepare('INSERT INTO members (user_id, space_id, joined_at) VALUES (?, last_insert_rowid(), ?)').bind(userId, now),
  ]);
  return spaceOf(db, userId);
}

export type JoinResult = { ok: true; space: Space } | { ok: false; reason: 'already_in_space' | 'invalid' };

/** Joins the space whose invite code this is, while it still has room. */
export async function joinSpace(db: D1Database, userId: number, inviteCode: string): Promise<JoinResult> {
  if (await spaceOf(db, userId)) return { ok: false, reason: 'already_in_space' };
  const [insert] = await db.batch([
    // Conditional insert: does nothing for a wrong code or a full space.
    db
      .prepare(
        `INSERT INTO members (user_id, space_id, joined_at)
         SELECT ?1, s.id, ?2 FROM spaces s
         WHERE s.invite_code = ?3 AND (SELECT COUNT(*) FROM members m WHERE m.space_id = s.id) < ?4
         ON CONFLICT (user_id) DO NOTHING`,
      )
      .bind(userId, Date.now(), inviteCode, SPACE_SIZE),
    // A full space no longer needs its link.
    db
      .prepare(
        `UPDATE spaces SET invite_code = NULL
         WHERE invite_code = ?1 AND (SELECT COUNT(*) FROM members m WHERE m.space_id = spaces.id) >= ?2`,
      )
      .bind(inviteCode, SPACE_SIZE),
  ]);
  const space = insert!.meta.changes ? await spaceOf(db, userId) : null;
  return space ? { ok: true, space } : { ok: false, reason: 'invalid' };
}

/** The invite code while the space still waits for the second person. */
export async function inviteCodeOf(db: D1Database, space: Space): Promise<string | null> {
  if (space.members.length >= SPACE_SIZE) return null;
  const row = await db.prepare('SELECT invite_code FROM spaces WHERE id = ?').bind(space.id).first<{ invite_code: string | null }>();
  return row?.invite_code ?? null;
}

/** A one-time code that lets someone start a space. */
export async function issueSpaceCode(db: D1Database, adminId: number): Promise<string> {
  const code = newCode();
  await db.prepare('INSERT INTO space_codes (code, created_by, created_at) VALUES (?, ?, ?)').bind(code, adminId, Date.now()).run();
  return code;
}

export type RedeemResult = { ok: true; space: Space } | { ok: false; reason: 'already_in_space' | 'invalid' };

/** Uses a one-time code to start a space. */
export async function redeemSpaceCode(db: D1Database, userId: number, code: string): Promise<RedeemResult> {
  if (await spaceOf(db, userId)) return { ok: false, reason: 'already_in_space' };
  const claimed = await db
    .prepare('UPDATE space_codes SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL RETURNING code')
    .bind(userId, Date.now(), code)
    .first();
  if (!claimed) return { ok: false, reason: 'invalid' };
  const space = await createSpace(db, userId);
  return space ? { ok: true, space } : { ok: false, reason: 'already_in_space' };
}

export type LeaveResult = { left: false } | { left: true; spaceDeleted: boolean; partner: number | null };

/**
 * Takes a person out of their space. The last one out deletes the space and
 * everything in it; otherwise the space gets a fresh invite link.
 */
export async function leaveSpace(db: D1Database, userId: number): Promise<LeaveResult> {
  const space = await spaceOf(db, userId);
  if (!space) return { left: false };
  const partner = partnerOf(space, userId);
  if (partner === null) {
    // Members, tasks, wishes, ideas, shopping and pictures go with it (ON DELETE CASCADE).
    await db.prepare('DELETE FROM spaces WHERE id = ?').bind(space.id).run();
    return { left: true, spaceDeleted: true, partner: null };
  }
  await db.batch([
    db.prepare('DELETE FROM members WHERE user_id = ?').bind(userId),
    db.prepare('UPDATE spaces SET invite_code = ? WHERE id = ?').bind(newCode(), space.id),
  ]);
  return { left: true, spaceDeleted: false, partner };
}
