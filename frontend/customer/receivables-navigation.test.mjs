import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
const preview=readFileSync(new URL('./receivables-preview.html',import.meta.url),'utf8');
test('collector demo only entry',()=>assert.ok(app.includes("if(d.kind==='PENGUMPUL'&&state.demo)")));
test('preview guard and return to same detail',()=>{assert.ok(app.includes('if(!state.demo||!validId(id))return;'));assert.ok(app.includes("()=>openDetail(id)),button('Tutup'"));});
test('preview explicitly not selected customer balance',()=>{assert.ok(app.includes('bukan saldo pelanggan yang dipilih'));assert.ok(preview.includes('DATA SIMULASI'));assert.ok(preview.includes('Tidak terhubung ke database'));});
test('preview link isolated',()=>{assert.ok(app.includes("link.href='./receivables-preview.html'"));assert.ok(app.includes("link.rel='noopener noreferrer'"));});
