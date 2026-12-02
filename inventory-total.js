const count=document.getElementById('count');
const labels=['new','used','newlease','usedlease','used612'];
async function loadInventoryTotal(){
 const result=await Promise.allSettled(labels.map(async kind=>{
  const response=await fetch('https://gaygechqnvehajmsnvfb.supabase.co/storage/v1/object/public/gallery/inventory/'+kind+'.json',{cache:'no-store'});
  if(!response.ok)throw Error(kind);
  const data=await response.json();
  if(!Array.isArray(data.cars))throw Error(kind);
  return data.cars.length;
 }));
 const counts=result.filter(entry=>entry.status==='fulfilled');
 const total=counts.reduce((sum,entry)=>sum+entry.value,0).toLocaleString('ko-KR');
 count.textContent=counts.length===labels.length?'전체 재고현황 '+total+'건':
  counts.length?'재고 '+total+'건 · '+counts.length+'/5개 상품 집계':'전체 재고현황을 불러오지 못했습니다.';
}
if(count)void loadInventoryTotal();
