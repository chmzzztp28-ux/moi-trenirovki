/* Local photos are stored once per image, independently of the training log. */
const WorkoutPhotos=(()=>{
 const dbName='moi-trenirovki-photos-v1', store='photos';
 const inline=/^data:image\/(?:jpeg|png|webp|gif|bmp|heic|heif|avif);base64,[a-z0-9+/=\r\n]+$/i;
 const refPattern=/^photo:[a-f0-9]{64}$/;
 const db=()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open(dbName,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(store);
  req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result)};
  req.onerror=()=>reject(req.error); req.onblocked=()=>reject(new Error('Закрой другую вкладку приложения и попробуй снова.'));
 });
 async function transaction(mode,work){
  const conn=await db();
  try{return await new Promise((resolve,reject)=>{
   let result;const t=conn.transaction(store,mode); const s=t.objectStore(store);
   t.oncomplete=()=>resolve(result); t.onabort=t.onerror=()=>reject(t.error||new Error('Не удалось сохранить фото'));
   try{work(s,x=>{result=x})}catch(err){t.abort();reject(err)}
  })}finally{conn.close()}
 }
 function dataUrl(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)})}
 async function fetchBlob(ref){return transaction('readonly',(s,done)=>{const r=s.get(ref);r.onsuccess=()=>done(r.result)})}
 async function put(blob){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
  const ref='photo:'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  await transaction('readwrite',s=>s.put(blob,ref));return ref;
 }
 function entries(db){return [...(db.library||[]),...Object.values(db.days||{}).flat()]}
 async function compact(db){
  const records=entries(db), refs=new Map();
  for(const entry of records)if(inline.test(entry.photo)){
   if(!refs.has(entry.photo))refs.set(entry.photo,await put(await (await fetch(entry.photo)).blob()));
  }
  for(const entry of records)if(refs.has(entry.photo))entry.photo=refs.get(entry.photo);
 }
 async function portable(db){
  const clone=JSON.parse(JSON.stringify(db)), downloaded=new Map();
  for(const entry of entries(clone))if(refPattern.test(entry.photo)){
   if(!downloaded.has(entry.photo)){const blob=await fetchBlob(entry.photo);if(!blob)throw new Error('В копию не удалось включить одно из фото. Не очищай данные приложения.');downloaded.set(entry.photo,await dataUrl(blob))}
   entry.photo=downloaded.get(entry.photo);
  }
  return clone;
 }
 function markup(photo,alt=''){
  if(refPattern.test(photo))return '<img loading="lazy" data-local-photo="'+photo+'" alt="'+alt+'">';
  if(inline.test(photo))return '<img loading="lazy" src="'+photo+'" alt="'+alt+'">';
  if(/^https:\/\/wbzvfgfxwzcieguqxznq\.supabase\.co\/storage\/v1\/object\/public\/exercise-photos\/[a-zA-Z0-9_./%\-]+$/.test(photo))return '<img loading="lazy" referrerpolicy="no-referrer" src="'+photo+'" alt="'+alt+'">';
  return '';
 }
 const observer=new IntersectionObserver(items=>{
  for(const {target,isIntersecting} of items)if(isIntersecting){
   observer.unobserve(target);
   fetchBlob(target.dataset.localPhoto).then(blob=>{
    if(!blob||!target.isConnected)return;
    const url=URL.createObjectURL(blob);
    target.onload=target.onerror=()=>URL.revokeObjectURL(url);
    target.src=url;
   }).catch(()=>{});
  }
 });
 new MutationObserver(list=>{
  for(const m of list){
   for(const node of m.addedNodes)if(node.nodeType===1){
    if(node.matches('img[data-local-photo]'))observer.observe(node);
    node.querySelectorAll('img[data-local-photo]').forEach(x=>observer.observe(x));
   }
   for(const node of m.removedNodes)if(node.nodeType===1){
    if(node.matches('img[data-local-photo]'))observer.unobserve(node);
    node.querySelectorAll('img[data-local-photo]').forEach(x=>observer.unobserve(x));
   }
  }
 }).observe(document.body,{childList:true,subtree:true});
 async function optimize(file){
  if(file.size>35*1024*1024)throw Error('Фото слишком большое. Выбери файл до 35 МБ.');
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=url;
   try{await img.decode()}catch{throw Error('Не удалось открыть фото. Попробуй JPEG, PNG или скриншот.')}
   const scale=Math.min(1,1440/Math.max(img.naturalWidth,img.naturalHeight)), canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
   canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext('2d',{alpha:false});
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.84));
   if(!blob||blob.type!=='image/jpeg')throw Error('Не удалось подготовить фото.');
   return blob;
  }finally{URL.revokeObjectURL(url)}
 }
 function blobFor(photo){
  if(refPattern.test(photo))return fetchBlob(photo);
  if(inline.test(photo))return fetch(photo).then(r=>r.blob());
  return Promise.resolve(null);
 }
 return {put,compact,portable,markup,optimize,blobFor};
})();
