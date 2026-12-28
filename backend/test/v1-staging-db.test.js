import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../../scripts/create-kopra-v1-staging-db.ps1',import.meta.url),'utf8');
test('staging empty db creation is fixed to authenticated isolated target and fresh catalog',()=>{
 assert.match(s,/\$Cluster='D:\\PROJECT\\kopra-staging-pg18'/);
 assert.match(s,/\$Port=5437/);assert.match(s,/STAGING_ACL_CHANGED/);
 assert.match(s,/STAGING_POSTMASTER_MISMATCH/);assert.match(s,/STAGING_PROCESS_MISMATCH/);
 assert.match(s,/STAGING_NOT_FRESH_OR_IN_USE/);
 assert.match(s,/ARRAY\['postgres','template0','template1'\]/);
 assert.match(s,/pg_try_advisory_lock\(883740137\)/);
 assert.match(s,/host=127\.0\.0\.1 port=5437 dbname=postgres user=postgres/);
 assert.doesNotMatch(s,/\b(?:5432|5433|5434|5436|3098|3099)\b/);
});
test('one psql session uses stop-on-error, identity guard before create, then private grants and timezone',()=>{
 const approve=s.indexOf("-cne 'CREATE_STAGING_DB_ONLY'");
 const run=s.indexOf('$raw=@(& $psql');
 const guard=s.indexOf('-c $guard',run);
 const create=s.indexOf("-c 'CREATE DATABASE kopra_stage_v1",run);
 assert.ok(approve>0&&run>approve&&guard>run&&create>guard);
 assert.match(s,/-v ON_ERROR_STOP=1/);
 assert.equal([...s.matchAll(/CREATE DATABASE/g)].length,1);
 assert.match(s,/REVOKE ALL ON DATABASE kopra_stage_v1 FROM PUBLIC/);
 assert.match(s,/COMMENT ON DATABASE kopra_stage_v1 IS 'KOPRA V1 isolated staging; fresh build only'/);
 assert.match(s,/ALTER DATABASE kopra_stage_v1 SET timezone TO 'Asia\/Jayapura'/);
 assert.match(s,/aclexplode/);assert.match(s,/pg_db_role_setting/);
});
test('empty database only, no migration, roles, reset or startup',()=>{
 assert.match(s,/scope='STAGING_EMPTY_DATABASE_ONLY'/);
 assert.match(s,/applicationDatabaseCreated=\$true;migrationsApplied=0;applicationRolesCreated=\$false/);
 assert.match(s,/productionReady=\$false;completed=\$true/);
 assert.doesNotMatch(s,/\b(?:DROP DATABASE|CREATE ROLE|CREATE SCHEMA|CREATE TABLE|ALTER ROLE|pg_ctl|Stop-Process|Set-Acl|Remove-Item)\b/i);
});
