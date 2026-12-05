#!/usr/bin/env python3
"""Check the real SQL statement staged for the Cloudflare worker."""
import pathlib, sqlite3, re, datetime
r=pathlib.Path(__file__).resolve().parents[1]
src=(r/'backend/cloudflare/worker-legendary.mjs').read_text()
m=re.search(r'q\(db,`(UPDATE wallets SET legendary_streak=.*?)`,yesterday,yesterday,today,u,today,invite,u,invite\)',src)
assert m, "Legendary check-in SQL missing"
sql=m.group(1)
db=sqlite3.connect(':memory:')
db.executescript("""
CREATE TABLE wallets(user_id TEXT PRIMARY KEY, personal_code TEXT, balance INTEGER, streak INTEGER, last_day TEXT);
CREATE TABLE referrals(invited TEXT,inviter TEXT);
INSERT INTO wallets VALUES('u','PET-A',450,8,'2026-12-01');
""")
db.executescript((r/'backend/cloudflare/legendary-migration.sql').read_text())
def check(day,invite=None):
    today=day.isoformat()
    yesterday=(day-datetime.timedelta(days=1)).isoformat()
    db.execute(sql,(yesterday,yesterday,today,'u',today,invite,'u',invite))
    return db.execute('SELECT legendary_streak,legendary_unlocked,balance,streak FROM wallets WHERE user_id=?',('u',)).fetchone()
d=datetime.date(2026,12,5)
assert check(d,'wrong')==(0,0,450,8)
assert check(d)==(1,0,450,8)
assert check(d)==(1,0,450,8)
assert check(d+datetime.timedelta(days=1))==(2,0,450,8)
assert check(d+datetime.timedelta(days=3))==(1,0,450,8)
for i in range(4,103):
    result=check(d+datetime.timedelta(days=i))
    assert result==(i-2,int(i==102),450,8),result
assert check(d+datetime.timedelta(days=120))==(100,1,450,8)
assert check(d)==(100,1,450,8)
print('PASS: 100 consecutive UTC days, same-day idempotency, reset, no purchase, permanent unlock, credit isolation')
