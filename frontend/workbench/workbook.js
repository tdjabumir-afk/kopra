// Dependency-free OpenXML. Only known measures within Excel precision become numbers.
// Identifiers, free text and precision-sensitive values remain literal inline strings.
const enc=new TextEncoder();
const xml=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?(0xedb88320^(n>>>1)):n>>>1;return n>>>0;});
export function crc32(bytes){let v=0xffffffff;for(const b of bytes)v=(v>>>8)^crcTable[(v^b)&255];return (v^0xffffffff)>>>0;}
function zip(files){const local=[],central=[];let offset=0;for(const [name,source] of Object.entries(files)){const n=enc.encode(name),data=enc.encode(source),crc=crc32(data);const h=new Uint8Array(30+n.length),a=new DataView(h.buffer);a.setUint32(0,0x04034b50,true);a.setUint16(4,20,true);a.setUint16(6,0x0800,true);a.setUint16(12,0x21,true);a.setUint32(14,crc,true);a.setUint32(18,data.length,true);a.setUint32(22,data.length,true);a.setUint16(26,n.length,true);h.set(n,30);local.push(h,data);const c=new Uint8Array(46+n.length),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x0800,true);v.setUint16(14,0x21,true);v.setUint32(16,crc,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,n.length,true);v.setUint32(42,offset,true);c.set(n,46);central.push(c);offset+=h.length+data.length;}
 const size=central.reduce((n,p)=>n+p.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,size,true);e.setUint32(16,offset,true);const out=new Uint8Array(offset+size+end.length);let i=0;for(const p of [...local,...central,end]){out.set(p,i);i+=p.length;}return out;}
const col=i=>{let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
// Explicit measure names from the read catalog. Unknown fields are text by default.
const measures=new Set(`cash_balance bank_balance stock_grams stock_value kulakan_outstanding purchase_payable sale_receivable month_revenue month_profit purchase_value purchase_grams sale_value sale_grams revenue cogs expenses profit credit_limit price_per_kg gross_g tare_g net_g shrink_g pay_g total paid offset_amount opening_balance closing_balance physical_balance difference balance amount remaining disbursed repaid outstanding pending available_limit current_amount overdue_1_30 overdue_31_60 overdue_61_90 overdue_over_90 running_balance physical_g qty_g value avg_cost_per_kg base_g standard_g actual_g actual_loss_g variance_g shrink_pct cost original_amount transport labour other gross_profit net_profit net_amount debit credit assets liabilities capital retained_profit incoming outgoing net journal_count`.split(' '));
const numericValue=(key,value)=>{
 if(!measures.has(key)||value==null||value==='')return null;
 const raw=String(value);
 // Conservative 15 digit limit (including fractional digits). No exponent,
 // separators or leading-zero coercion. API numeric fields arrive as text.
 if(!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(raw)||raw.replace(/[-.]/g,'').length>15)return null;
 return raw;
};
export function countTextMeasures(columns,rows){
 return rows.reduce((n,row)=>n+columns.filter(k=>measures.has(k)&&row[k]!=null&&row[k]!==''&&numericValue(k,row[k])===null).length,0);
}
const textCell=(ref,value,style)=>`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
const X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const styles=X+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
 '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.###############"/></numFmts>'+
 '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>'+
 '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF174C3C"/><bgColor indexed="64"/></patternFill></fill></fills>'+
 '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
 '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
 '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
 '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'+
 '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'+
 '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>'+
 '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
export function buildWorkbook(title,columns,rows){
 if(!Array.isArray(columns)||!columns.length||columns.length>100||!Array.isArray(rows)||rows.length>2000)throw Error('Invalid workbook');
 const name=String(title).replace(/[\[\]:*?\/\\]/g,' ').trim().slice(0,31)||'KOPRA';
 const end=col(columns.length-1)+(rows.length+1);
 const widths=columns.map((k,i)=>{
  const length=Math.max(k.length+5,...rows.map(r=>String(r[k]??'').length+3));
  return `<col min="${i+1}" max="${i+1}" width="${Math.min(60,Math.max(12,measures.has(k)?20:12,length))}" customWidth="1"/>`;
 }).join('');
 const header=`<row r="1" ht="24" customHeight="1">${columns.map((k,j)=>textCell(col(j)+'1',k,1)).join('')}</row>`;
 const cells=rows.map((r,i)=>`<row r="${i+2}">${columns.map((k,j)=>{
  const ref=col(j)+(i+2),v=r[k],n=numericValue(k,v);
  return n===null?textCell(ref,v,4):`<c r="${ref}" s="${n.includes('.')?3:2}" t="n"><v>${n}</v></c>`;
 }).join('')}</row>`).join('');
 return zip({
 '[Content_Types].xml':X+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':X+`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${xml(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
 'xl/_rels/workbook.xml.rels':X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles,
 'xl/worksheets/sheet1.xml':X+`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${end}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths}</cols><sheetData>${header}${cells}</sheetData><autoFilter ref="A1:${end}"/></worksheet>`
 });}
