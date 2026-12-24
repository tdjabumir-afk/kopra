\set ON_ERROR_STOP on
SELECT current_database() AS database_aktif, version() AS versi_postgresql;
SELECT * FROM kopra.migrations ORDER BY version;
SELECT table_name FROM information_schema.tables WHERE table_schema='kopra' AND table_type='BASE TABLE' ORDER BY table_name;
SELECT table_name FROM information_schema.views WHERE table_schema='kopra' ORDER BY table_name;
SELECT * FROM kopra.v_reconciliation ORDER BY check_name;
DO $$ BEGIN
 IF (SELECT array_agg(version ORDER BY version) FROM kopra.migrations) IS DISTINCT FROM ARRAY[1,2,3,4,5] THEN RAISE EXCEPTION 'Migrasi tidak lengkap'; END IF;
 IF EXISTS(SELECT 1 FROM kopra.v_reconciliation WHERE difference<>0) THEN RAISE EXCEPTION 'Rekonsiliasi tidak nol'; END IF;
 RAISE NOTICE 'PASS: struktur dan rekonsiliasi';
END $$;
