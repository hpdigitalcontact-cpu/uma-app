/* UMA Atelier : connexion, données et photos. Aucune donnée n'est dans cette page, tout vient de la base après connexion. */
(()=>{'use strict';
if(top!==self){top.location=self.location;return}
const C=window.UMA_CFG,$=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let fr=!/^(en|id)/.test(navigator.language||'fr');try{fr=(localStorage.umaLang||(fr?'fr':'en'))=='fr'}catch{}
const _=(f,e)=>fr?f:e;
/* session */
let ss=null;try{ss=JSON.parse(localStorage.umaS||'null')}catch{}
const keep=s=>{ss=s&&{a:s.access_token,r:s.refresh_token,x:Date.now()+(s.expires_in||3600)*1000};try{ss?localStorage.umaS=JSON.stringify(ss):localStorage.removeItem('umaS')}catch{}};
async function call(path,body,auth){const h={'Content-Type':'application/json',apikey:C.key};if(auth)h.Authorization='Bearer '+auth;let r;try{r=await fetch(C.url+path,{method:'POST',headers:h,body:JSON.stringify(body||{})})}catch{throw{code:'offline'}}
  const j=await r.json().catch(()=>null);if(!r.ok)throw{code:r.status==401?'expired':/not_allowed|not_member/.test(j?.message||'')||r.status==403?'invalid_argument':j?.error_code||j?.code||'error',status:r.status,msg:j?.message||j?.msg||j?.error_description||''};return j}
/* La session reste ouverte des mois. Un jeton de renouvellement ne sert qu'une fois : un seul onglet renouvelle, les autres reprennent son résultat.
   On ne déconnecte que si le serveur refuse vraiment la session, jamais pour une coupure ou une panne. */
const saved=()=>{try{return JSON.parse(localStorage.umaS||'null')}catch{return null}},dead=e=>[400,401,403].includes(e?.status);
const lock=f=>navigator.locks?navigator.locks.request('umaS',f):f();
let rf=null;const refresh=used=>rf||=lock(async()=>{const o=saved();if(o&&o.a!=used){ss=o;return}keep(await call('/auth/v1/token?grant_type=refresh_token',{refresh_token:ss.r}))}).finally(()=>rf=null);
const renew=used=>refresh(used).catch(e=>{if(dead(e))bye();throw e});
addEventListener('storage',e=>{if(e.key=='umaS'&&!e.newValue&&ss)bye()});
async function authed(path,args){if(!ss)throw{code:'expired'};if(ss.x-Date.now()<60000)await renew(ss.a);const used=ss.a;
  try{return await call(path,args,used)}catch(e){if(e.code!='expired')throw e;await renew(used);return call(path,args,ss.a)}}
const rpc=(fn,args)=>authed('/rest/v1/rpc/'+fn,args);
const bye=()=>{keep(null);location.replace(location.pathname)};
/* données : une copie en mémoire, mise à jour toutes les 8 secondes */
const st={},subs=[];let cur=null,busy=0,timer=0;
const snap=c=>({docs:Object.entries(st[c]||{}).map(([id,d])=>({id,exists:true,data:()=>structuredClone(d.d)})),metadata:{fromCache:false}});
const put=r=>{const c=st[r.c]??={},o=c[r.i];if(o&&o.v>=r.v)return false;if(r.x){if(!o)return false;delete c[r.i]}else c[r.i]={v:r.v,d:r.d};return true};
const fire=cs=>cs.forEach(c=>subs.filter(s=>s[0]==c).forEach(s=>s[1](snap(c))));
async function pull(){if(busy)return;busy=1;try{const r=await rpc('pull',{since:cur}),ch=new Set;for(const d of r.docs)if(put(d))ch.add(d.c);cur=r.at;fire(ch)}catch(e){if(e.status==403||e.code=='invalid_argument')bye()}finally{busy=0;clearTimeout(timer);timer=setTimeout(pull,document.hidden?60000:8000)}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cur)pull()});
const write=async(op,p,d)=>{const[c,i]=p.split('/');const r=await rpc('doc_write',{op,c,i,d:d||{}});if(put(r))fire([c])};
const db={doc:p=>({update:d=>write('update',p,d),set:d=>write('set',p,d),delete:()=>write('delete',p)}),collection:c=>({onSnapshot:f=>{subs.push([c,f]);setTimeout(()=>f(snap(c)),0)}})};
/* photos : petites d'abord, la grande seulement quand on l'ouvre */
const im=new Map,ask=new Set;let iq=0;const blank=i=>'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==#'+encodeURIComponent(i);
window.UMA_F=i=>{if(im.has(i))return im.get(i);if(!ask.has(i)){ask.add(i);clearTimeout(iq);iq=setTimeout(load,30)}return blank(i)};
async function load(){const a=[...ask].filter(i=>!im.has(i));for(let k=0;k<a.length;k+=40){const part=a.slice(k,k+40);try{const r=await rpc('files_get',{ids:part});for(const i of part){if(!r[i])continue;const u=URL.createObjectURL(await(await fetch(r[i])).blob());im.set(i,u);const b=blank(i);document.querySelectorAll('img').forEach(x=>{if(x.getAttribute('src')==b)x.src=u});document.querySelectorAll('image').forEach(x=>{if(x.getAttribute('href')==b)x.setAttribute('href',u)});document.querySelectorAll('[data-a=zoom]').forEach(x=>{if(x.dataset.i==b)x.dataset.i=u})}}catch{part.forEach(i=>ask.delete(i))}}}
window.UMA_BIG=async u=>{const i=u.includes('#')?decodeURIComponent(u.split('#')[1]):[...im].find(x=>x[1]==u)?.[0];if(!i)return u;const r=await rpc('files_get',{ids:[i],full_size:true});return r[i]||u};
const shrink=async(b,max,q)=>{const k=Math.min(1,max/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q).split(',')[1]};
const assets={upload:async f=>{const b=await createImageBitmap(f).catch(()=>{throw{message:_('Cette photo ne peut pas être lue. Essayez en JPG ou PNG.','This photo cannot be read. Try JPG or PNG.')}});const id=crypto.randomUUID();await rpc('file_put',{i:id,mime:'image/jpeg',small:await shrink(b,460,.82),big:await shrink(b,1800,.86)});return{id}}};
/* dictée du navigateur */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let dict=null;
if(SR){let on={},r=null;dict={onFinal:f=>on.f=f,onPartial:f=>on.p=f,onState:f=>on.s=f,stop:async()=>r?.stop(),start:async()=>{r=new SR;r.lang='fr-FR';r.continuous=true;r.interimResults=true;r.onresult=e=>{let p='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;e.results[i].isFinal?on.f?.({text:t}):p+=t}on.p?.({text:p})};r.onstart=()=>on.s?.({state:'listening'});r.onerror=e=>on.s?.({state:'idle',reason:e.error=='network'?'upstream_error':''});r.onend=()=>on.s?.({state:'idle'});r.start()}}}
/* assistant : actif dès que la clé est posée côté serveur */
window.UMA_AI=b=>authed('/functions/v1/ai',b);

/* écran de connexion */
const link=new URLSearchParams(location.hash.slice(1)),inv=link.get('code')&&{code:link.get('code'),email:link.get('email')||'',reset:link.get('reset')=='1'};if(inv){history.replaceState(null,'',location.pathname);keep(null)}
function gate(done){const L=$('gate');L.hidden=false;$('sp').classList.add('off');const paint=(err='')=>{document.documentElement.lang=_('fr','en');
    L.querySelector('.r').innerHTML=`<form><h1>${inv?_('Votre mot de passe','Your password'):_('Bienvenue','Welcome')}</h1>${inv?`<p>${_('Choisissez un mot de passe d’au moins 10 caractères. Il servira à chaque connexion.','Choose a password of at least 10 characters. You will use it each time you log in.')}</p>`:''}<label for="g-m">E-mail<input id="g-m" type="email" autocomplete="username" required ${inv?'readonly':''} value="${esc(inv?inv.email:'')}"></label><label for="g-p">${_('Mot de passe','Password')}<input id="g-p" type="password" autocomplete="${inv?'new':'current'}-password" required minlength="${inv?10:1}"></label><p class="er" role="alert">${esc(err)}</p><button>${inv?_('Enregistrer et entrer','Save and enter'):_('Se connecter','Log in')}</button>${inv?'':`<p class="sm">${_('Mot de passe oublié ? Demandez un nouveau lien à Hugo ou Rémi.','Forgot your password? Ask Hugo or Rémi for a new link.')}</p>`}<p class="sm"><button type="button" class="ln">${fr?'English':'Français'}</button></p></form>`;
    L.querySelector('.ln').onclick=()=>{const m=$('g-m').value;fr=!fr;try{localStorage.umaLang=fr?'fr':'en'}catch{}paint();$('g-m').value=m};
    L.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.submitter||L.querySelector('form>button'),email=$('g-m').value.trim().toLowerCase(),password=$('g-p').value;b.disabled=true;
      try{if(inv){if(inv.reset){if(!await call('/rest/v1/rpc/reset_password',{e:email,code:inv.code,pass:password}))throw{code:'link'}}else await call('/auth/v1/signup',{email,password,data:{code:inv.code}}).catch(x=>{throw x.code=='offline'||x.code=='weak_password'?x:{code:'link'}})}
        keep(await call('/auth/v1/token?grant_type=password',{email,password}));const me=await rpc('me');if(!me){keep(null);throw{code:'off'}}L.hidden=true;$('sp').classList.remove('off');done(me)}
      catch(x){paint(x.code=='offline'?_('Pas de connexion internet. Réessayez.','No internet connection. Please try again.'):x.code=='link'?_('Ce lien n’est plus valable. Demandez-en un nouveau.','This link is no longer valid. Ask for a new one.'):x.code=='weak_password'?_('Mot de passe trop simple. Choisissez-en un plus long.','Password too weak. Choose a longer one.'):x.code=='off'?_('Votre accès n’est pas actif. Contactez Hugo ou Rémi.','Your access is not active. Contact Hugo or Rémi.'):x.status==429?_('Trop d’essais. Attendez une minute.','Too many attempts. Wait one minute.'):_('E-mail ou mot de passe incorrect.','Wrong e-mail or password.'));$('g-m').value=email;$('g-p').focus()}};
    $(inv||$('g-m').value?'g-p':'g-m').focus()};paint()}
const ready=new Promise(async done=>{while(ss&&!inv)try{const me=await rpc('me');if(me)return done(me);keep(null)}catch(e){if(dead(e)){keep(null);break}$('wait').textContent=e.code=='offline'?_('Pas de connexion internet. Nouvel essai…','No internet connection. Trying again…'):_('Le serveur ne répond pas. Nouvel essai…','The server is not responding. Trying again…');await new Promise(r=>setTimeout(r,5000))}gate(done)}).then(async me=>{window.UMA_ME=me;await pull();return me});
window.UMA_READY=ready;window.UMA_AI_OK=ready.then(()=>window.UMA_AI({ping:1})).then(r=>!!r?.ok).catch(()=>false);
window.claude={use:async n=>{await ready;return n=='db'?db:n=='assets'?(window.UMA_ME.role=='logistics'?null:assets):n=='sample'?(await window.UMA_AI_OK?Object.assign(()=>{},{json:t=>window.UMA_AI({prompt:t})}):null):n=='dictation'?dict:null}};
document.addEventListener('submit',e=>{if(e.target.id=='ped')e.preventDefault()});

/* bas du menu : déconnexion, et accès de l'équipe pour Hugo et Rémi */
const RN={founder:['Accès complet','Full access'],assistant:['Assistante','Assistant'],factory:['Usine','Factory'],logistics:['Logistique','Logistics']};
window.UMA_OUT=()=>{const m=window.UMA_ME;return m?`<div class="me">${m.role=='founder'?'<button data-u="team">Accès de l’équipe</button>':`<span>${esc(m.name)}</span>`}<button data-u="out">${m.role=='factory'||m.role=='logistics'?'Log out':'Se déconnecter'}</button></div>`:''};
async function team(msg=''){const D=$('dlg'),t=await rpc('team');D.innerHTML=`<div class="tm"><h2>Accès de l’équipe</h2>${msg}${t.map(p=>`<div class="tr"><div><b>${esc(p.name)}</b><br><span class="mut sm">${esc(p.email)}, ${RN[p.role][0].toLowerCase()}</span></div><span class="tag ${!p.active?'r':p.joined?'g':'y'}">${!p.active?'Bloqué':p.joined?p.seen?'Vu le '+new Date(p.seen).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}):'Inscrit':'Pas encore venu'}</span><div class="row">${p.active?`<button class="lnk" data-u="link" data-e="${esc(p.email)}">${p.joined?'Nouveau mot de passe':'Créer son lien'}</button>`:''}${p.email==window.UMA_ME.email?'':`<button class="lnk" data-u="act" data-e="${esc(p.email)}" data-v="${p.active?0:1}">${p.active?'Bloquer':'Débloquer'}</button>`}</div></div>`).join('')}
  <form id="tn"><b>Ajouter une personne</b><div class="f3"><label>Nom<input name="nom" required></label><label>E-mail<input name="e" type="email" required></label><label>Accès<select name="r"><option value="factory">Usine</option><option value="logistics">Logistique</option><option value="assistant">Assistante</option></select></label></div><div class="row"><button class="b p">Créer son lien</button><button type="button" class="b" data-u="shut">Fermer</button></div></form></div>`;
  $('tn').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);share({e:f.get('e'),nom:f.get('nom'),r:f.get('r')})};if(!D.open)D.showModal()}
async function share(a){try{const r=await rpc('invite',a),u=location.origin+location.pathname+'#'+new URLSearchParams({code:r.code,email:r.email,...(r.joined?{reset:1}:{})});await team(`<div class="lk1"><p><b>Lien pour ${esc(r.email)}</b>, valable 7 jours et une seule fois. Envoyez-le par WhatsApp ou par mail, à cette personne seulement.</p><input readonly value="${esc(u)}" aria-label="Lien"><button class="b" data-u="copy">Copier le lien</button></div>`)}catch{await team('<p class="red">Le lien n’a pas pu être créé. Vérifiez l’e-mail.</p>')}}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-u]');if(!b)return;const{u,e:em,v}=b.dataset;if(u=='out'){call('/auth/v1/logout',{},ss?.a).catch(()=>{});setTimeout(bye,150)}else if(u=='team')team();else if(u=='shut')$('dlg').close();else if(u=='link')share({e:em});else if(u=='act'){await rpc('member_active',{e:em,ok:v=='1'}).catch(()=>{});team()}else if(u=='copy'){const i=b.previousElementSibling;i.select();await navigator.clipboard?.writeText(i.value).catch(()=>{});b.textContent='Lien copié'}});
})();
