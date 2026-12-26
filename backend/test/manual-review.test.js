import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {resolve} from 'node:path';
import {parseReviewInput,waitForReviewStop,reviewPort} from '../src/manual-review.js';
const input={admin:'admin',read:'read',create:'create',edit:'edit',status:'status',auth:'auth',reviewPassword:'review-strong-123'};
const stop=resolve('never-created-kopra-review','stop');
test('review accepts only fixed candidate credentials and a separate strong password',()=>{
 const result=parseReviewInput(JSON.stringify(input),stop);
 assert.equal(reviewPort,3097);
 assert.equal(result.configs.read.db.database,'kopra_test_3a5b_20261226');
 assert.equal(result.configs.read.db.port,5434);
 for(const data of [{...input,reviewPassword:'abc'},{...input,reviewPassword:'x'.repeat(257)},{...input,admin:input.reviewPassword},{...input,database:'prod'}])
  assert.throws(()=>parseReviewInput(JSON.stringify(data),stop));
 assert.throws(()=>parseReviewInput(JSON.stringify(input),'stop'));
});
test('review stops on file, timeout or signal and removes handlers',async()=>{
 for(const reason of ['stop file','time limit','signal']){
  const signals=new EventEmitter();
  const promise=waitForReviewStop(stop,{duration:30,interval:1,exists:()=>reason==='stop file',signals});
  if(reason==='signal')signals.emit('SIGINT');
  assert.equal(await promise,reason);
  assert.equal(signals.listenerCount('SIGINT'),0);assert.equal(signals.listenerCount('SIGTERM'),0);
 }
});
