\set ON_ERROR_STOP on
-- Verify effective permissions with the actual service identity, even in a
-- READ WRITE transaction. Roll back; no fixture or financial changes persist.
BEGIN READ WRITE;
SELECT format('SET LOCAL ROLE %I',current_database()||'_api') \gexec
SELECT current_user AS backend_role;
SELECT * FROM kopra.v_backend_security ORDER BY check_name;
DO $$ BEGIN
 IF (SELECT count(*) FROM kopra.v_backend_security)<>11
 OR EXISTS(SELECT 1 FROM kopra.v_backend_security WHERE passed IS DISTINCT FROM true) THEN
   RAISE EXCEPTION 'Hak akses backend KOPRA tidak sesuai';
 END IF;
 IF coalesce((SELECT array_agg(version ORDER BY version) FROM kopra.migrations),ARRAY[]::integer[]) NOT IN (ARRAY[1,2,3,4,5],ARRAY[1,2,3,4,5,6]) THEN
   RAISE EXCEPTION 'Migrasi tidak sesuai';
 END IF;
 IF (SELECT count(*) FROM kopra.v_reconciliation)<>9
 OR EXISTS(SELECT 1 FROM kopra.v_reconciliation WHERE difference IS DISTINCT FROM 0) THEN
   RAISE EXCEPTION 'Rekonsiliasi tidak sesuai';
 END IF;
 BEGIN
   PERFORM password_hash FROM kopra.users;
   RAISE EXCEPTION 'FAIL: akses password_hash diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   UPDATE kopra.cash_accounts SET balance=balance WHERE false;
   RAISE EXCEPTION 'FAIL: UPDATE finansial diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   DELETE FROM kopra.purchases WHERE false;
   RAISE EXCEPTION 'FAIL: DELETE transaksi diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM kopra.set_price(0,'A',12000);
   RAISE EXCEPTION 'FAIL: fungsi transaksi diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM phone,bank_account FROM kopra.partners;
   RAISE EXCEPTION 'FAIL: akses langsung data mitra diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: 11 hak akses, 5 percobaan akses terlarang, 9 rekonsiliasi';
END $$;
ROLLBACK;
