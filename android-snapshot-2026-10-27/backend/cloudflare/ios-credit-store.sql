-- Additive migration. Existing premium products, wallets and rewards remain unchanged.
CREATE TABLE IF NOT EXISTS ios_credit_purchases (
 environment TEXT NOT NULL CHECK(environment IN ('Production','Sandbox')),
 transaction_id TEXT NOT NULL,
 wallet_code TEXT NOT NULL,
 product_id TEXT NOT NULL,
 credits INTEGER NOT NULL CHECK(credits>0),
 verified_at INTEGER NOT NULL DEFAULT (unixepoch()),
 PRIMARY KEY(environment, transaction_id)
);
CREATE TRIGGER IF NOT EXISTS ios_credit_purchase_apply AFTER INSERT ON ios_credit_purchases
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM wallets WHERE personal_code=NEW.wallet_code) THEN RAISE(ABORT,'WALLET_MISSING') END;
 UPDATE wallets SET balance=balance+NEW.credits WHERE personal_code=NEW.wallet_code;
END;
