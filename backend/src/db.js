import pg from 'pg';
const {Pool} = pg;

export function createPool(config) {
  const pool = new Pool({
    ...config.db,
    max: 4,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 4000,
    statement_timeout: 5000,
    query_timeout: 6000,
    application_name: 'kopra_backend_2b2',
    options: '-c default_transaction_read_only=on',
  });
  pool.on('error', error => console.error('Pool KOPRA:', error.code || 'DB_POOL_ERROR'));
  return pool;
}

// All 2B.2 database operations are explicitly read-only.
// A later authorized stage will introduce a separate write transaction helper.
export async function readTransaction(pool, callback) {
  const client = await pool.connect();
  let begun = false;
  let discard = false;
  try {
    await client.query('BEGIN READ ONLY');
    begun = true;
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    if (begun) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
    } else discard = true;
    throw error;
  } finally {
    client.release(discard);
  }
}

const coded = (message,code) => Object.assign(new Error(message),{code});
export async function checkDatabase(pool,config) {
  return readTransaction(pool, async client => {
    const {rows:[identity]} = await client.query(
      "SELECT current_database() AS database, current_setting('server_version_num')::int AS version_num, current_setting('server_version') AS version, inet_server_port() AS port, current_setting('transaction_read_only') AS read_only, current_user AS db_role, session_user AS session_role"
    );
    if (identity.database !== config.db.database || identity.port !== config.db.port) throw coded('Database atau port tidak sesuai target KOPRA.','KOPRA_TARGET_MISMATCH');
    if (identity.version_num < 180000 || identity.version_num >= 190000) throw coded('PostgreSQL 18 diperlukan.','KOPRA_VERSION_MISMATCH');
    if (identity.db_role !== config.db.user || identity.session_role !== config.db.user) throw coded('Identitas akun API KOPRA tidak sesuai.','KOPRA_ROLE_MISMATCH');
    if (identity.read_only !== 'on') throw coded('Koneksi harus read-only.','KOPRA_READ_ONLY_REQUIRED');
    const {rows:migrations} = await client.query('SELECT version FROM kopra.migrations ORDER BY version');
    const versions = migrations.map(row => Number(row.version));
    if (versions.length !== (config.authDb?6:5) || versions.some((v,i)=>v!==i+1)) throw coded('Migrasi KOPRA belum lengkap atau versinya tidak sesuai tahap.','KOPRA_MIGRATIONS_MISMATCH');
    const {rows:security} = await client.query('SELECT check_name,passed FROM kopra.v_backend_security ORDER BY check_name');
    const securityChecks=['DATABASE_PRIVILEGES','HEALTH_READ','IDENTITY','NO_FUNCTION_EXECUTE','NO_MEMBERSHIP','NO_OTHER_READ','NO_SEQUENCE_ACCESS','NO_TABLE_WRITE','REPORT_READ','ROLE_FLAGS','SCHEMA_PRIVILEGES'];
    if (security.length!==securityChecks.length || security.some((r,i)=>r.check_name!==securityChecks[i] || r.passed!==true)) throw coded('Hak akses akun API KOPRA tidak sesuai tahap 2B.2.','KOPRA_SECURITY_FAILED');
    const {rows:reconciliation} = await client.query('SELECT check_name,difference FROM kopra.v_reconciliation ORDER BY check_name');
    const expected = ['BANK','BERAT_STOK','KARTU_PIUTANG','KAS','NERACA','NILAI_STOK','PIUTANG_KULAKAN','PIUTANG_PEMBELI','UTANG_PEMBELIAN'];
    if (reconciliation.length!==expected.length || reconciliation.some((r,i)=>r.check_name!==expected[i] || !/^0(?:\.0+)?$/.test(String(r.difference)))) throw coded('Rekonsiliasi database KOPRA belum seimbang.','KOPRA_RECONCILIATION_FAILED');
    return {database:identity.database,postgresql:identity.version,port:identity.port,readOnly:true,dbRole:identity.db_role,security:{passed:11,total:11},migrations:versions,reconciliation:{passed:9,total:9}};
  });
}

export function safeDbError(error) {
  const code = typeof error?.code === 'string' ? error.code : 'DB_UNAVAILABLE';
  if (code.startsWith('KOPRA_')) return {code,message:error.message};
  const known={
    '28P01':'Autentikasi PostgreSQL gagal. Periksa password.',
    '3D000':'Database sandbox KOPRA tidak ditemukan.',
    '42P01':'Struktur migrasi belum tersedia.',
    '42501':'Role database tidak memiliki izin membaca struktur KOPRA.',
    'ECONNREFUSED':'PostgreSQL tidak terhubung. Periksa layanan dan port.',
    'ETIMEDOUT':'Waktu koneksi PostgreSQL habis.',
    '57014':'Waktu kueri PostgreSQL habis.'
  };
  return {code:known[code]?code:'DB_UNAVAILABLE',message:known[code]||'Koneksi atau validasi database gagal.'};
}
