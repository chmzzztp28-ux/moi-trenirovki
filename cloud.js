(() => {
 'use strict';
 const cloudUrl='https://wbzvfgfxwzcieguqxznq.supabase.co';
 const publishableKey='sb_publishable_ZhECpsQzDcfJ-LF6fNQJZQ_sYaZovxP';
 if(!window.supabase)return;
 const client=supabase.createClient(cloudUrl,publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
 const status=document.querySelector('#cloudStatus'), form=document.querySelector('#cloudLogin'), admin=document.querySelector('#cloudAdmin'), opt=document.querySelector('#cloudAuto');
 const baseline=SHARED_LIBRARY.slice();
 let signedIn=false, sending=false, lastFetch=0, debounce, queued={};
 try{queued=JSON.parse(localStorage.getItem('moi-trenirovki-public-queue-v1'))||{}}catch{}
 const ownQueue=()=>Object.values(queued).filter(row=>row.user===signedIn);
 function writeQueue(){try{localStorage.setItem('moi-trenirovki-public-queue-v1',JSON.stringify(queued));return true}catch{return false}}
 function updatePending(){document.querySelector('#cloudRetry').hidden=ownQueue().length===0}
 function say(s){status.textContent=s;document.querySelector('#cloudFormStatus').textContent=opt.checked||ownQueue().length?s:''}
 function setSignedIn(user){
  signedIn=user?.id||false; form.hidden=!!signedIn; admin.hidden=!signedIn;
  if(!signedIn)opt.checked=false;
  updatePending();
 }
 async function refresh(){
  lastFetch=Date.now();
  const byName=new Map();
  for(let offset=0;offset<10000;offset+=200){
   const {data,error}=await client.from('exercises').select('id,name,category,photo_path').eq('archived',false).order('id').range(offset,offset+199);
   if(error)throw error;
   for(const row of data){
    const normName=norm(row.name);
    const example=baseline.find(x=>norm(x.name)===normName);
    const path=row.photo_path;
    const valid=typeof path==='string'&&/^[a-zA-Z0-9_/-]+\.(?:png|jpe?g|webp)$/i.test(path);
    byName.set(normName,{...example,id:row.id,name:row.name,category:row.category,sets:example?.sets||3,reps:example?.reps||'',weight:'',notes:example?.notes||'',photo:valid?cloudUrl+'/storage/v1/object/public/exercise-photos/'+path:''});
   }
   if(data.length<200)break;
  }
  SHARED_LIBRARY.splice(0,SHARED_LIBRARY.length,...baseline.map(x=>byName.get(norm(x.name))||x),...[...byName.values()].filter(x=>!baseline.some(y=>norm(x.name)===norm(y.name))));
  renderPicker();renderSharedLibrary();
 }
 async function hashedUuid(value){
  const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-8'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);
 }
 async function pushQueue(){
  if(!signedIn||sending||!navigator.onLine)return;
  sending=true;
  try{
   for(const row of ownQueue()){
    const data={id:row.id,name:row.name,category:row.category};
    if(row.photo){
     const blob=await WorkoutPhotos.blobFor(row.photo);
     if(!blob)throw Error('Фото для загрузки не найдено на этом устройстве.');
     const objectPath=row.id+'/'+row.photo.slice(6)+'.jpg';
     const uploaded=await client.storage.from('exercise-photos').upload(objectPath,blob,{contentType:'image/jpeg',upsert:true,cacheControl:'86400'});
     if(uploaded.error)throw uploaded.error;
     data.photo_path=objectPath;
    }
    const result=await client.from('exercises').upsert(data,{onConflict:'id',defaultToNull:false}).select('id').single();
    if(result.error)throw result.error;
    if(queued[row.id]===row)delete queued[row.id];
    writeQueue();
   }
   say('Новые карточки опубликованы в общей библиотеке.');
   try{await refresh()}catch{}
  }catch{say('Не удалось опубликовать. Личная запись сохранена. Проверь интернет и доступ администратора, затем повтори.')}
  finally{sending=false;updatePending()}
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();const button=form.querySelector('button');button.disabled=true;
  try{
   const {data,error}=await client.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});
   if(error)throw error;
   form.reset();setSignedIn(data.user);say('Вход выполнен. Автопубликация пока выключена.');
  }catch{say('Не удалось войти. Проверь данные учётной записи администратора приложения.')}
  finally{button.disabled=false}
 });
 opt.addEventListener('change',()=>say(opt.checked?'Автопубликация включена для новых упражнений в этой вкладке.':'Автопубликация выключена.'));
 document.querySelector('#cloudLogout').addEventListener('click',async()=>{opt.checked=false;try{await client.auth.signOut({scope:'local'})}finally{setSignedIn(null);say('Выход выполнен. Общая библиотека доступна для просмотра.')}});
 document.querySelector('#cloudRetry').addEventListener('click',()=>{if(navigator.onLine)pushQueue();else say('Пока нет интернета. Повтори загрузку после подключения.')});
 client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT')setSignedIn(null)});
 document.addEventListener('workout:added',async({detail})=>{
  const owner=signedIn;
  if(!owner||!opt.checked)return;
  if(detail.name.length>200||detail.category.length>100){say('Название слишком длинное для общей библиотеки. Личная запись сохранена.');return}
  const id=await hashedUuid('workout:exercise:'+norm(detail.name));
  if(owner!==signedIn||!opt.checked)return;
  const previousPhoto=queued[id]?.photo;
  queued[id]={...detail,photo:detail.photo||previousPhoto||'',id,user:owner};
  if(!writeQueue())say('Не удалось сохранить очередь публикации. Личная запись сохранена.');
  updatePending();
  if(navigator.onLine){clearTimeout(debounce);debounce=setTimeout(pushQueue,150)}
  else say('Упражнение сохранено на телефоне. Карточка отправится после подключения, если вкладка открыта и выполнен вход.');
 });
 window.addEventListener('online',()=>{refresh().catch(()=>{});if(opt.checked&&ownQueue().length)pushQueue()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastFetch>30000)refresh().catch(()=>{})});
 document.addEventListener('workout:ready',()=>refresh().catch(()=>{}),{once:true});
 document.querySelector('[data-tab="library"]').addEventListener('click',()=>{if(Date.now()-lastFetch>5000)refresh().catch(()=>{})});
})();
