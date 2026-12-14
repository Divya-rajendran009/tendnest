import type { Queryable } from "../../db/pool.ts";
import { publish } from "../../realtime/events.ts";

export type NotificationView = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

type NotificationRow = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  read_at: Date | null;
  created_at: Date;
};

const COLUMNS = "id::text AS id, user_id, type, title, body, data, read_at, created_at";

export function toNotificationView(row: NotificationRow): NotificationView {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data,
    readAt: row.read_at ? row.read_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

/**
 * Stores a notification for each user and queues a realtime event for it.
 * Call with the transaction client so both happen only if the change commits.
 */
export async function notifyUsers(
  db: Queryable,
  userIds: string[],
  notification: { type: string; title: string; body: string; data?: Record<string, unknown> },
): Promise<NotificationView[]> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return [];
  const { rows } = await db.query<NotificationRow>(
    `INSERT INTO notifications (user_id, type, title, body, data)
     SELECT u, $2, $3, $4, $5::jsonb FROM unnest($1::uuid[]) AS u
     RETURNING ${COLUMNS}`,
    [unique, notification.type, notification.title, notification.body, JSON.stringify(notification.data ?? {})],
  );
  const views: NotificationView[] = [];
  for (const row of rows) {
    const view = toNotificationView(row);
    views.push(view);
    await publish(db, { userId: row.user_id, event: view.type, id: view.id, data: view });
  }
  return views;
}

// Order by notifications.id, not id: the bare name would mean the text column in COLUMNS and sort "13" before "8".
export async function listNotifications(db: Queryable, userId: string, options: { after?: string; limit: number }) {
  const { rows } = options.after
    ? await db.query<NotificationRow>(
        `SELECT ${COLUMNS} FROM notifications WHERE user_id = $1 AND notifications.id > $2::bigint ORDER BY notifications.id ASC LIMIT $3`,
        [userId, options.after, options.limit],
      )
    : await db.query<NotificationRow>(
        `SELECT ${COLUMNS} FROM notifications WHERE user_id = $1 ORDER BY notifications.id DESC LIMIT $2`,
        [userId, options.limit],
      );
  const unread = await db.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL",
    [userId],
  );
  return { items: rows.map(toNotificationView), unreadCount: unread.rows[0]?.count ?? 0 };
}

export async function markNotificationsRead(db: Queryable, userId: string, upToId: string): Promise<number> {
  const result = await db.query(
    "UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id <= $2::bigint AND read_at IS NULL",
    [userId, upToId],
  );
  return result.rowCount ?? 0;
}
