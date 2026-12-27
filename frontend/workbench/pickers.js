// Picker descriptors only; API still checks role, status and every transaction field.
const picker=(report,filters={},kinds=null)=>({report,filters,kinds});
const suppliers=picker('suppliers',{active:'true'},['PETANI','PENGUMPUL']);
const collectors=picker('suppliers',{active:'true',kind:'PENGUMPUL'});
const buyers=picker('suppliers',{active:'true',kind:'PEMBELI'});
const warehouses=picker('warehouses',{active:'true'}), profiles=picker('partner-profiles'), villages=picker('villages'), employees=picker('employees'), lots=picker('lots');
const draft=picker('purchases',{status:'DRAFT'}), validated=picker('purchases',{status:'VALIDATED'}), delivered=picker('sales',{status:'DELIVERED'}), saleDraft=picker('sales',{status:'DRAFT'});
const map={
 create_partner:{village:villages},edit_partner:{id:profiles,village:villages},edit_partner_phone:{id:profiles},edit_partner_bank:{id:profiles},set_partner_active:{id:profiles},
 v1_edit_village:{id:villages},v1_edit_warehouse:{id:picker('warehouses')},v1_reset_employee_password:{id:employees},v1_set_employee:{id:employees},
 new_purchase:{partner:suppliers,warehouse:warehouses},validate_purchase:{id:draft},reject_purchase:{id:draft},v1_void_purchase:{id:validated},
 close_shift:{id:picker('shifts',{status:'OPEN'})},review_shift:{id:picker('shifts',{status:'REVIEW'})},
 new_advance:{partner:collectors},approve_advance:{id:picker('advances',{status:'PENDING'})},disburse_advance:{id:picker('advances',{status:'APPROVED'})},
 request_settlement:{purchase:validated},approve_settlement:{id:picker('settlements',{status:'PENDING'})},repay_advance:{partner:collectors},pay_purchase:{purchase:validated},
 new_adjustment:{lot:lots},approve_adjustment:{id:picker('adjustments',{status:'PENDING'})},move_stock:{lot:lots,warehouse:warehouses},
 new_sale:{buyer:buyers,lot:lots},cancel_sale:{id:saleDraft},deliver_sale:{id:saleDraft},v1_record_sale_cost:{sale:picker('sales')},receive_sale:{sale:delivered},reverse_payment:{id:picker('payments',{status:'POSTED'})},v1_reverse_expense:{id:picker('expenses',{status:'POSTED'})}
};
export const pickerFor=(action,field)=>Object.hasOwn(map,action)&&Object.hasOwn(map[action],field)?map[action][field]:null;
export const partnerFilterFor=(report,field)=>field==='partnerId'?picker('suppliers',{},report.startsWith('kulakan-')?['PENGUMPUL']:['PETANI','PENGUMPUL']):field==='buyerId'?picker('suppliers',{kind:'PEMBELI'}):field==='warehouseId'?picker('warehouses'):null;
export function describeRow(row) {
 const detail=[row.code,row.name??row.username??row.receipt_no??row.invoice_no??row.purpose,row.kind,row.grade,row.status,row.qty_g?row.qty_g+' g':null,row.total?'Rp '+row.total:row.amount?'Rp '+row.amount:null].filter(Boolean);
 if(!detail.length)for(const k of ['purchase_id','partner_id','buyer_id','lot_id','cashier_id'])if(row[k])detail.push(k.replaceAll('_',' ')+' '+row[k]);
 return '#'+row.id+(detail.length?' · '+detail.join(' · '):'');
}
