'use strict';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const r2=n=>Math.round((n+Number.EPSILON)*100)/100;
const num=v=>{const n=parseFloat(String(v??'').replace(/[,\s]/g,''));return Number.isFinite(n)?n:null};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const normCode=c=>{c=String(c??'').trim();return /^0\d{12}$/.test(c)?c.slice(1):c}; // UPC-A and EAN-13 forms match
const METHODS=['Cash','Mobile money','Card','Credit'];

/* ---------- Android app ---------- */
// Inside the APK, MainActivity.java provides ShopNative. In a browser it does not exist.
const N=window.ShopNative,waiting={};let callNo=0;
const native=(m,...a)=>new Promise((ok,no)=>{const id=String(++callNo);waiting[id]={ok,no};N[m](id,...a)});
window.nativeDone=(id,good,v)=>{const w=waiting[id];delete waiting[id];if(w)good?w.ok(v):w.no(new Error(v))};
// Back button: close what is open. Returns false when there is nothing to close.
window.appBack=()=>{if(!$('#scan').hidden){closeScan();return true}for(const d of['#ask','#sheet'])if($(d).open){$(d).close();return true}if(tab!=='sell'){tab='sell';q='';render();return true}return false};

/* ---------- storage ---------- */
let db,products=[],sales=[],cfg={id:'cfg',shop:'My Shop',phone:'',currency:'UGX',footer:'Thank you for shopping with us',lastBackup:0,receipt:0,printer:'phone',paper:'58',nStock:true,nDaily:true,nRemind:true,nUpdate:true,nTime:'20:00',theme:'orange',mode:'auto'};
let notes=[];
let cart=[],tab='sell',range='today',filter='all',q='';
const openDB=()=>new Promise((ok,no)=>{const r=indexedDB.open('shop-till',1);
  r.onupgradeneeded=()=>{for(const s of['products','sales','meta'])r.result.createObjectStore(s,{keyPath:'id'})};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const all=s=>new Promise((ok,no)=>{const r=db.transaction(s).objectStore(s).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
// Everything passed here is saved together or not at all.
const write=fn=>new Promise((ok,no)=>{const t=db.transaction(['products','sales','meta'],'readwrite');
  t.oncomplete=()=>ok();t.onerror=t.onabort=()=>no(t.error||new Error('Not saved'));fn(s=>t.objectStore(s))});
async function load(){products=await all('products');sales=(await all('sales')).sort((a,b)=>b.at-a.at);const m=await all('meta');cfg={...cfg,...m.find(x=>x.id==='cfg')};notes=m.find(x=>x.id==='notes')?.list||[]}

const money=n=>cfg.currency+' '+r2(n).toLocaleString('en-US',{maximumFractionDigits:2});
const when=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const byId=id=>products.find(p=>p.id===id);
const byCode=c=>{c=normCode(c);return c&&products.find(p=>normCode(p.code)===c)};
// Messages must sit above an open window. Older phones lack popovers, so there the message moves into the window.
const toastEl=$('#toast'),canPop='popover'in HTMLElement.prototype;if(canPop)toastEl.popover='manual';
let tt;function toast(m){const t=toastEl;t.textContent=m;if(canPop){try{t.hidePopover();t.showPopover()}catch{}}else($('#ask[open]')||$('#sheet[open]')||document.body).append(t);t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),Math.max(2600,m.length*60))}
function confirmBox(title,text,yes){return new Promise(ok=>{const d=$('#ask');
  d.innerHTML=`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button value="no">Cancel</button><button class="main" value="yes">${esc(yes)}</button></div>`;
  let v=false;d.onclick=e=>{if(e.target.value){v=e.target.value==='yes';d.close()}};d.onclose=()=>ok(v);d.showModal()})}
function sheet(html){const d=$('#sheet');d.innerHTML=html;d.onclose=null;if(!d.open)d.showModal();d.scrollTop=0}
const closeSheet=()=>$('#sheet').close();

/* ---------- theme ---------- */
// name, main colour (white text must be readable on it), top bar colour
const THEMES={orange:['Orange','#cf3608','#14110f'],blue:['Blue','#1457d9','#0b2a66'],green:['Green','#0b7a45','#063d24'],purple:['Purple','#7a2fd0','#35105f'],pink:['Pink','#c2185b','#560a28'],teal:['Teal','#0b7285','#06363f']};
const MODES={auto:'Same as phone',light:'Light',dark:'Dark'},darkPhone=matchMedia('(prefers-color-scheme:dark)');
function applyTheme(){const [,hot,head]=THEMES[cfg.theme]||THEMES.orange,r=document.documentElement;
 r.style.setProperty('--hot',hot);r.style.setProperty('--head',head);r.dataset.mode=cfg.mode==='dark'||cfg.mode==='light'?cfg.mode:darkPhone.matches?'dark':'light';
 $('meta[name=theme-color]').content=head;N?.barColor?.(head);
 try{localStorage.setItem('look',JSON.stringify([cfg.theme,cfg.mode]))}catch{}}
darkPhone.addEventListener('change',applyTheme);
// The saved look is used at once, before the records have loaded.
try{const l=JSON.parse(localStorage.getItem('look'));if(l)[cfg.theme,cfg.mode]=l}catch{}
applyTheme();
async function setLook(change){cfg={...cfg,...change};applyTheme();
 document.querySelectorAll('[data-theme]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.theme===cfg.theme));
 document.querySelectorAll('[data-mode][data-a]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===cfg.mode));
 await write(s=>s('meta').put(cfg))}
const themePicker=()=>`<h2>Theme</h2><div class="themes">${Object.entries(THEMES).map(([k,[n,c,h]])=>`<button data-a="theme" data-theme="${k}" aria-pressed="${cfg.theme===k}"><i style="--c:${c};--h:${h}"></i>${n}</button>`).join('')}</div>
 <div class="chips">${Object.entries(MODES).map(([k,n])=>`<button data-a="mode" data-mode="${k}" aria-pressed="${cfg.mode===k}">${n}</button>`).join('')}</div>`;

/* ---------- cart ---------- */
const saveCart=()=>{try{localStorage.setItem('cart',JSON.stringify(cart))}catch{}};
const lines=()=>cart.map(l=>({...l,p:byId(l.id)})).filter(l=>l.p);
const cartTotal=()=>r2(lines().reduce((s,l)=>s+l.p.price*l.qty,0));
function addToCart(p){const l=cart.find(x=>x.id===p.id);if(l)l.qty=r2(l.qty+1);else cart.unshift({id:p.id,qty:1});saveCart()}

/* ---------- views ---------- */
const match=p=>{const s=q.trim().toLowerCase();return !s||p.name.toLowerCase().includes(s)||String(p.code||'').includes(s)};
const sorted=()=>[...products].sort((a,b)=>a.name.localeCompare(b.name));
const low=p=>p.stock<=(p.min??0);
const V={
sell(){const ls=lines();
 return `<button class="main wide scanbtn" data-a="scan-sell">Scan barcode</button>
 <div class="bar"><input id="q" type="search" placeholder="Search products by name" aria-label="Search products" value="${esc(q)}" autocomplete="off"></div><div id="hits">${hits()}</div>
 ${ls.length?`<h2>Current sale</h2>${ls.map(l=>`<div class="row"><div><b>${esc(l.p.name)}</b><small>${money(l.p.price)} each</small>${l.qty>l.p.stock?`<br><small class="bad">Only ${l.p.stock} in stock</small>`:''}</div>
 <div><div class="qty"><button data-a="dec" data-id="${l.id}" aria-label="One less">&minus;</button><input data-qty="${l.id}" inputmode="decimal" value="${l.qty}" aria-label="Quantity"><button data-a="inc" data-id="${l.id}" aria-label="One more">+</button></div><div class="num">${money(l.p.price*l.qty)}</div></div></div>`).join('')}
 <div class="total"><span>Total</span><strong id="total">${money(cartTotal())}</strong></div>
 <button class="main wide" data-a="pay">Take payment</button><div class="acts"><button data-a="clear" class="danger">Clear sale</button></div>`
 :`<div class="empty">${products.length?'Scan or search for an item to start a sale.':'No products yet. Scan your first item and you can add it on the spot.'}</div>`}`},
products(){const list=sorted().filter(match);
 return `<div class="bar"><button class="main" style="flex:1" data-a="new">Add product</button><button style="flex:1" data-a="scan-product">Scan</button></div>
 <div class="bar"><input id="q" type="search" placeholder="Search name or barcode" aria-label="Search products" value="${esc(q)}" autocomplete="off"></div><div id="plist">${plist(list)}</div>`},
sales(){const owed=sales.filter(s=>!s.voided&&s.method==='Credit'&&!s.paidAt);
 const list=(filter==='owed'?owed:sales);
 return `<div class="chips"><button data-f="all" aria-pressed="${filter==='all'}">All sales</button><button data-f="owed" aria-pressed="${filter==='owed'}">Unpaid credit (${owed.length})</button></div>
 ${filter==='owed'&&owed.length?`<div class="total"><span>Customers owe you</span><strong>${money(owed.reduce((a,s)=>a+s.total,0))}</strong></div>`:''}
 ${list.slice(0,300).map(s=>`<button class="row" data-a="receipt" data-id="${s.id}"><span><b>${s.customer?esc(s.customer):esc(s.items.map(i=>i.name).join(', ')).slice(0,80)}</b><small>#${s.no}, ${when(s.at)}, ${esc(s.method)}</small>${s.voided?'<br><small class="bad">Cancelled</small>':s.method==='Credit'?(s.paidAt?'<br><small class="good">Paid</small>':'<br><small class="bad">Not paid</small>'):''}</span><span class="num">${money(s.total)}</span></button>`).join('')||`<div class="empty">${filter==='owed'?'Nobody owes you money.':'Completed sales will appear here.'}</div>`}
 ${list.length>300?'<p class="mute">Showing the latest 300. Export from Settings to see them all.</p>':''}`},
reports(){
 const d=new Date();d.setHours(0,0,0,0);const back=n=>{const x=new Date(d);x.setDate(x.getDate()-n);return x.getTime()};
 const from={today:back(0),week:back(6),month:back(29),all:0}[range];
 const ss=sales.filter(s=>!s.voided&&s.at>=from),rev=ss.reduce((a,s)=>a+s.total,0);
 let cost=0,uncosted=0,uncRev=0;const top={},pay={},days={};
 for(const s of ss){pay[s.method]=(pay[s.method]||0)+s.total;const k=dayKey(s.at);days[k]=(days[k]||0)+s.total;
  for(const i of s.items){if(i.cost==null){uncosted++;uncRev+=i.price*i.qty}else cost+=i.cost*i.qty;const t=top[i.id]??={name:i.name,qty:0,amt:0};t.qty+=i.qty;t.amt+=i.price*i.qty}}
 const tops=Object.values(top).sort((a,b)=>b.amt-a.amt).slice(0,10),lows=sorted().filter(low);
 const dk=Object.keys(days).sort().slice(-30),mx=Math.max(...Object.values(days),1);
 return `<div class="chips">${[['today','Today'],['week','7 days'],['month','30 days'],['all','All']].map(([k,l])=>`<button data-r="${k}" aria-pressed="${range===k}">${l}</button>`).join('')}</div>
 <div class="hero">Total sales<strong>${money(rev)}</strong>${ss.length} ${ss.length===1?'sale':'sales'}</div>
 <div class="facts"><div><small>Profit</small><b>${money(rev-uncRev-cost)}</b></div><div><small>Average sale</small><b>${money(ss.length?rev/ss.length:0)}</b></div>
 ${METHODS.filter(m=>pay[m]).map(m=>`<div><small>${m==='Credit'?'Sold on credit':m}</small><b>${money(pay[m])}</b></div>`).join('')}
 <div><small>Stock value at selling price</small><b>${money(products.reduce((a,p)=>a+Math.max(0,p.stock)*p.price,0))}</b></div></div>
 ${uncosted?`<p class="bad">Profit leaves out ${uncosted} sold ${uncosted===1?'line':'lines'} with no buying price. Add buying prices in Products.</p>`:''}
 ${dk.length>1?`<h2>Sales by day</h2>${dk.map(k=>`<div class="day"><span>${new Date(k+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'})}</span><span><i style="width:${days[k]/mx*100}%"></i></span><span class="num">${r2(days[k]).toLocaleString('en-US')}</span></div>`).join('')}`:''}
 <h2>Best sellers</h2>${tops.map(t=>`<div class="row"><span><b>${esc(t.name)}</b><small>${r2(t.qty)} sold</small></span><span class="num">${money(t.amt)}</span></div>`).join('')||'<p class="mute">No sales in this period.</p>'}
 <h2>Low stock</h2>${lows.map(p=>`<button class="row" data-a="edit" data-id="${p.id}"><b>${esc(p.name)}</b><span class="num bad">${p.stock} left</span></button>`).join('')||'<p class="mute">Nothing is running low.</p>'}`}
};
function hits(){if(!q.trim())return '';const h=sorted().filter(match).slice(0,8);
 return h.map(p=>`<button class="row" data-a="add" data-id="${p.id}"><span><b>${esc(p.name)}</b><small>${p.stock} in stock</small></span><span class="num">${money(p.price)}</span></button>`).join('')||'<p class="mute">No product matches.</p>'}
function plist(l){return l.slice(0,200).map(p=>`<button class="row" data-a="edit" data-id="${p.id}"><span><b>${esc(p.name)}</b><small class="${low(p)?'bad':''}">${p.stock} in stock${low(p)?', low':''}</small></span><span class="num">${money(p.price)}</span></button>`).join('')+(l.length>200?'<p class="mute">Showing the first 200. Search to find others.</p>':'')||`<div class="empty">${products.length?'No product matches.':'No products yet. Add one, or scan its barcode.'}</div>`}
function render(){syncNative();badge();$('#shop').textContent=cfg.shop;$('#view').innerHTML=V[tab]();
 document.querySelectorAll('nav button').forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'))}

/* ---------- notifications ---------- */
const NOTIFY=['nStock','nDaily','nRemind','nUpdate'];
const saveNotes=()=>write(s=>s('meta').put({id:'notes',list:notes})).catch(()=>{});
function badge(){const n=notes.filter(x=>!x.read).length,u=$('#unread');u.hidden=!n;u.textContent=n>99?'99+':n;$('#bell').setAttribute('aria-label',n?`Notifications, ${n} unread`:'Notifications')}
function addNotes(l){notes=[...l.map(x=>({...x,read:false})),...notes].slice(0,50);badge();saveNotes()}
// A steady number per product, so a second warning replaces the first one on the phone.
const noteNo=id=>{let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))%1e8;return 1000+h};
function stockNotes(before,after){if(!cfg.nStock)return;const l=[];
 for(const p of after){const was=before.find(x=>x.id===p.id).stock,min=p.min??0;
  const gone=was>0&&p.stock<=0;if(!gone&&!(was>min&&p.stock<=min))continue;
  const title=gone?`${p.name} is finished`:`${p.name} is running low`,text=gone?'Nothing left in stock. Tap to add new stock.':`Only ${p.stock} left in stock.`,target='product:'+p.id;
  l.push({title,text,target,at:Date.now()});N?.notify('stock',noteNo(p.id),title,text,target)}
 if(l.length)addNotes(l)}
let synced='';
function syncNative(){if(!N)return;const k=dayKey(Date.now()),t=sales.filter(s=>!s.voided&&dayKey(s.at)===k),o=sales.filter(s=>!s.voided&&s.method==='Credit'&&!s.paidAt),sum=l=>money(l.reduce((a,s)=>a+s.total,0));
 const j=JSON.stringify({day:k,count:t.length,total:sum(t),owedCount:o.length,owed:sum(o),lastBackup:cfg.lastBackup,hasSales:sales.length>0,daily:cfg.nDaily,remind:cfg.nRemind,update:cfg.nUpdate,time:cfg.nTime});
 if(j!==synced){synced=j;N.sync(j)}}
function openTarget(t){if(!t)return;if(!$('#scan').hidden)closeScan();for(const d of['#ask','#sheet'])if($(d).open)$(d).close();q='';
 if(t==='update')return N?.openUpdate();
 if(t.startsWith('product:')){tab='products';render();const p=byId(t.slice(8));return p?productForm(p):toast('That product was deleted')}
 if(t==='reports'){tab='reports';range='today'}if(t==='owed'){tab='sales';filter='owed'}render();if(t==='backup')settings()}
// Runs at start and whenever the app comes back: collect what arrived while it was closed.
window.nativeWake=()=>{if(!N||!db)return;syncNative();try{const l=JSON.parse(N.takeInbox());if(l.length)addNotes(l.reverse())}catch{}openTarget(N.takeOpen())};
function bell(){sheet(`<h2>Notifications</h2>${N&&N.notifyState()==='off'?'<p class="bad">Pop-up notifications are off for this phone.</p><div class="acts" style="margin-bottom:12px"><button class="main" data-a="notifyon">Turn on</button></div>':''}
 ${notes.map((n,i)=>`<button class="row${n.read?'':' new'}" data-a="opennote" data-i="${i}"><span><b>${esc(n.title)}</b><small>${esc(n.text)}<br>${when(n.at)}</small></span></button>`).join('')||'<div class="empty">Nothing yet. Low stock and reminders will show here.</div>'}
 <div class="acts"><button data-a="close">Close</button>${notes.length?'<button class="danger" data-a="clearnotes">Clear all</button>':''}</div>`);
 if(notes.some(n=>!n.read)){notes=notes.map(n=>({...n,read:true}));badge();saveNotes()}}
async function notifyOn(){if(await native('askNotify')==='on'){toast('Notifications are on');return true}
 if(await confirmBox('Notifications are blocked','Turn them on for Shop Till in your phone settings.','Open settings'))N.notifySettings();return false}

/* ---------- sheets ---------- */
let afterSave=null;
function productForm(p={},then=null){afterSave=then;const e=!!p.id;
 sheet(`<h2>${e?'Edit product':'Add product'}</h2><form id="pf" data-id="${esc(p.id||'')}">
 <label>Product name<input name="name" required value="${esc(p.name)}" autocomplete="off"></label>
 <div class="bar" style="align-items:end"><label style="flex:1;margin:0">Barcode (optional)<input name="code" value="${esc(p.code)}" autocomplete="off"></label><button type="button" data-a="scan-field">Scan</button></div>
 <div class="two"><label>Selling price<input name="price" required inputmode="decimal" value="${p.price??''}"></label><label>Buying price<input name="cost" inputmode="decimal" value="${p.cost??''}"></label>
 <label>In stock<input name="stock" inputmode="decimal" value="${p.stock??''}" placeholder="0"></label><label>Warn me at<input name="min" inputmode="decimal" value="${p.min??5}"></label></div>
 ${e?'<label>New stock received (adds to stock)<input name="recv" inputmode="decimal" placeholder="0"></label>':''}
 <p class="bad" id="err" role="alert"></p><button class="main wide">Save product</button>
 <div class="acts"><button type="button" data-a="close">Cancel</button>${e?`<button type="button" class="danger" data-a="del" data-id="${p.id}">Delete</button>`:''}</div></form>`)}
async function saveProduct(f){const v=Object.fromEntries(new FormData(f)),err=m=>$('#err').textContent=m;
 const name=v.name.trim(),code=normCode(v.code),price=num(v.price),cost=v.cost.trim()?num(v.cost):null;
 if(!name)return err('Enter a product name.');if(price===null||price<0)return err('Enter a valid selling price.');
 if(v.cost.trim()&&(cost===null||cost<0))return err('Enter a valid buying price, or leave it empty.');
 const dup=byCode(code);if(dup&&dup.id!==f.dataset.id)return err(`That barcode already belongs to ${dup.name}.`);
 const p={id:f.dataset.id||uid(),name,code,price,cost,stock:r2((num(v.stock)??0)+(num(v.recv)??0)),min:num(v.min)??0};
 await write(s=>s('products').put(p));products=products.filter(x=>x.id!==p.id).concat(p);
 closeSheet();const t=afterSave;afterSave=null;t?.(p);render();toast('Product saved')}
function payForm(){const t=cartTotal();
 sheet(`<h2>Take payment</h2><form id="pay"><div class="total" style="padding-top:0"><span>To pay</span><strong id="due">${money(t)}</strong></div>
 <label>Payment method<select name="method">${METHODS.map(m=>`<option>${m}</option>`)}</select></label>
 <div class="two"><label>Discount<input name="disc" inputmode="decimal" placeholder="0"></label><label id="recvL">Cash received<input name="recv" inputmode="decimal" placeholder="Exact"></label></div>
 <label>Customer name <span id="custN">(optional)</span><input name="customer" autocomplete="off"></label>
 <div class="total" id="chg" hidden><span>Change</span><strong></strong></div><p class="bad" id="err" role="alert"></p>
 <button class="main wide">Complete sale</button><div class="acts"><button type="button" data-a="close">Back</button></div></form>`)}
function payCalc(){const f=$('#pay'),t=cartTotal(),disc=num(f.disc.value)??0,due=r2(t-disc),cash=f.method.value==='Cash',rc=cash?num(f.recv.value):null;
 $('#due').textContent=money(due);$('#recvL').hidden=!cash;$('#custN').textContent=f.method.value==='Credit'?'(required)':'(optional)';
 $('#chg').hidden=!(rc!==null&&rc>=due);$('#chg strong').textContent=money((rc??0)-due);return{t,disc,due,rc}}
let busy=false;
async function complete(f){if(busy)return;const {t,disc,due,rc}=payCalc(),err=m=>$('#err').textContent=m,method=f.method.value,customer=f.customer.value.trim();
 if(disc<0||disc>t)return err('The discount cannot be more than the total.');
 if(rc!==null&&rc<due)return err(`The cash received is ${money(due-rc)} short.`);
 if(method==='Credit'&&!customer)return err('Enter who is buying on credit.');
 busy=true;try{
 const ls=lines(),no=cfg.receipt+1;
 const s={id:uid(),no,at:Date.now(),items:ls.map(l=>({id:l.id,name:l.p.name,qty:l.qty,price:l.p.price,cost:l.p.cost??null})),subtotal:t,discount:disc,total:due,method,customer,received:rc,change:rc===null?0:r2(rc-due),voided:false,paidAt:null};
 const ups=ls.map(l=>({...l.p,stock:r2(l.p.stock-l.qty)})),nc={...cfg,receipt:no};
 await write(st=>{st('sales').put(s);ups.forEach(p=>st('products').put(p));st('meta').put(nc)});
 const old=products;cfg=nc;sales.unshift(s);products=products.map(p=>ups.find(u=>u.id===p.id)||p);cart=[];saveCart();q='';render();receipt(s);stockNotes(old,ups)
 }catch(e){err('The sale was not saved: '+(e?.message||'storage error')+'. Try again.')}finally{busy=false}}
function receipt(s){sheet(`<h2>${s.voided?'Cancelled sale':'Receipt'} #${s.no}</h2><b>${esc(cfg.shop)}</b>${cfg.phone?`<br><small>${esc(cfg.phone)}</small>`:''}<br><small>${new Date(s.at).toLocaleString('en-GB')}</small>${s.customer?`<br><small>Customer: ${esc(s.customer)}</small>`:''}
 <div class="rc">${s.items.map(i=>`<div class="line"><span>${esc(i.name)}<br><small>${i.qty} × ${money(i.price)}</small></span><span class="num">${money(i.qty*i.price)}</span></div>`).join('')}</div>
 <div class="rc">${s.discount?`<div class="line"><span>Discount</span><span class="num">${money(-s.discount)}</span></div>`:''}<div class="total" style="padding:4px 0"><span>Total</span><strong>${money(s.total)}</strong></div>
 <div class="line"><span>${esc(s.method)}${s.method==='Credit'?(s.paidAt?', paid':', not paid'):''}</span><span>${s.received!=null?money(s.received):''}</span></div>${s.change?`<div class="line"><span>Change</span><b>${money(s.change)}</b></div>`:''}</div>
 <div class="acts"><button class="main" data-a="close">Done</button><button data-a="print" data-id="${s.id}">Print receipt</button><button data-a="share" data-id="${s.id}">Share receipt</button>
 ${!s.voided&&s.method==='Credit'&&!s.paidAt?`<button data-a="paid" data-id="${s.id}">Mark as paid</button>`:''}${!s.voided?`<button class="danger" data-a="void" data-id="${s.id}">Cancel sale</button>`:''}</div>`)}
const receiptText=s=>[cfg.shop,cfg.phone,`Receipt #${s.no}  ${new Date(s.at).toLocaleString('en-GB')}`,'',...s.items.map(i=>`${i.name}\n  ${i.qty} x ${money(i.price)} = ${money(i.qty*i.price)}`),'',s.discount?`Discount: ${money(s.discount)}`:null,`TOTAL: ${money(s.total)}`,`Paid by: ${s.method}`,s.method==='Credit'&&!s.paidAt?'NOT YET PAID':null,s.change?`Change: ${money(s.change)}`:null,'',cfg.footer].filter(x=>x!==null&&x!==undefined).join('\n');
function settings(){sheet(`${themePicker()}<h2 style="margin-top:20px">Settings</h2><form id="sf"><label>Shop name<input name="shop" value="${esc(cfg.shop)}"></label><div class="two"><label>Phone<input name="phone" type="tel" value="${esc(cfg.phone)}"></label><label>Currency<input name="currency" value="${esc(cfg.currency)}"></label></div>
 <label>Message on receipts<input name="footer" value="${esc(cfg.footer)}"></label>
 <div class="two"><label>Receipt printer<select name="printer"><option value="phone">Phone print screen</option><option value="bt"${cfg.printer==='bt'?' selected':''}>Bluetooth printer</option></select></label><label>Paper width<select name="paper"><option value="58">58 mm</option><option value="80"${paper()===80?' selected':''}>80 mm</option></select></label></div>${N?`<h2>Notifications</h2><label class="check"><input type="checkbox" name="nStock"${cfg.nStock?' checked':''}>When a product is running low</label><label class="check"><input type="checkbox" name="nDaily"${cfg.nDaily?' checked':''}>Daily sales total</label><label class="check"><input type="checkbox" name="nRemind"${cfg.nRemind?' checked':''}>Monday reminders: unpaid credit and backup</label><label class="check"><input type="checkbox" name="nUpdate"${cfg.nUpdate?' checked':''}>When a new version is ready</label><label style="margin-top:8px">Time for the daily total<input type="time" name="nTime" value="${esc(cfg.nTime)}" required></label>`:''}<button class="main wide">Save settings</button></form>
 <div class="acts">${N?`<button data-a="pickprinter">${cfg.btName?'Printer: '+esc(cfg.btName):'Choose Bluetooth printer'}</button>`:''}<button data-a="testprint">Print a test receipt</button></div>
 <h2 style="margin-top:28px">Backup</h2><p class="mute">Everything is stored only on this phone. If the phone is lost or its browser data is cleared, a backup is the only way to get it back. Last backup: ${cfg.lastBackup?when(cfg.lastBackup):'never'}.</p>
 <div class="acts"><button data-a="backup">Save backup</button><button data-a="restore">Restore backup</button><button data-a="csv">Export sales (CSV)</button><button data-a="close">Close</button></div><input type="file" id="rf" accept=".json,application/json" hidden>`)}
async function giveFile(name,type,text){if(N)return !!await native('saveFile',name,type,text);const f=new File([text],name,{type});
 if(navigator.canShare?.({files:[f]})&&/Android|iPhone|iPad/i.test(navigator.userAgent)){try{await navigator.share({files:[f]});return true}catch(e){if(e.name==='AbortError')return false}}
 const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9e3);return true}
async function restore(file){let d;try{d=JSON.parse(await file.text())}catch{return toast('That file is not a backup')}
 const okN=n=>typeof n==='number'&&Number.isFinite(n),id=x=>typeof x==='string'&&/^[\w-]+$/.test(x);
 if(d?.app!=='shop-till'||!Array.isArray(d.products)||!Array.isArray(d.sales)||!d.products.every(p=>id(p.id)&&typeof p.name==='string'&&okN(p.price)&&okN(p.stock))||!d.sales.every(s=>id(s.id)&&okN(s.at)&&okN(s.no)&&okN(s.total)&&Array.isArray(s.items)&&s.items.every(i=>okN(i.qty)&&okN(i.price))))return toast('That file is not a valid backup');
 if(!await confirmBox('Replace everything?',`This backup has ${d.products.length} products and ${d.sales.length} sales. It will replace what is on this phone now.`,'Replace'))return;
 await write(s=>{s('products').clear();s('sales').clear();d.products.forEach(p=>s('products').put(p));d.sales.forEach(x=>s('sales').put(x));s('meta').put({...cfg,...d.cfg,id:'cfg'})});
 await load();applyTheme();cart=[];saveCart();closeSheet();render();toast('Backup restored')}
const cell=v=>{let s=String(v??'');if(typeof v!=='number'&&/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
const csv=()=>'\ufeff'+[['Receipt','Date','Time','Product','Qty','Price','Line total','Sale discount','Sale total','Payment','Customer','Status'],...sales.flatMap(s=>s.items.map((i,n)=>[s.no,dayKey(s.at),new Date(s.at).toTimeString().slice(0,5),i.name,i.qty,i.price,r2(i.qty*i.price),n?'':s.discount,n?'':s.total,s.method,s.customer,s.voided?'Cancelled':s.method==='Credit'&&!s.paidAt?'Unpaid':'Paid']))].map(r=>r.map(cell).join(',')).join('\r\n');

/* ---------- printing ---------- */
const paper=()=>Number(cfg.paper)===80?80:58;
const amt=n=>r2(n).toLocaleString('en-US',{maximumFractionDigits:2});
// Phone print screen: any printer the phone already knows, on receipt-width paper.
function printPhone(s){const el=$('#print'),w=paper();
 el.style.width=w+'mm';
 el.innerHTML=`<h3>${esc(cfg.shop)}</h3>${cfg.phone?`<p>${esc(cfg.phone)}</p>`:''}<p>Receipt #${s.no}<br>${new Date(s.at).toLocaleString('en-GB')}</p>${s.customer?`<p>Customer: ${esc(s.customer)}</p>`:''}${s.voided?'<h3>CANCELLED</h3>':''}<hr>
 ${s.items.map(i=>`<div>${esc(i.name)}</div><div class="line"><span>${i.qty} x ${amt(i.price)}</span><span>${amt(i.qty*i.price)}</span></div>`).join('')}<hr>
 ${s.discount?`<div class="line"><span>Discount</span><span>-${amt(s.discount)}</span></div>`:''}<div class="line big"><span>TOTAL</span><span>${money(s.total)}</span></div>
 <div class="line"><span>${esc(s.method)}</span><span>${s.received!=null?amt(s.received):s.method==='Credit'?(s.paidAt?'Paid':'NOT PAID'):''}</span></div>${s.change?`<div class="line"><span>Change</span><span>${amt(s.change)}</span></div>`:''}<hr><p>${esc(cfg.footer)}</p>`;
 const h=Math.ceil(el.offsetHeight*25.4/96)+4;
 $('#pagesize').textContent=`@page{size:${w}mm ${Math.max(h,w+1)}mm;margin:0}`;
 N?N.printPage(w,Math.max(h,w+1)):window.print()}
// Bluetooth printer: plain ESC/POS text, the language nearly all small receipt printers use.
function escpos(s){const W=paper()===80?48:32,out=[];
 const plain=t=>String(t).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—]/g,'-').replace(/[^\x20-\x7e]/g,'?');
 const cmd=(...b)=>out.push(...b),raw=t=>{for(const c of t)out.push(c.charCodeAt(0));out.push(10)};
 const wrap=(t,w=W)=>{let l='';for(let x of plain(t).split(/\s+/).filter(Boolean)){while(x.length>w){if(l){raw(l);l=''}raw(x.slice(0,w));x=x.slice(w)}if(l&&l.length+1+x.length>w){raw(l);l=x}else l=l?l+' '+x:x}if(l)raw(l)};
 const pair=(a,b)=>{a=plain(a);b=plain(b);if(a.length+b.length+1>W){wrap(a);raw(b.padStart(W))}else raw(a+' '.repeat(W-a.length-b.length)+b)};
 const rule=()=>raw('-'.repeat(W));
 cmd(27,64,27,97,1,27,69,1,29,33,1);wrap(cfg.shop);cmd(29,33,0,27,69,0);if(cfg.phone)wrap(cfg.phone);
 raw('Receipt #'+s.no);raw(plain(new Date(s.at).toLocaleString('en-GB')));if(s.customer)wrap('Customer: '+s.customer);if(s.voided)raw('*** CANCELLED ***');
 cmd(27,97,0);rule();for(const i of s.items){wrap(i.name);pair(`  ${i.qty} x ${amt(i.price)}`,amt(i.qty*i.price))}rule();
 if(s.discount)pair('Discount','-'+amt(s.discount));cmd(27,69,1,29,33,1);pair('TOTAL',money(s.total));cmd(29,33,0,27,69,0);
 pair(s.method,s.received!=null?amt(s.received):s.method==='Credit'?(s.paidAt?'Paid':'NOT PAID'):'');if(s.change)pair('Change',amt(s.change));
 rule();cmd(27,97,1);wrap(cfg.footer);cmd(27,97,0,10,10,10,10);return new Uint8Array(out)}
const BT=['000018f0-0000-1000-8000-00805f9b34fb','0000ff00-0000-1000-8000-00805f9b34fb','0000ffe0-0000-1000-8000-00805f9b34fb','0000fee7-0000-1000-8000-00805f9b34fb','0000ae30-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455','e7810a71-73ae-499d-8c15-faa9aef0c3f2','6e400001-b5a3-f393-e0a9-e50e24dcca9e'];
let btDev=null,btChar=null,printing=false;
async function btConnect(){if(btChar&&btDev?.gatt.connected)return btChar;btChar=null;
 btDev??=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:BT});
 try{const g=await btDev.gatt.connect();
  for(const sv of await g.getPrimaryServices())for(const c of await sv.getCharacteristics())if(c.properties.write||c.properties.writeWithoutResponse)return btChar=c;
  throw 0}catch{try{btDev.gatt.disconnect()}catch{}btDev=null;throw new Error('Could not connect to that printer. Check it is on and nearby. If it keeps failing, choose Phone print screen in Settings.')}}
const ask=(title,html)=>new Promise(ok=>{const d=$('#ask');d.innerHTML=`<h2>${esc(title)}</h2>${html}<div class="acts"><button value="">Cancel</button></div>`;let v=null;
 d.onclick=e=>{const b=e.target.closest('button');if(b){v=b.value||null;d.close()}};d.onclose=()=>ok(v);d.showModal()});
async function choosePrinter(){const list=JSON.parse(await native('printers'));
 if(!list.length)throw new Error('No paired printer found. Pair the printer in your phone\'s Bluetooth settings first, then come back.');
 const a=await ask('Choose your printer',list.map(d=>`<button class="row" value="${esc(d.address)}"><b>${esc(d.name)}</b></button>`).join(''));if(!a)return false;
 cfg={...cfg,btAddr:a,btName:list.find(d=>d.address===a).name};await write(s=>s('meta').put(cfg));return true}
async function printNative(s){if(!cfg.btAddr&&!await choosePrinter())return;
 toast('Printing…');await native('printBytes',cfg.btAddr,btoa(String.fromCharCode(...escpos(s))));toast('Sent to printer')}
async function printBT(s){if(N)return printNative(s);if(!navigator.bluetooth)throw new Error('This browser cannot use Bluetooth printers. Choose Phone print screen in Settings.');
 const c=await btConnect(),d=escpos(s);let size=180;toast('Printing…');
 for(let i=0;i<d.length;){const part=d.slice(i,i+size);
  try{if(c.properties.write)await c.writeValueWithResponse(part);else{await c.writeValueWithoutResponse(part);await new Promise(r=>setTimeout(r,30))}i+=part.length}
  catch(e){if(size>20&&btDev?.gatt.connected)size=20;else{btChar=null;throw new Error('The printer stopped responding. Check paper and power, then print again.')}}}
 toast('Sent to printer')}
async function printReceipt(s){if(printing)return;printing=true;
 try{if(cfg.printer==='bt')await printBT(s);else printPhone(s)}catch(e){if(e?.name!=='NotFoundError')toast(e?.message||'Could not print')}finally{printing=false}}

/* ---------- scanner ---------- */
let stream=null,scanCb=null,timer=0,detector=null,zx=null,prev='',last='',lastSeen=0,session=0,actx=null;
const canvas=document.createElement('canvas');
function beep(ok){navigator.vibrate?.(ok?60:[60,60,60]);try{const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=ok?1250:350;g.gain.value=.15;o.connect(g).connect(actx.destination);o.start();o.stop(actx.currentTime+.12)}catch{}}
async function makeReader(){if(detector||zx)return;
 try{if('BarcodeDetector'in window){const have=await BarcodeDetector.getSupportedFormats(),want=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','qr_code'].filter(f=>have.includes(f));if(want.includes('ean_13')){detector=new BarcodeDetector({formats:want});return}}}catch{}
 const Z=window.ZXing,F=Z.BarcodeFormat;zx=new Z.MultiFormatReader();
 zx.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS,[F.EAN_13,F.EAN_8,F.UPC_A,F.UPC_E,F.CODE_128,F.CODE_39,F.ITF,F.QR_CODE]],[Z.DecodeHintType.TRY_HARDER,true]]))}
async function decode(){
 if(detector){try{return (await detector.detect(canvas))[0]?.rawValue}catch{detector=null;zx=null;delete window.BarcodeDetector;await makeReader()}}
 try{const Z=window.ZXing;return zx.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)))).getText()}catch{return null}}
