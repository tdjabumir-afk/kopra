
const period=document.getElementById('period');
period.addEventListener('change',()=>{let count=0;for(const row of document.querySelectorAll('tr[data-date]')){row.hidden=period.value!=='all'&&!row.dataset.date.startsWith(period.value);if(!row.hidden)count++;}document.getElementById('count').textContent=count+' transaksi';});
