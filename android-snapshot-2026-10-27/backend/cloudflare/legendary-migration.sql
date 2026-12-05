-- Apply exactly once to the PETALI D1 wallet database, before deploying the matching worker.
-- Existing credit balances, 10-day reward streaks and unlocks remain unchanged.
ALTER TABLE wallets ADD COLUMN legendary_streak INTEGER NOT NULL DEFAULT 0 CHECK(legendary_streak BETWEEN 0 AND 100);
ALTER TABLE wallets ADD COLUMN legendary_unlocked INTEGER NOT NULL DEFAULT 0 CHECK(legendary_unlocked IN (0,1));
ALTER TABLE wallets ADD COLUMN legendary_last_day TEXT;
