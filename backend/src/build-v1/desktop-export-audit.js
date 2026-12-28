// 11N narrow offline validator for ORIGINAL native KOPRA purchase-receipts XLSX exports.
// No database, network, file writes, Office automation, macros, or extraction to disk.
import {open} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {crc32} from '../../../frontend/workbench/workbook.js';
const fail=code=>Object.assign(Error(code),{auditCode:code});
const need=(ok,code)=>{if(!ok)throw fail(code)};
const maxBytes=2*1024*1024;
const names=['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/styles.xml','xl/worksheets/sheet1.xml'];
export const columns='id receipt_no partner warehouse grade gross_g tare_g net_g shrink_g pay_g price_per_kg total paid offset_amount outstanding status validated_at'.split(' ');
const measures=columns.slice(5,15);
const oracle={
 'KPR-00001':{id:'1',grade:'A',gross_g:'1000000',tare_g:'20000',net_g:'980000',shrink_g:'68600',pay_g:'911400',price_per_kg:'10000',total:'9114000',paid:'1000000',offset_amount:'500000',outstanding:'7614000',status:'VALIDATED'},
 'KPR-00002':{id:'2',grade:'B',gross_g:'100000',tare_g:'0',net_g:'100000',shrink_g:'7000',pay_g:'93000',price_per_kg:'10000',total:'930000',paid:'0',offset_amount:'0',outstanding:'0',status:'VOIDED'}
};
const decoder=new TextDecoder('utf-8',{fatal:true});
export function unpackNative(input){
 const b=Buffer.from(input);need(b.length>=22&&b.length<=maxBytes,'INVALID_FILE_SIZE');
 const e=b.length-22;need(b.readUInt32LE(e)===0x06054b50&&b.readUInt16LE(e+4)===0&&b.readUInt16LE(e+6)===0&&b.readUInt16LE(e+8)===names.length&&b.readUInt16LE(e+10)===names.length&&b.readUInt16LE(e+20)===0,'INVALID_ZIP_END');
 const cd=b.readUInt32LE(e+16);need(cd>0&&cd+b.readUInt32LE(e+12)===e,'INVALID_CENTRAL_DIRECTORY');
 const entries=new Map(),files=new Map();let p=0;
 while(p<cd){
  need(p+30<=cd&&b.readUInt32LE(p)===0x04034b50,'INVALID_LOCAL_HEADER');
  const flags=b.readUInt16LE(p+6),method=b.readUInt16LE(p+8),crc=b.readUInt32LE(p+14),size=b.readUInt32LE(p+18),raw=b.readUInt32LE(p+22),len=b.readUInt16LE(p+26),extra=b.readUInt16LE(p+28);
  need(flags===0x0800&&method===0&&size===raw&&extra===0&&len>0&&p+30+len+size<=cd,'NOT_ORIGINAL_NATIVE_EXPORT');
  const name=decoder.decode(b.subarray(p+30,p+30+len)),bytes=b.subarray(p+30+len,p+30+len+size);
  need(names.includes(name)&&!entries.has(name)&&crc32(bytes)===crc,'ZIP_ENTRY_OR_CRC_MISMATCH');
  entries.set(name,{offset:p,crc,size});files.set(name,decoder.decode(bytes));p+=30+len+size;
 }
 need(p===cd&&entries.size===names.length,'MISSING_ZIP_ENTRY');
 const seen=new Set();p=cd;
 while(p<e){
  need(p+46<=e&&b.readUInt32LE(p)===0x02014b50,'INVALID_CENTRAL_HEADER');
  const len=b.readUInt16LE(p+28),extra=b.readUInt16LE(p+30),comment=b.readUInt16LE(p+32);
  need(len>0&&extra===0&&comment===0&&p+46+len<=e,'INVALID_CENTRAL_NAME');
  const name=decoder.decode(b.subarray(p+46,p+46+len)),entry=entries.get(name);
  need(entry&&!seen.has(name)&&b.readUInt16LE(p+8)===0x0800&&b.readUInt16LE(p+10)===0&&b.readUInt32LE(p+16)===entry.crc&&b.readUInt32LE(p+20)===entry.size&&b.readUInt32LE(p+24)===entry.size&&b.readUInt32LE(p+42)===entry.offset,'CENTRAL_DIRECTORY_MISMATCH');
  seen.add(name);p+=46+len;
 }
 need(p===e&&seen.size===names.length,'CENTRAL_DIRECTORY_MISMATCH');return files;
}
const textDecode=s=>s.replace(/&(amp|lt|gt|quot|apos);/g,(_,v)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[v]));
function parseRow(xml,index){
 const pattern=/<c r="([A-Q][0-9]+)" s="([0-9]+)" t="(inlineStr|n)">(<is><t xml:space="preserve">([^<]*)<\/t><\/is>|<v>(-?[0-9]+)<\/v>)<\/c>/g;
 let consumed='',cells=[];
 for(const m of xml.matchAll(pattern)){
  consumed+=m[0];const col=columns[cells.length];need(col&&m[1]===String.fromCharCode(65+cells.length)+index,'CELL_COORDINATE_MISMATCH');
  need(m[3]==='n'?m[5]===undefined&&m[6]!==undefined:m[5]!==undefined&&m[6]===undefined,'CELL_TYPE_MISMATCH');
  cells.push({key:col,type:m[3],style:m[2],value:m[3]==='n'?m[6]:textDecode(m[5])});
 }
 need(consumed===xml&&cells.length===columns.length,'INVALID_CELL_STRUCTURE');return cells;
}
export function verifyWorkbook(input,mode){
 need(mode==='page'||mode==='grade-a','INVALID_MODE');const files=unpackNative(input);
 // Strictly scoped to the original KOPRA writer, not arbitrary/re-saved workbooks.
 const w=files.get('xl/workbook.xml'),s=files.get('xl/worksheets/sheet1.xml'),styles=files.get('xl/styles.xml');
 need(w.includes('<sheet name="purchase-receipts" sheetId="1" r:id="rId1"/>'),'WRONG_REPORT');
 need(!/<(?:\w+:)?f(?:[\s/>])/.test(s)&&!/<(?:\w+:)?(?:externalLink|hyperlink|drawing|oleObject)(?:[\s/>])/.test(s),'UNEXPECTED_WORKBOOK_CONTENT');
 const expectedRows=mode==='page'?2:1,end='A1:Q'+(expectedRows+1);
 need(s.includes('<dimension ref="'+end+'"/>')&&s.includes('<autoFilter ref="'+end+'"/>')&&s.includes('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'),'FILTER_FREEZE_OR_RANGE_MISMATCH');
 need((s.match(/<col min="\d+" max="\d+" width="\d+" customWidth="1"\/>/g)||[]).length===17&&styles.includes('<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'),'FORMAT_MISMATCH');
 const data=/<sheetData>([\s\S]*?)<\/sheetData>/.exec(s)?.[1];need(data!==undefined,'MISSING_SHEET_DATA');
 const rows=[...data.matchAll(/<row r="(\d+)"(?: ht="24" customHeight="1")?>([\s\S]*?)<\/row>/g)];
 need(rows.length===expectedRows+1&&rows.map(r=>r[0]).join('')===data,'ROW_COUNT_MISMATCH');
 const header=parseRow(rows[0][2],1);need(rows[0][1]==='1'&&header.every((c,i)=>c.type==='inlineStr'&&c.style==='1'&&c.value===columns[i]),'HEADER_MISMATCH');
 const seen=new Set();let sum=0n,numeric=0;
 for(let i=1;i<rows.length;i++){
  need(rows[i][1]===String(i+1),'ROW_COORDINATE_MISMATCH');const cells=parseRow(rows[i][2],i+1),v=Object.fromEntries(cells.map(c=>[c.key,c.value]));const expect=oracle[v.receipt_no];
  need(Object.hasOwn(oracle,v.receipt_no)&&!seen.has(v.receipt_no)&&(mode==='page'||v.receipt_no==='KPR-00001'),'UNEXPECTED_RECEIPT');
  seen.add(v.receipt_no);
  for(const cell of cells){
   if(measures.includes(cell.key)){need(cell.type==='n'&&cell.style==='2'&&cell.value===expect[cell.key],'NUMERIC_CELL_MISMATCH');numeric++;}
   else{need(cell.type==='inlineStr'&&cell.style==='4','IDENTIFIER_OR_TEXT_TYPE_MISMATCH');if(Object.hasOwn(expect,cell.key))need(cell.value===expect[cell.key],'RECEIPT_VALUE_MISMATCH');}
  }
  need(v.partner.startsWith('SYNTHETIC')&&v.warehouse.length>0&&v.validated_at.length>0,'FIXTURE_TEXT_MISMATCH');sum+=BigInt(v.outstanding);
 }
 need(sum===7614000n&&numeric===expectedRows*10,'SUM_MISMATCH');
 return {mode,rows:expectedRows,columns:17,numericCells:numeric,outstandingSum:sum.toString(),freeze:true,filter:true,zipCrc:true};
}
async function loadFile(path){
 need(typeof path==='string'&&/\.xlsx$/i.test(path),'XLSX_PATH_REQUIRED');const f=await open(path,'r');
 try{const s=await f.stat();need(s.isFile()&&s.size>0&&s.size<=maxBytes,'INVALID_FILE_SIZE');const bytes=Buffer.alloc(s.size+1);const {bytesRead}=await f.read(bytes,0,bytes.length,0);need(bytesRead===s.size,'FILE_CHANGED_OR_INCOMPLETE');return bytes.subarray(0,bytesRead);}finally{await f.close();}
}
async function main(){
 need(process.argv.length===4,'TWO_ORIGINAL_XLSX_FILES_REQUIRED');
 const page=verifyWorkbook(await loadFile(process.argv[2]),'page');console.log('PASS 01 EXCEL_PAGE_ORIGINAL_NUMERIC');
 const filtered=verifyWorkbook(await loadFile(process.argv[3]),'grade-a');console.log('PASS 02 EXCEL_GRADE_A_ALL_FILTERED_NUMERIC');
 console.log(JSON.stringify({scope:'OFFLINE_ORIGINAL_XLSX_FIXTURE_ONLY',page,filtered,completed:true},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('STOP: '+(/^[A-Z0-9_]{1,60}$/.test(e?.auditCode??'')?e.auditCode:'XLSX_VERIFICATION_FAILED')+'. Check original downloaded files; no files changed.');process.exitCode=1;});
