-- Personal settings, per person (a person is in one space, so members is the place).
-- remind_at: the morning reminder, minutes after local midnight; NULL turns it off.
-- reminded_on: local date it last went out, so a missed cron run is caught up once.
-- notify_*: messages about what the partner adds (1 = on).
ALTER TABLE members ADD COLUMN remind_at INTEGER DEFAULT 480;
ALTER TABLE members ADD COLUMN reminded_on TEXT;
ALTER TABLE members ADD COLUMN notify_tasks INTEGER NOT NULL DEFAULT 1;
ALTER TABLE members ADD COLUMN notify_wishes INTEGER NOT NULL DEFAULT 1;
ALTER TABLE members ADD COLUMN notify_ideas INTEGER NOT NULL DEFAULT 1;
ALTER TABLE members ADD COLUMN notify_shopping INTEGER NOT NULL DEFAULT 1;

-- A reminder at an exact time on the task's due date ("нагадай о 18:00").
-- reminded_at marks it sent, so it goes out once.
ALTER TABLE tasks ADD COLUMN remind_time TEXT;
ALTER TABLE tasks ADD COLUMN reminded_at INTEGER;
CREATE INDEX tasks_pending_reminders ON tasks (due_date) WHERE remind_time IS NOT NULL AND reminded_at IS NULL;