async function openScan(cb){scanCb=cb;const me=++session;prev=last='';$('#unknown').innerHTML='';$('#scanmsg').textContent='Starting the camera…';$('#torch').hidden=true;
 // A modal dialog sits above everything, so hide it while the camera is open.
 const d=$('#sheet');$('#scan').dataset.back=d.open?'1':'';if(d.open)d.close();
 $('#scan').hidden=false;
 try{actx??=new(window.AudioContext||window.webkitAudioContext)();actx.resume()}catch{}
 try{if(!navigator.mediaDevices?.getUserMedia)throw{name:'Insecure'};
  await makeReader();
  const st=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
  if(me!==session){st.getTracks().forEach(t=>t.stop());return}
  stream=st;const v=$('#cam');v.srcObject=st;await v.play();
  const tr=st.getVideoTracks()[0],cap=tr.getCapabilities?.()||{};$('#torch').hidden=!cap.torch;
  if(cap.focusMode?.includes('continuous'))tr.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
  $('#scanmsg').textContent='Point the camera at a barcode';loop(me)
 }catch(e){if(me!==session)return;$('#scanmsg').textContent=e.name==='NotAllowedError'?'Camera access is blocked. Allow the camera for this app in your browser or phone settings, or type the barcode below.':e.name==='NotFoundError'?'No camera found. Type the barcode below.':'The camera could not start. Type the barcode below.'}}
