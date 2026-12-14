-- Account deletion.
-- A deleted account keeps its id, so past jobs, payments and ratings stay consistent
-- for accounting and tax, but its phone number, name and personal details are erased.
-- The phone number becomes free again: logging in with it later creates a new account.

ALTER TABLE users ADD COLUMN deleted_at timestamptz;
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_phone_unless_deleted_ck CHECK ((phone IS NULL) = (deleted_at IS NOT NULL));
