// Candidate only. Caller must supply authenticated GET transport after HTTP acceptance.
const fields={summary:['creditLimit','disbursed','repaid','outstanding','pending','availableLimit'],aging:['currentAmount','overdue1To30','overdue31To60','overdue61To90','overdueOver90','outstanding']};
const id=v=>typeof v==='string'&&/^[1-9]\d{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
const money=v=>typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v);
const fail=()=>{throw Error('INVALID_RECEIVABLES_RESPONSE');};
export function receivablesPath(partnerId,kind,limit=50,offset=0){
 if(!id(partnerId)||!['summary','aging','card'].includes(kind))throw Error('INVALID_REQUEST');
 const path='/api/v1/partners/'+partnerId+'/receivables/'+kind;
 if(kind!=='card')return path;
 if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000)throw Error('INVALID_REQUEST');
 return path+'?limit='+limit+'&offset='+offset;
}
export function validateReceivables(kind,result,limit=50,offset=0){
 if(!['summary','aging','card'].includes(kind)||!result||typeof result.applicable!=='boolean')fail();
 if(!result.applicable)return {applicable:false};
 const d=result.data;
 if(kind!=='card'){
  if(!d||Array.isArray(d)||!fields[kind].every(k=>money(d[k])))fail();
  return {applicable:true,data:Object.fromEntries(fields[kind].map(k=>[k,d[k]]))};
 }
 if(!Array.isArray(d)||d.length>limit||!d.every(r=>r&&id(r.id)&&id(r.advanceId)&&money(r.amount)&&money(r.runningBalance)&&typeof r.kind==='string'&&typeof r.createdAt==='string'&&(r.reference===null||typeof r.reference==='string')))fail();
 const p=result.pagination;
 if(!p||p.limit!==limit||p.offset!==offset||typeof p.hasMore!=='boolean')fail();
 return {applicable:true,data:d.map(({id,advanceId,kind,reference,createdAt,amount,runningBalance})=>({id,advanceId,kind,reference,createdAt,amount,runningBalance})),pagination:{limit,offset,hasMore:p.hasMore}};
}
export function createReceivablesClient(get){
 if(typeof get!=='function')throw Error('TRANSPORT_REQUIRED');
 return async (partnerId,kind,{limit=50,offset=0,signal}={})=>validateReceivables(kind,await get(receivablesPath(partnerId,kind,limit,offset),signal),limit,offset);
}