async function loop(me){if(me!==session)return;const v=$('#cam');
 if(v.readyState>=2&&v.videoWidth){const w=v.videoWidth,h=v.videoHeight,cw=v.clientWidth,ch=v.clientHeight,k=Math.max(cw/w,ch/h);
  // Read the part of the picture around the on-screen frame.
  const sw=Math.min(w,cw/k),sh=Math.min(h,ch*.4/k),sx=(w-sw)/2,sy=Math.max(0,(h-ch/k)/2+ch*.21/k);
  const z=Math.min(1,1000/sw);canvas.width=sw*z;canvas.height=sh*z;canvas.getContext('2d',{willReadFrequently:true}).drawImage(v,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
  const c=await decode();if(me!==session)return;const now=Date.now();
  if(c){if(c===last&&now-lastSeen<1500)lastSeen=now;else if(c===prev){last=c;lastSeen=now;prev='';got(c)}else prev=c}}
 if(me===session)timer=setTimeout(()=>loop(me),90)}
function got(c){const s=$('#scan');s.classList.add('hit');setTimeout(()=>s.classList.remove('hit'),350);scanCb?.(normCode(c))}
function closeScan(){session++;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;$('#cam').srcObject=null;$('#scan').hidden=true;scanCb=null;if($('#scan').dataset.back){$('#scan').dataset.back='';$('#sheet').showModal()}}
function scanSell(){openScan(c=>{const p=byCode(c);$('#unknown').innerHTML='';
 if(p){addToCart(p);beep(true);const l=cart.find(x=>x.id===p.id);$('#scanmsg').textContent=`${p.name} × ${l.qty}. Total ${money(cartTotal())}`;render()}
 else{beep(false);$('#scanmsg').textContent=`${c} is not in your products yet`;const b=document.createElement('button');b.textContent='Add this product';b.onclick=()=>{closeScan();productForm({code:c},p=>{addToCart(p)})};$('#unknown').append(b)}})}

/* ---------- events ---------- */
const A={
 theme(e){return setLook({theme:e.dataset.theme})},mode(e){return setLook({mode:e.dataset.mode})},
 bell,async notifyon(){if(await notifyOn())bell()},opennote(e){openTarget(notes[e.dataset.i].target)},
 clearnotes(){notes=[];badge();saveNotes();bell()},
 settings,close:closeSheet,'scan-sell':scanSell,'scan-close':closeScan,pay:payForm,
 'scan-product'(){openScan(c=>{beep(true);closeScan();const p=byCode(c);productForm(p||{code:c})})},
 'scan-field'(){openScan(c=>{beep(true);closeScan();$('#pf').code.value=c})},
 async torch(e){const t=stream?.getVideoTracks()[0];e.on=!e.on;try{await t.applyConstraints({advanced:[{torch:e.on}]})}catch{}},
 add(e){const p=byId(e.dataset.id);addToCart(p);q='';render();toast(p.name+' added')},
 inc(e){cart.find(l=>l.id===e.dataset.id).qty++;saveCart();render()},
 dec(e){const l=cart.find(l=>l.id===e.dataset.id);l.qty=r2(l.qty-1);if(l.qty<=0)cart=cart.filter(x=>x!==l);saveCart();render()},
 async clear(){if(await confirmBox('Clear this sale?','All items will be removed from the current sale.','Clear')){cart=[];saveCart();render()}},
 new(){productForm()},edit(e){productForm(byId(e.dataset.id))},
 async del(e){const p=byId(e.dataset.id);if(!await confirmBox('Delete product?',`${p.name} will be removed. Past sales stay in your records.`,'Delete'))return;await write(s=>s('products').delete(p.id));products=products.filter(x=>x!==p);cart=cart.filter(l=>l.id!==p.id);saveCart();closeSheet();render()},
 receipt(e){receipt(sales.find(s=>s.id===e.dataset.id))},
 async share(e){const text=receiptText(sales.find(s=>s.id===e.dataset.id));try{if(N)N.share(text);else if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);toast('Receipt copied')}}catch(x){if(x.name!=='AbortError')toast('Could not share the receipt')}},
 print(e){return printReceipt(sales.find(s=>s.id===e.dataset.id))},
 async pickprinter(){if(await choosePrinter()){cfg={...cfg,printer:'bt'};await write(s=>s('meta').put(cfg));settings();toast('Printer chosen')}},
 testprint(){const f=new FormData($('#sf'));cfg={...cfg,printer:f.get('printer'),paper:f.get('paper')};write(s=>s('meta').put(cfg)).catch(oops);
  return printReceipt({no:0,at:Date.now(),items:[{name:'Test item',qty:2,price:1500}],discount:0,total:3000,method:'Cash',received:5000,change:2000})},
 async paid(e){const i=sales.findIndex(s=>s.id===e.dataset.id),n={...sales[i],paidAt:Date.now()};await write(s=>s('sales').put(n));sales[i]=n;render();receipt(n);toast('Marked as paid')},
 async void(e){const i=sales.findIndex(s=>s.id===e.dataset.id),o=sales[i];if(o.voided||!await confirmBox('Cancel this sale?','The items go back into stock and the sale leaves your reports.','Cancel sale'))return;
  const n={...o,voided:true},ups=products.filter(p=>o.items.some(x=>x.id===p.id)).map(p=>({...p,stock:r2(p.stock+o.items.filter(x=>x.id===p.id).reduce((a,x)=>a+x.qty,0))}));
  await write(s=>{s('sales').put(n);ups.forEach(p=>s('products').put(p))});sales[i]=n;products=products.map(p=>ups.find(u=>u.id===p.id)||p);render();receipt(n)},
 async backup(){const ok=await giveFile(`shop-backup-${dayKey(Date.now())}.json`,'application/json',JSON.stringify({app:'shop-till',v:1,at:Date.now(),cfg,products,sales}));if(ok){cfg={...cfg,lastBackup:Date.now()};await write(s=>s('meta').put(cfg));settings()}},
 restore(){$('#rf').click()},
 csv(){giveFile(`sales-${dayKey(Date.now())}.csv`,'text/csv',csv())}
};
const oops=e=>toast(e?.message||'That did not work. Try again.');
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.tab){tab=b.dataset.tab;q='';render();scrollTo(0,0)}else if(b.dataset.r){range=b.dataset.r;render()}else if(b.dataset.f){filter=b.dataset.f;render()}
 else if(A[b.dataset.a])Promise.resolve(A[b.dataset.a](b)).catch(oops)});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target;
 if(f.id==='pf')saveProduct(f).catch(oops);if(f.id==='pay')complete(f);
 if(f.id==='sf'){const fd=new FormData(f);if(N)for(const n of NOTIFY)fd.delete(n),cfg={...cfg,[n]:f[n].checked};cfg={...cfg,...Object.fromEntries(fd)};cfg.shop=cfg.shop.trim()||'My Shop';cfg.currency=cfg.currency.trim()||'UGX';write(s=>s('meta').put(cfg)).then(()=>{closeSheet();render();toast('Settings saved')}).catch(oops)}
 if(f.id==='manual'){const c=$('#mcode').value.trim();if(c){$('#mcode').value='';got(c)}}});
