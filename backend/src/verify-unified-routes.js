// 3A.3.7B supplemental HTTP assertions for the already-gated 3A.3.6 harness.
// No DB connection, credential provisioning, role changes, or cleanup here.
// All fixture names stay inside the parent audit's cleanup namespace.
import {randomUUID} from 'node:crypto';

const requireAudit=(ok,label)=>{if(!ok)throw Object.assign(Error(label),{auditLabel:'UNIFIED_'+label});};
const idOk=id=>typeof id==='string'&&/^[1-9][0-9]{0,18}$/.test(id)&&BigInt(id)<=9223372036854775807n;
const conflict=(r,code='REQUEST_CONFLICT')=>requireAudit(r.error?.code===code,'CONFLICT_CODE');
const cleanData=d=>requireAudit(d&&!Object.hasOwn(d,'phone')&&!Object.hasOwn(d,'bankAccount')&&!Object.hasOwn(d,'password_hash'),'PUBLIC_FIELDS');

export async function verifyUnifiedRoutes({request,tag,village,anchor,sessionByRole}){
 requireAudit(/^MS-AUDIT-[0-9a-f]{12}$/.test(tag)&&idOk(village)&&idOk(anchor),'FIXTURE_NAMESPACE');
 const owner=sessionByRole.OWNER,admin=sessionByRole.ADMIN;
 const deniedRoles=['KASIR','TIMBANG','GUDANG','AKUNTAN'];
 const sessions=[owner,admin,...deniedRoles.map(r=>sessionByRole[r])];
 requireAudit(typeof request==='function'&&sessions.every(s=>typeof s==='string'&&s.length>0)&&new Set(sessions).size===6,'SESSION_FIXTURES');
 const partner=id=>'/partners/'+id;
 const createBody=(name,kind='PETANI')=>({name:tag+' HTTP '+name,kind,villageId:village,creditLimit:kind==='PENGUMPUL'?'9007199254740993':'0'});
 const create=(body,key=randomUUID(),expected=201,token=owner)=>request('/partners',expected,{method:'POST',token,key,body});
 const edit=(id,version,name,key=randomUUID(),expected=200,token=owner)=>request(partner(id),expected,{method:'PATCH',token,key,body:{expectedVersion:version,name:tag+' HTTP '+name}});
 const status=(id,version,active,key=randomUUID(),expected=200,token=owner)=>request(partner(id)+'/status',expected,{method:'PATCH',token,key,body:{expectedVersion:version,active}});
 const snapshot=(id,token=owner)=>request(partner(id)+'/profile',200,{token});
 const detail=(id,token=owner)=>request(partner(id),200,{token});

 // RBAC covers every route, not only the previous independent status API.
 const routes=[
  ['/partners','GET'],['/partners','POST',createBody('Denied')],
  [partner(anchor),'GET'],[partner(anchor),'PATCH',{expectedVersion:'1',name:tag+' HTTP Denied'}],
  [partner(anchor)+'/profile','GET'],[partner(anchor)+'/status','GET'],
  [partner(anchor)+'/status','PATCH',{expectedVersion:'1',active:false}]
 ];
 for(const token of [null,...deniedRoles.map(r=>sessionByRole[r])]){
  for(const [path,method,body] of routes)await request(path,token?403:401,{token,method,body,key:body?randomUUID():undefined});
 }
 requireAudit((await request('/auth/me',200,{token:owner})).user.role==='OWNER','OWNER_SESSION');
 requireAudit((await request('/auth/me',200,{token:admin})).user.role==='ADMIN','ADMIN_SESSION');

 // Create, replay, normalized duplicate, exact bigint, list, detail, profile.
 const payload=createBody('Integrated','PENGUMPUL'),key=randomUUID();
 const first=await create(payload,key);
 requireAudit(first.replayed===false&&idOk(first.data.id)&&first.data.creditLimit===payload.creditLimit,'CREATE');
 const id=first.data.id;
 cleanData(first.data);
 const replay=await create(payload,key,200);
 requireAudit(replay.replayed===true&&replay.data.id===id&&replay.data.code===first.data.code,'CREATE_REPLAY');
 conflict(await create({...payload,name:payload.name+' Changed'},key,409));
 conflict(await create({...payload,name:'  '+tag+' HTTP integrated  '},randomUUID(),409));
 const list=await request('/partners?q='+encodeURIComponent(payload.name)+'&kind=PENGUMPUL&active=true&limit=10',200,{token:owner});
 requireAudit(list.data.some(p=>p.id===id&&p.code===first.data.code)&&list.page.limit===10,'LIST');
 requireAudit((await detail(id)).data.creditLimit===payload.creditLimit,'DETAIL_BIGINT');
 const initial=(await snapshot(id,admin)).data;
 requireAudit(initial.version==='1'&&initial.id===id&&initial.hasPhone===false&&initial.hasBankAccount===false,'PROFILE');
 cleanData(initial);cleanData((await detail(id)).data);

 // One OWNER token covers create/read/edit/status; ADMIN can also read and reactivate.
 conflict(await edit(id,'1','Integrated Changed',key,409));
 conflict(await status(id,'1',false,key,409));
 const editKey=randomUUID(),changed=await edit(id,'1','Integrated Changed',editKey);
 requireAudit(changed.changed===true&&changed.replayed===false&&changed.data.version==='2','EDIT');
 requireAudit((await detail(id)).data.name===tag+' HTTP Integrated Changed','EDIT_READ');
 const editReplay=await edit(id,'1','Integrated Changed',editKey);
 requireAudit(editReplay.replayed===true&&editReplay.data.version==='2','EDIT_REPLAY');
 conflict(await edit(id,'1','Stale',randomUUID(),409),'STALE_VERSION');
 conflict(await status(id,'2',false,editKey,409));
 const statusKey=randomUUID(),off=await status(id,'2',false,statusKey);
 requireAudit(off.changed&&off.data.version==='3'&&!off.data.active&&!(await detail(id)).data.active,'DEACTIVATE');
 const statusReplay=await status(id,'2',false,statusKey);
 requireAudit(statusReplay.replayed===true&&statusReplay.data.version==='3','STATUS_REPLAY');
 conflict(await edit(id,'3','Inactive',randomUUID(),409),'INACTIVE_PARTNER');
 const on=await status(id,'3',true,randomUUID(),200,admin);
 requireAudit(on.changed&&on.data.active&&on.data.version==='4'&&(await snapshot(id)).data.version==='4','REACTIVATE');

 // HTTP concurrency: exact one create, duplicate conflict, shared version across edit/status.
 const raceKey=randomUUID(),racePayload=createBody('Same Key Race');
 const same=await Promise.all([create(racePayload,raceKey,[200,201]),create(racePayload,raceKey,[200,201])]);
 requireAudit(same.map(r=>r.httpStatus).sort().join(',')==='200,201'&&same[0].data.id===same[1].data.id&&same.filter(r=>r.replayed).length===1,'SAME_KEY_RACE');
 const dupPayload=createBody('Duplicate Race');
 const dup=await Promise.all([create(dupPayload,randomUUID(),[201,409]),create(dupPayload,randomUUID(),[201,409])]);
 requireAudit(dup.map(r=>r.httpStatus).sort().join(',')==='201,409','DUPLICATE_RACE');
 conflict(dup.find(r=>r.httpStatus===409));
 const rid=same[0].data.id;
 const cross=await Promise.all([edit(rid,'1','Version Race',randomUUID(),[200,409]),status(rid,'1',false,randomUUID(),[200,409],admin)]);
 requireAudit(cross.map(r=>r.httpStatus).sort().join(',')==='200,409'&&(await snapshot(rid)).data.version==='2','CROSS_VERSION_RACE');
 conflict(cross.find(r=>r.httpStatus===409),'STALE_VERSION');

 // Strict input and routing; failure must not accidentally mutate the fixture.
 await create({...payload,creditLimit:1},randomUUID(),400);
 await request(partner(id),400,{method:'PATCH',token:owner,key:randomUUID(),body:{expectedVersion:'4',active:false}});
 await request(partner('9223372036854775807'),404,{token:owner});
 await request(partner(id)+'/profile',405,{method:'PATCH',token:owner});
 requireAudit((await snapshot(id)).data.version==='4','INVALID_REQUEST_NO_MUTATION');
}
