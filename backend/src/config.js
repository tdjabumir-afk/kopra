import {existsSync} from 'node:fs';
import {loadEnvFile} from 'node:process';
import {fileURLToPath} from 'node:url';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
export function loadLocalEnv() {
  if (existsSync(envPath)) loadEnvFile(envPath);
}
function port(raw, key) {
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 65535) {
    throw new Error(key + ' tidak valid');
  }
  return Number(raw);
}
export function readConfig(env = process.env) {
  const get = (key,d) => env[key] ?? d;
  const host = get('KOPRA_DB_HOST','127.0.0.1');
  const httpHost = get('KOPRA_HTTP_HOST','127.0.0.1');
  const database = get('KOPRA_DB_NAME','kopra_test_20261223');
  const dbUser = get('KOPRA_DB_USER',database+'_api');
  const password = get('KOPRA_DB_PASSWORD','');
  const loopbacks = ['127.0.0.1','localhost','::1'];
  if (!loopbacks.includes(host) || !loopbacks.includes(httpHost)) throw new Error('Tahap 2B.2 hanya mengizinkan host lokal.');
  if (!/^kopra_test_(?!concurrency_)[a-z0-9_]+$/.test(database)) throw new Error('Database harus sandbox KOPRA (kopra_test_...), bukan ARUshop atau database concurrency.');
  if (database.length > 59 || dbUser !== database+'_api') throw new Error('Wajib akun API khusus database KOPRA; postgres atau role lain ditolak.');
  if (!password) throw new Error('Username dan password PostgreSQL KOPRA wajib diisi.');
  const apiPort = port(get('KOPRA_HTTP_PORT','3090'), 'KOPRA_HTTP_PORT');
  const dbPort = port(get('KOPRA_DB_PORT','5433'), 'KOPRA_DB_PORT');
  if (apiPort === dbPort) throw new Error('Port API tidak boleh sama dengan port PostgreSQL.');
  const reportToken = get('KOPRA_REPORT_TOKEN','');
  if (reportToken.length < 24 || reportToken.length > 256 || !/^[!-~]+$/.test(reportToken) || reportToken === password) throw new Error('Kunci laporan lokal wajib 24-256 karakter ASCII tanpa spasi, berbeda dari password DB.');
  return { reportToken, http:{host:httpHost,port:apiPort}, db:{host,port:dbPort,database,user:dbUser,password} };
}