document.addEventListener('input',e=>{if(e.target.id==='q'){q=e.target.value;if(tab==='sell')$('#hits').innerHTML=hits();else $('#plist').innerHTML=plist(sorted().filter(match))}if(e.target.form?.id==='pay')payCalc()});
document.addEventListener('change',e=>{const id=e.target.dataset?.qty;if(id){const n=num(e.target.value),l=cart.find(x=>x.id===id);if(n!==null&&n>0)l.qty=r2(n);else if(n===0)cart=cart.filter(x=>x!==l);saveCart();render()}
 if(e.target.id==='rf'&&e.target.files[0])restore(e.target.files[0]).catch(oops)});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(!$('#scan').hidden)closeScan()}else window.nativeWake()});

(async()=>{try{db=await openDB();await load();applyTheme();try{cart=(JSON.parse(localStorage.getItem('cart'))||[]).filter(l=>byId(l.id))}catch{}render();navigator.storage?.persist?.();
  if(N){nativeWake();if(N.notifyState()==='off'&&!cfg.askedNotify){cfg={...cfg,askedNotify:true};await write(s=>s('meta').put(cfg));
   if(await confirmBox('Turn on notifications?','Shop Till can tell you when stock is low, what you sold each day, and who still owes you.','Turn on'))await notifyOn()}}}
 catch(e){$('#view').innerHTML='<p class="bad">This browser is not letting the app store data. Turn off private browsing and open it again.</p>'}
 if(!N&&'serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})})();
