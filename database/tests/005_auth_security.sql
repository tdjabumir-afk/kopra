\set ON_ERROR_STOP on
BEGIN READ WRITE;
SELECT format('SET LOCAL ROLE %I',current_database()||'_auth') \gexec
DO $$ BEGIN
 IF (SELECT passed FROM kopra.v_auth_security) IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL auth ACL'; END IF;
 PERFORM id FROM kopra.auth_lookup('__kopra_nonexistent__');
 BEGIN
  PERFORM password_hash FROM kopra.users;
  RAISE EXCEPTION 'FAIL: akses tabel users diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM total FROM kopra.purchases;
  RAISE EXCEPTION 'FAIL: akses pembelian diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE kopra.users SET active=false WHERE false;
  RAISE EXCEPTION 'FAIL: penulisan users diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM kopra.set_price(0,'A',12000);
  RAISE EXCEPTION 'FAIL: fungsi transaksi diizinkan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: role auth read-only, 4 penolakan akses dan gateway login';
END $$;
ROLLBACK;
