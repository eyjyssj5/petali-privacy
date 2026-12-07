-- Apply only to the production D1 database. Test rows do not credit real wallets.
CREATE TABLE IF NOT EXISTS android_credit_purchases (
 token_hash TEXT PRIMARY KEY NOT NULL CHECK(length(token_hash)=64),
 wallet_code TEXT NOT NULL,
 product_id TEXT NOT NULL CHECK(product_id IN ('credits100','credits300','credits1000')),
 credits INTEGER NOT NULL CHECK(credits>0 AND credits<=10000),
 environment TEXT NOT NULL CHECK(environment IN ('Production','Test')),
 verified_at INTEGER NOT NULL DEFAULT (unixepoch()),
 consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS android_credit_purchases_wallet ON android_credit_purchases(wallet_code,environment);
CREATE TRIGGER IF NOT EXISTS android_credit_purchase_apply AFTER INSERT ON android_credit_purchases
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM ios_credit_store_environment WHERE singleton=1 AND environment='Production') THEN RAISE(ABORT,'CREDIT_ENVIRONMENT_MISMATCH') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM wallets WHERE personal_code=NEW.wallet_code) THEN RAISE(ABORT,'WALLET_MISSING') END;
 UPDATE wallets SET balance=balance+NEW.credits WHERE personal_code=NEW.wallet_code AND NEW.environment='Production';
END;
