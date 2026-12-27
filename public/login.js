const $=id=>document.getElementById(id), login=$('login'),enter=$('enter'),form=$('order'),group=$('group'),feedback=$('feedback'),session=$('session'),team='infinitysixbr@gmail.com';
const label=login.innerHTML;
let selected=[],current=null,busy=false,revision=0,adminUrls=[];
function previews(){
 $('photos').replaceChildren(...selected.map((item,i)=>{
 const btn=document.createElement('button'),img=new Image(),cross=document.createElement('b');
 btn.type='button';img.src=item.url;img.alt='Remover foto '+(i+1);cross.textContent='×';
 btn.append(img,cross);btn.onclick=()=>{if(busy)return;URL.revokeObjectURL(item.url);selected.splice(i,1);feedback.textContent='';previews()};return btn;
 }));
 $('send').textContent=selected.length?'Enviar '+selected.length+(selected.length===1?' foto':' fotos'):'Enviar fotos';
}
function reset(){
 form.reset();selected.forEach(p=>URL.revokeObjectURL(p.url));selected=[];previews();
 $('nome').value=(current?.displayName||'').slice(0,90);
 $('receipt').hidden=true;form.hidden=!current;group.disabled=!current;feedback.textContent='';
}
$('again').onclick=reset;
$('files').onchange=e=>{
 const list=[...e.target.files];e.target.value='';
 if(!current||busy)return;
 if(list.length+selected.length>10){feedback.textContent='Limite de 10 fotos. Selecione menos imagens.';return}
 if(list.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>12000000||!f.size)){feedback.textContent='Escolha arquivos JPG, PNG ou WebP de até 12 MB cada. A nova seleção não foi adicionada.';return}
 selected.push(...list.map(f=>({file:f,url:URL.createObjectURL(f)})));feedback.textContent='';previews();
};
async function optimize(file){
 const img=await createImageBitmap(file);
 try{
 const c=document.createElement('canvas');let scale=Math.min(1,2048/Math.max(img.width,img.height));
 for(let step=0;step<8;step++){
 c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
 const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',step===0?.93:.88));
 if(blob&&blob.size<=700000)return new Uint8Array(await blob.arrayBuffer());
 scale*=.84;
 }
 throw Error('Imagem grande');
 }finally{img.close()}
}
function clearAdmin(){
 revision++;adminUrls.forEach(u=>URL.revokeObjectURL(u));adminUrls=[];$('orders').replaceChildren();$('more').hidden=true;
}
async function start(){
 const [App,A,F,response]=await Promise.all([
 import('https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js'),
 import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js'),
 import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore-lite.js'),
 fetch('/__/firebase/init.json',{cache:'no-store'})]);
 const cfg=await response.json();
 if(cfg.projectId!=='infinitysix-videos')throw Error('Projeto inválido');
 cfg.authDomain='infinitysix-videos.firebaseapp.com';
 const app=App.initializeApp(cfg),auth=A.getAuth(app),db=F.getFirestore(app),provider=new A.GoogleAuthProvider();
 provider.setCustomParameters({prompt:'select_account'});
 await A.setPersistence(auth,A.browserSessionPersistence);
 const isTeam=()=>current?.emailVerified&&current?.email===team;
 function lock(state){busy=state;login.disabled=enter.disabled=state;group.disabled=state||!current}
 const fail=e=>{
 const message=({'auth/popup-closed-by-user':'Entrada cancelada. Tente novamente quando quiser.','auth/popup-blocked':'Permita a janela do Google e tente novamente.','auth/network-request-failed':'Confira sua conexão e tente novamente.'})[e.code]||'Não foi possível entrar. Abra no Chrome ou Safari e tente novamente. '+(e.code||'');
 session.textContent=feedback.textContent=message;
 };
 A.onAuthStateChanged(auth,u=>{
 current=u;clearAdmin();reset();$('mine').hidden=true;$('mylist').replaceChildren();$('buy').replaceChildren();$('ref').textContent='';lock(false);$('gate').hidden=!!u;$('received').hidden=!isTeam();
 session.textContent='';login.innerHTML=label;
 if(!u)return;
 login.textContent='Sair da conta';session.textContent='Conta conectada: '+u.email+' · ';
 const link=document.createElement('a');link.href=isTeam()?'#received':'#fotos';link.textContent=isTeam()?'Ver fotos recebidas':'Enviar fotos';session.append(link);
 $('mine').hidden=false;
 const mineLink=document.createElement('a');mineLink.href='#mine';mineLink.textContent='Meus pedidos';session.append(' · ',mineLink);
 loadMine();
 if(isTeam()){loadOrders(true);configure()}
 },fail);
 login.onclick=enter.onclick=async()=>{
 if(busy)return;
 lock(true);
 try{if(current)await A.signOut(auth);else await A.signInWithPopup(auth,provider)}
 catch(e){fail(e)}finally{lock(false)}
 };
 form.onsubmit=async e=>{
 e.preventDefault();const user=current;
 if(busy||!user||user.uid!==auth.currentUser?.uid)return;
 const nome=$('nome').value.trim(),produto=$('produto').value.trim(),total=selected.length;
 if(!nome||!produto||!total){feedback.textContent='Preencha nome, produto e escolha ao menos uma foto.';return}
 lock(true);let stage='photo';
 try{
 const ref=F.doc(F.collection(db,'envios')),batch=F.writeBatch(db);
 batch.set(F.doc(db,'intervalos',user.uid),{hora:F.serverTimestamp(),envio:ref.id});
 batch.set(ref,{uid:user.uid,email:user.email,nome,produto,total,hora:F.serverTimestamp()});
 for(let i=0;i<total;i++){
 feedback.textContent='Preparando foto '+(i+1)+' de '+total+'…';
 const data=await optimize(selected[i].file);
 batch.set(F.doc(ref,'imagens',String(i)),{jpeg:F.Bytes.fromUint8Array(data)});
 }
 if(current!==user)return;
 stage='upload';feedback.textContent='Enviando as fotos para a Infinity Six…';
 await batch.commit();
 if(current!==user)return;
 reset();form.hidden=true;$('receipt').hidden=false;
 $('ref').textContent=produto+' · '+total+' foto(s). Protocolo '+ref.id+'.';
 $('buy').replaceChildren(checkout(ref.id));loadMine();
 if(isTeam())loadOrders(true);
 }catch(error){
 feedback.textContent=stage==='photo'?'Não consegui ler uma das imagens. Confira as prévias e substitua o arquivo inválido.':error.code==='permission-denied'?'Envio bloqueado. Aguarde 30 segundos e tente novamente. Se persistir, fale com a produção.':'Não foi possível confirmar o envio. Confira a conexão e tente novamente. '+(error.code||'');
 }finally{lock(false)}
 };
 function checkout(id){
   const box=document.createElement('div');
   box.className='checkout31';
   const pay=document.createElement('a');
   pay.className='btn';
   pay.href='https://link.infinitepay.io/infinitysix/VC1D-aeKvYyeKQj-250,00';
   pay.target='_blank';
   pay.rel='noopener noreferrer';
   pay.textContent='Finalizar compra — R$ 250,00';
   const methods=document.createElement('p');
   methods.textContent='Cartão de crédito pela InfinitePay. Confira as condições de parcelamento antes de confirmar.';
   const note=document.createElement('p');
   note.className='aviso';
   note.textContent='Já pagou? Não pague novamente. A equipe confere o pagamento e libera o formulário em Meus pedidos. Volte com a mesma conta e toque em Atualizar situação.';
   const help=document.createElement('span');
   help.textContent='Prefere Pix ou precisa de ajuda?';
   const wa=$('wa').cloneNode(true);
   wa.removeAttribute('id');
   wa.href='https://wa.me/5524992941975?text='+encodeURIComponent('Olá, produção! Preciso de ajuda com o pedido '+id+'.');
   box.append(pay,methods,note,help,wa);
   return box;
 }
 const approvedLink=url=>/^https:\/\/docs\.google\.com\/forms\/d\/e\/[A-Za-z0-9_-]+\/viewform$/.test(url);
 const setup=location.hash.startsWith('#configurar=')?location.hash.slice(12):'';
 if(setup)history.replaceState(null,'','/');
 async function configure(){
 if(!isTeam()||!approvedLink(setup))return;
 const ref=F.doc(db,'config','briefing');
 try{
 if((await F.getDoc(ref)).exists()||!isTeam())return;
 if(confirm('Vincular este formulário da Infinity Six aos pedidos pagos? '+setup)){
 await F.setDoc(ref,{form:setup});
 session.append(' · Formulário vinculado');
 }
 }catch{session.append(' · Configure o briefing ao confirmar o primeiro pagamento.')}
 }
 let generation=0;
 async function loadMine(){
 const u=current,seq=++generation;if(!u)return;
 const root=$('mylist');root.textContent='Consultando…';
 try{
 const snapshot=await F.getDocs(F.query(F.collection(db,'envios'),F.where('uid','==',u.uid)));
 if(current!==u||generation!==seq)return;
 root.textContent=snapshot.empty?'Seus pedidos vão aparecer aqui após o envio das fotos.':'';
 for(const record of [...snapshot.docs].sort((a,b)=>b.data().hora.toMillis()-a.data().hora.toMillis())){
 if(current!==u||generation!==seq)return;
 const article=document.createElement('article'),h=document.createElement('h3'),status=document.createElement('b'),p=document.createElement('p');
 h.textContent=record.data().produto;p.textContent='Protocolo '+record.id+' · '+record.data().hora.toDate().toLocaleDateString('pt-BR');
 article.append(h,p,status);root.append(article);
 try{
 const release=await F.getDoc(F.doc(db,'liberacoes',record.id));
 if(current!==u||generation!==seq)return;
 if(!release.exists()){status.textContent='Aguardando confirmação de pagamento • R$ 250';article.append(checkout(record.id));continue}
 const url=release.data().form;if(!approvedLink(url))throw Error();
 status.textContent='Pagamento confirmado. Inclua o protocolo acima no primeiro campo do formulário.';
 const copy=document.createElement('button'),a=document.createElement('a');
 copy.className='pill';copy.textContent='Copiar protocolo';
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(record.id);copy.textContent='Protocolo copiado'}catch{copy.textContent=record.id}};
 a.className='btn';a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Preencher briefing ↗';article.append(copy,a);
 }catch{status.textContent='Não foi possível verificar o pagamento. Atualize a situação.'}
 }
 }catch{if(current===u&&generation===seq)root.textContent='Não foi possível listar os pedidos. Tente novamente.'}
 }
 $('reloadMine').onclick=loadMine;
 async function adminStatus(article,record){
 const status=document.createElement('strong'),approve=document.createElement('button'),ref=F.doc(db,'liberacoes',record.id);
 article.append(status);status.textContent='Consultando pagamento…';
 try{
 const release=await F.getDoc(ref);
 if(release.exists()){status.textContent='Pagamento confirmado • briefing liberado';return}
 status.textContent='Aguardando pagamento';approve.textContent='Confirmar pagamento e liberar briefing';approve.className='pill';article.append(approve);
 approve.onclick=async()=>{
 if(!isTeam()||!confirm('Você conferiu o recebimento de R$ 250 para '+record.data().produto+' ('+record.id+') na sua conta? Esta ação libera o briefing.'))return;
 approve.disabled=true;
 try{
 const cfgRef=F.doc(db,'config','briefing'),setting=await F.getDoc(cfgRef);
 let url=setting.data()?.form;
 if(!approvedLink(url)){
 url=prompt('Configuração inicial. Cole o link do participante do Google Forms da Infinity Six. Ele será salvo para os próximos pedidos.');
 if(!url){approve.disabled=false;return}
 url=url.trim().split('?')[0];if(!approvedLink(url)){status.textContent='Use o link completo do participante do Google Forms.';approve.disabled=false;return}
 }
 const batch=F.writeBatch(db);if(!setting.exists())batch.set(cfgRef,{form:url});
 batch.set(ref,{form:url,hora:F.serverTimestamp()});await batch.commit();
 status.textContent='Pagamento confirmado • briefing liberado';approve.hidden=true;loadMine();
 }catch{status.textContent='Não foi possível confirmar. Atualize os envios e confira.';approve.disabled=false}
 };
 }catch{status.textContent='Falha ao consultar o pagamento. Atualize os envios.'}
 }

 let last;
 async function loadOrders(fresh){
 if(!isTeam())return;
 if(fresh){clearAdmin();last=null}
 const ticket=revision,root=$('orders'),info=document.createElement('p');root.append(info);info.textContent='Consultando…';$('more').disabled=true;
 try{
 const q=[F.orderBy('hora','desc')];if(last)q.push(F.startAfter(last));
 const result=await F.getDocs(F.query(F.collection(db,'envios'),...q,F.limit(15)));
 if(ticket!==revision)return;
 info.textContent=result.empty?(fresh?'Ainda não há envios.':'Fim da lista.'):'';
 last=result.docs.at(-1);$('more').hidden=result.size<15;
 for(const record of result.docs){
 const d=record.data(),article=document.createElement('article'),title=document.createElement('h3'),meta=document.createElement('p'),open=document.createElement('button'),box=document.createElement('div');
 title.textContent=d.produto;meta.textContent=d.nome+' · '+d.email+' · '+d.hora.toDate().toLocaleString('pt-BR')+' · '+record.id;
 open.className='pill';open.textContent='Abrir fotos ('+d.total+')';box.className='downloads';
 article.append(title,meta,open,box);root.append(article);adminStatus(article,record);
 open.onclick=async()=>{
 open.disabled=true;box.textContent='Carregando…';
 try{
 const pics=await F.getDocs(F.collection(record.ref,'imagens'));
 if(ticket!==revision)return;
 box.replaceChildren();if(pics.size!==d.total)box.textContent='Envio incompleto.';
 pics.forEach(pic=>{
 const url=URL.createObjectURL(new Blob([pic.data().jpeg.toUint8Array()],{type:'image/jpeg'}));adminUrls.push(url);
 const a=document.createElement('a'),img=new Image();a.href=img.src=url;a.download=record.id+'-'+pic.id+'.jpg';img.alt='Foto do produto';a.append(img,'Baixar foto '+(Number(pic.id)+1));box.append(a);
 });
 open.hidden=true;
 }catch{box.textContent='Falha ao abrir fotos.';open.disabled=false}
 };
 }
 }catch{info.textContent='Falha na consulta. Confira a conexão e as regras do banco.'}finally{$('more').disabled=false}
 }
 $('refresh').onclick=()=>loadOrders(true);$('more').onclick=()=>loadOrders(false);
}
start().catch(()=>{session.textContent=feedback.textContent='Login indisponível. Atualize a página ou abra no navegador do aparelho.'});
