// Pure candidate adapter; no database or HTTP activation.
const fields={
 summary:['creditLimit','disbursed','repaid','outstanding','pending','availableLimit'],
 aging:['currentAmount','overdue1To30','overdue31To60','overdue61To90','overdueOver90','outstanding']
};
const fail=()=>{throw new Error('INVALID_RECEIVABLES_PROJECTION');};
const money=v=>typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v);
const id=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v)&&BigInt(v)<=9223372036854775807n;
export function adaptReceivables(request,result){
 const {kind}=request;
 if(!['summary','aging','card'].includes(kind)||!result||typeof result.applicable!=='boolean')fail();
 if(!result.applicable)return {applicable:false};
 const data=result.data;
 if(kind!=='card'){
  if(!data||Array.isArray(data)||!fields[kind].every(k=>money(data[k])))fail();
  return {applicable:true,data:Object.fromEntries(fields[kind].map(k=>[k,data[k]]))};
 }
 const {limit,offset}=request;
 if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>100000||!Array.isArray(data)||data.length>limit+1)fail();
 const rows=data.map(r=>{
  if(!r||!id(r.id)||!id(r.advanceId)||!money(r.amount)||!money(r.runningBalance)||typeof r.kind!=='string'||typeof r.createdAt!=='string'||!(r.reference===null||typeof r.reference==='string'))fail();
  return {id:r.id,advanceId:r.advanceId,kind:r.kind,reference:r.reference,createdAt:r.createdAt,amount:r.amount,runningBalance:r.runningBalance};
 });
 return {applicable:true,data:rows.slice(0,limit),pagination:{limit,offset,hasMore:rows.length>limit}};
}
