(function(){
'use strict';
var CFG=window.HOLIX||{};
var $=function(s,r){return (r||document).querySelector(s)};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var reduce=!!CFG.respectReducedMotion&&window.matchMedia('(prefers-reduced-motion:reduce)').matches;
if(reduce)document.documentElement.classList.add('calm');
var fine=window.matchMedia('(hover:hover)').matches;

/* year + socials */
$$('.yr').forEach(function(e){e.textContent=new Date().getFullYear()});
var ICONS={
 instagram:'<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6"/>',
 x:'<path d="M4 4l16 16M20 4L4 20"/>',
 tiktok:'<path d="M14 4v10.2a3.6 3.6 0 1 1-3.6-3.6M14 4c.3 2.4 2 4 4.4 4.2"/>',
 youtube:'<rect x="3" y="6" width="18" height="12" rx="4"/><path d="M10.4 9.6v4.8l4.2-2.4z"/>',
 linkedin:'<rect x="4" y="9.5" width="3.4" height="10"/><circle cx="5.7" cy="5.6" r="1.8"/><path d="M10.5 19.5v-10h3.2v1.5c.8-1.2 2-1.8 3.4-1.8 2.6 0 3.9 1.7 3.9 4.6v5.7h-3.4v-5c0-1.4-.5-2.2-1.7-2.2-1.2 0-2 .9-2 2.3v4.9z"/>'
};
var names={instagram:'Instagram',x:'X',tiktok:'TikTok',youtube:'YouTube',linkedin:'LinkedIn'};
$$('.soc').forEach(function(box){
  Object.keys(ICONS).forEach(function(k){
    var url=(CFG.socials||{})[k],el=document.createElement(url?'a':'span');
    if(url){el.href=url;el.target='_blank';el.rel='noopener'}
    el.title=names[k]+' @sheisholix';el.setAttribute('aria-label',names[k]);
    el.innerHTML='<svg viewBox="0 0 24 24">'+ICONS[k]+'</svg>';
    box.appendChild(el);
  });
});

/* menu */
var menu=$('#menu'),burger=$('#burger');
function setMenu(o){menu.classList.toggle('open',o);burger.setAttribute('aria-expanded',o);menu.setAttribute('aria-hidden',!o);document.body.style.overflow=o?'hidden':''}
burger.addEventListener('click',function(){setMenu(!menu.classList.contains('open'))});
$$('a',menu).forEach(function(a){a.addEventListener('click',function(){setMenu(false)})});
document.addEventListener('keydown',function(e){if(e.key==='Escape'){setMenu(false);closeModal()}});

/* modal video */
var modal=$('#modal'),mv=$('#mvid');
var SRC={explainer:['media/explainer.mp4','media/explainer_poster.jpg',false],film:['media/film.mp4','media/film_poster.jpg',true]};
function openModal(k){var s=SRC[k]||SRC.explainer;if(mv.getAttribute('data-k')!==(k||'explainer')){mv.setAttribute('data-k',k||'explainer');mv.src=s[0];mv.poster=s[1]}mv.classList.toggle('land',s[2]);modal.classList.add('open');modal.setAttribute('aria-hidden','false');try{mv.currentTime=0;var p=mv.play();if(p&&p.catch)p.catch(function(){})}catch(e){}}
function closeModal(){modal.classList.remove('open');modal.setAttribute('aria-hidden','true');try{mv.pause()}catch(e){}}
['latest','screen','watch2'].forEach(function(id){$('#'+id).addEventListener('click',function(){openModal('explainer')})});
$('#film2').addEventListener('click',function(){openModal('film')});
$('#modal-x').addEventListener('click',closeModal);
modal.addEventListener('click',function(e){if(e.target===modal)closeModal()});

/* torn paper edge */
(function(){
  var svg=$('#tornsvg'),W=1600,H=300,seed=7;
  function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
  var N=170,top=[],bot=[],v=0,v2=0;
  for(var i=0;i<=N;i++){
    var x=W*i/N,base=205-(x/W)*150;               // diagonal rising to the right
    v+=(rnd()-.5)*22;v*=.82;v2+=(rnd()-.5)*16;v2*=.8;
    top.push([x,base+v]);bot.push([x,base+38+v2+Math.sin(i/6)*6]);
  }
  function pts(a){return a.map(function(p){return p[0].toFixed(1)+','+p[1].toFixed(1)}).join(' ')}
  var paper=pts(top)+' '+pts(bot.slice().reverse());
  var char=pts(bot)+' '+W+','+H+' 0,'+H;
  svg.innerHTML='<defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f2ec"/><stop offset=".5" stop-color="#d7d4cc"/><stop offset="1" stop-color="#eceae4"/></linearGradient><filter id="pf"><feTurbulence baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .22 0"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs>'
   +'<polygon points="'+char+'" fill="#2a2a2c"/>'
   +'<polygon points="'+paper+'" fill="url(#pg)"/>'
   +'<polygon points="'+paper+'" fill="#fff" filter="url(#pf)" opacity=".8"/>'
   +'<polyline points="'+pts(top)+'" fill="none" stroke="rgba(255,255,255,.9)" stroke-width="2"/>';
})();

/* split statement words */
$$('.words').forEach(function(p){
  var hl={'seen':1,'found':1,'connect':1,'connected':1,'talent':0};
  var txt=p.textContent.trim().split(/\s+/);
  p.innerHTML=txt.map(function(w){var c=w.toLowerCase().replace(/[^a-zé]/g,'');return '<span class="w'+(hl[c]?' hl':'')+'">'+w+'</span>'}).join(' ');
});

/* join: Google sign-in (Supabase Auth) -> /dashboard (profile setup happens there) */
var roleSel=$('#wlrole'),gbtn=$('#gbtn'),msg=$('#wlmsg'),step1=$('#wlstep1'),done=$('#wldone');
function say(t,c){msg.textContent=t;msg.className='msg '+(c||'')}
var sb=null;
try{if(!CFG.preview&&window.supabase&&CFG.supabaseUrl&&CFG.supabaseAnonKey)sb=window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}})}catch(e){}
function savePending(){try{if(roleSel&&roleSel.value)localStorage.setItem('holix_pending',JSON.stringify({role:roleSel.value}));else localStorage.removeItem('holix_pending')}catch(e){}}
var topPill=document.querySelector('.top-r .pill');
function showIn(session){
  var md=((session||{}).user||{}).user_metadata||{},first=(md.full_name||md.name||'').split(' ')[0],a=md.avatar_url||md.picture,av=$('#wlav');
  step1.hidden=true;done.hidden=false;
  $('#wlhi').textContent=first?('Welcome back, '+first+'.'):'Welcome back.';
  if(a&&av){av.src=a;av.hidden=false}
  if(topPill){topPill.textContent='Dashboard';topPill.setAttribute('href','/dashboard')}
}
function showOut(){
  done.hidden=true;step1.hidden=false;gbtn.disabled=false;
  if(topPill){topPill.textContent='Join Hólix';topPill.setAttribute('href','#join')}
}
gbtn.addEventListener('click',function(){
  say('');savePending();gbtn.disabled=true;
  if(CFG.preview){gbtn.disabled=false;return say('This is a preview. Sign-in works on the live site.','err')}
  if(!sb){gbtn.disabled=false;return say("Sign-in isn't set up yet. Please try again soon.",'err')}
  sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/dashboard',queryParams:{prompt:'select_account'}}})
   .then(function(r){if(r&&r.error){gbtn.disabled=false;say(r.error.message||'Could not start Google sign-in.','err')}});
});
$('#wlout').addEventListener('click',function(){if(sb)sb.auth.signOut();showOut()});
if(sb){
  var fromGoogle=location.search.indexOf('code=')>-1;
  sb.auth.getSession().then(function(r){var s=r.data&&r.data.session;if(s){if(fromGoogle){location.replace('/dashboard');return}showIn(s)}});
  sb.auth.onAuthStateChange(function(ev,s){if(ev==='SIGNED_IN'&&s&&fromGoogle)location.replace('/dashboard')});
}


/* discover: name search, featured members, trending highlights */
(function(){
  var box=$('#discover');if(!box)return;
  var db=window.supabase&&CFG.supabaseUrl&&CFG.supabaseAnonKey?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}):null;
  if(!db||CFG.preview){box.hidden=true;return}
  var COLS='username,name,avatar_url,role,sport,location';
  function safeAv(u){return /^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(u||'')||(u||'').indexOf(CFG.supabaseUrl+'/storage/v1/object/public/avatars/')===0}
  function mk(t,c,txt){var e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e}
  function avatar(p,cls,ph){var e;if(p.avatar_url&&safeAv(p.avatar_url)){e=mk('img',cls);e.src=p.avatar_url;e.alt='';e.loading='lazy';e.referrerPolicy='no-referrer'}else{e=mk('div',ph,(p.name||p.username||'H').trim().charAt(0).toUpperCase())}return e}
  function memberCard(p,feat){
    var a=mk('a','mc');a.href='/u/'+encodeURIComponent(p.username);
    a.appendChild(avatar(p,'','mav'));
    var d=mk('div');d.appendChild(mk('b','',p.name||p.username));
    var sub=[p.role,p.sport].filter(Boolean).join(' · ');if(sub)d.appendChild(mk('small','',sub));
    if(p.location)d.appendChild(mk('small','',p.location));
    a.appendChild(d);if(feat)a.appendChild(mk('span','fb','Featured'));return a;
  }
  function videoTile(v,feat){
    var p=v.profiles||{};var a=mk('a','vt');a.href='/watch?v='+encodeURIComponent(v.id);
    a.appendChild(mk('span','play'));
    if(feat)a.appendChild(mk('span','fb','Featured'));
    if(p.avatar_url&&safeAv(p.avatar_url)){var i=mk('img','vav');i.src=p.avatar_url;i.alt='';i.loading='lazy';i.referrerPolicy='no-referrer';a.appendChild(i)}
    a.appendChild(mk('b','',p.name||p.username||''));
    var n=v.like_count||0;a.appendChild(mk('small','',[p.sport,n+(n===1?' like':' likes')].filter(Boolean).join(' · ')));
    return a;
  }
  function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}return a}

  // featured members (paid adverts that are switched on and not expired)
  var featIds={};
  var pF=db.from('adverts').select('user_id,profiles('+COLS+',is_public)').eq('status','active').gt('ends_at',new Date().toISOString()).limit(20).then(function(r){
    var rows=(r.data||[]).filter(function(x){return x.profiles&&x.profiles.is_public!==false});
    rows.forEach(function(x){featIds[x.user_id]=1});
    if(!rows.length)return;
    var row=$('#featrow');shuffle(rows).forEach(function(x){row.appendChild(memberCard(x.profiles,true))});$('#feat').hidden=false;
  },function(){});
  // trending highlights (most liked, newest first; featured members go first)
  pF.then(function(){
    return db.from('videos').select('id,user_id,like_count,created_at,profiles('+COLS+')').order('like_count',{ascending:false}).order('created_at',{ascending:false}).limit(20).then(function(r){
      var rows=(r.data||[]).filter(function(v){return v.profiles});
      rows.sort(function(a,b){return (featIds[b.user_id]?1:0)-(featIds[a.user_id]?1:0)});
      rows=rows.slice(0,12);if(!rows.length)return;
      var row=$('#trendrow');rows.forEach(function(v){row.appendChild(videoTile(v,!!featIds[v.user_id]))});$('#trend').hidden=false;
    },function(){});
  });

  // search by name (everybody, free)
  var form=$('#srch'),q=$('#q'),res=$('#sres'),smsg=$('#smsg'),seq=0,tm=0;
  function run(){
    var raw=q.value.trim();res.innerHTML='';res.hidden=true;smsg.hidden=true;
    if(raw.length<2){return}
    var term=raw.replace(/[,()%*\\]/g,' ').replace(/_/g,'\\_').trim();if(!term)return;
    var my=++seq;
    db.from('profiles').select(COLS).eq('is_public',true).or('name.ilike.%'+term+'%,username.ilike.%'+term+'%').limit(24).then(function(r){
      if(my!==seq)return;
      if(r.error){smsg.textContent='Search is not available right now. Please try again soon.';smsg.hidden=false;return}
      var rows=r.data||[];
      if(!rows.length){smsg.textContent='No member found for "'+raw+'". Check the spelling or try fewer letters.';smsg.hidden=false;return}
      rows.forEach(function(p){res.appendChild(memberCard(p,false))});res.hidden=false;
    });
  }
  form.addEventListener('submit',function(e){e.preventDefault();clearTimeout(tm);run()});
  q.addEventListener('input',function(){clearTimeout(tm);tm=setTimeout(run,350)});
})();

/* rows: filter + peek sticker */
var rows=$$('.row'),peek=$('#peek'),peek2=$('#peek2'),wrap=$('#rows'),active=null;
var heads=['img/v_captain.png','img/v_sprint.png','img/v_swim.png','img/v_captain2.png'];
function setActive(r){
  if(active===r)return;
  if(active)active.classList.remove('on');
  active=r;
  if(!r){gsap.to([peek,peek2],{opacity:0,duration:.25});return}
  r.classList.add('on');
  var i=rows.indexOf(r);peek.src=heads[i%heads.length];
  var wr=wrap.getBoundingClientRect(),rr=r.getBoundingClientRect();
  var y=rr.top-wr.top+window.scrollY*0;                 // row top inside wrapper
  var ph=peek.getBoundingClientRect().height||190;
  var x1=Math.max(120,rr.width*0.36+((i%3)-1)*rr.width*.04),x2=x1+Math.min(120,rr.width*.14);
  gsap.set([peek,peek2],{opacity:1});
  gsap.to(peek,{x:x1,y:y-ph+46,rotation:(i%2?5:-5),duration:.5,ease:'back.out(1.6)',overwrite:true});
  gsap.to(peek2,{x:x2,y:y-52,rotation:i*20-30,duration:.6,ease:'back.out(2)',overwrite:true});
}
if(fine){
  rows.forEach(function(r){r.addEventListener('mouseenter',function(){setActive(r)})});
  wrap.addEventListener('mouseleave',function(){setActive(null)});
}
rows.forEach(function(r){r.addEventListener('click',function(){if(roleSel)roleSel.value=r.getAttribute('data-role')})});
$$('.chip').forEach(function(c){c.addEventListener('click',function(){
  $$('.chip').forEach(function(x){x.classList.remove('on')});c.classList.add('on');
  var g=c.getAttribute('data-f');setActive(null);
  rows.forEach(function(r){r.classList.toggle('hid',g!=='all'&&r.getAttribute('data-g')!==g)});
  if(window.ScrollTrigger)ScrollTrigger.refresh();
})});


/* intro loader: plays the logo film, then the logo expands open to reveal the site */
var loader=$('#loader'),lvid=$('#lvid'),opened=false,started=false;
function startSite(){if(started)return;started=true;document.body.classList.remove('loading');if(window.__intro)window.__intro.play();if(window.ScrollTrigger)ScrollTrigger.refresh()}
function reveal(){
  if(opened)return;opened=true;
  var t0=performance.now(),D=1500;
  lvid.style.transition='opacity .9s';
  setTimeout(function(){startSite()},350);
  (function step(now){
    var p=Math.min(1,(now-t0)/D),e=1-Math.pow(1-p,3.2);
    loader.style.setProperty('--r',(e*135)+'%');
    lvid.style.transform='scale('+(1+e*1.2)+')';lvid.style.opacity=String(1-Math.max(0,(p-.25)/.75));
    if(p<1)requestAnimationFrame(step);else{loader.classList.add('gone')}
  })(t0);
}
$('#skip').addEventListener('click',reveal);
lvid.addEventListener('ended',function(){setTimeout(reveal,250)});
var guard=setTimeout(function(){if(lvid.paused||lvid.readyState<3)reveal()},4000);
lvid.addEventListener('playing',function(){clearTimeout(guard)});
lvid.addEventListener('error',reveal);
var pr=lvid.play();if(pr&&pr.catch)pr.catch(function(){reveal()});
setTimeout(function(){if(!opened&&lvid.duration&&lvid.currentTime>lvid.duration-.2)reveal()},20000);

/* motion */
if(!window.gsap||reduce){$$('.words .w').forEach(function(w){w.classList.add('on')});window.__intro=null;return}
gsap.registerPlugin(ScrollTrigger);

/* intro */
var tl=gsap.timeline({paused:true,defaults:{ease:'power4.out'},onComplete:function(){$$('.ln').forEach(function(l){l.style.overflow='visible'})}});
tl.from('.top',{y:-60,opacity:0,duration:.8})
  .from('.ln>span',{yPercent:115,duration:1.1,stagger:.12},'-=.5')
  .from('.kick,.hero-sub',{y:24,opacity:0,duration:.8,stagger:.1},'-=.7')
  .from('.s-ball',{scale:0,rotation:-200,duration:1,ease:'back.out(1.8)'},'-=.6')
  .from('.st',{scale:0,rotation:function(i){return i%2?40:-40},duration:.9,stagger:.12,ease:'back.out(1.7)'},'-=.8')
  .from('.latest,.hero-soc,.down',{y:40,opacity:0,duration:.8,stagger:.1},'-=.6');

window.__intro=tl;if(started)tl.play();
/* hero parallax / spin */
gsap.to('.s-ball',{rotation:340,y:40,ease:'none',scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.6}});
gsap.to('.st-head',{y:-90,rotation:-4,ease:'none',scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.6}});
gsap.to('.st-basket',{y:120,rotation:40,ease:'none',scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.6}});
gsap.to('.st-braids',{y:-60,rotation:8,ease:'none',scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.6}});
gsap.to('.mega',{y:-60,ease:'none',scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.6}});

/* word-by-word reveal */
$$('.words').forEach(function(p){
  var ws=$$('.w',p);
  ScrollTrigger.create({trigger:p,start:'top 82%',end:'bottom 48%',scrub:true,onUpdate:function(s){
    var n=Math.round(s.progress*ws.length);ws.forEach(function(w,i){w.classList.toggle('on',i<n)});
  }});
});

/* titles + generic reveals */
$$('.title').forEach(function(t){
  gsap.from(t.children,{yPercent:60,opacity:0,duration:.9,stagger:.12,ease:'power4.out',scrollTrigger:{trigger:t,start:'top 85%'}});
});
gsap.from('.row',{y:50,opacity:0,duration:.7,stagger:.07,ease:'power3.out',scrollTrigger:{trigger:'#rows',start:'top 80%'}});
gsap.from('.hlist li',{y:40,opacity:0,duration:.7,stagger:.1,ease:'power3.out',scrollTrigger:{trigger:'.hlist',start:'top 82%'}});
gsap.from('.steps3 div',{y:40,opacity:0,duration:.7,stagger:.12,scrollTrigger:{trigger:'.steps3',start:'top 85%'}});
gsap.from('.form',{y:60,opacity:0,duration:.9,ease:'power3.out',scrollTrigger:{trigger:'.form',start:'top 88%'}});
gsap.from('.wl-head',{y:90,rotation:-20,duration:1,ease:'back.out(1.6)',scrollTrigger:{trigger:'.form',start:'top 80%'}});

/* media cluster */
$$('.cl').forEach(function(el,i){
  var dir=i%2?1:-1;
  gsap.from(el,{y:140,x:dir*80,rotation:dir*28,opacity:0,duration:1.1,ease:'back.out(1.4)',scrollTrigger:{trigger:'.cluster',start:'top 78%'}});
  gsap.to(el,{y:(i%2?-50:-80),ease:'none',scrollTrigger:{trigger:'.cluster',start:'top bottom',end:'bottom top',scrub:.8}});
});
gsap.from('.screen',{scale:.6,rotation:-20,opacity:0,duration:1,ease:'back.out(1.5)',scrollTrigger:{trigger:'.cluster',start:'top 80%'}});

/* torn edge drifts */
gsap.fromTo('#tornsvg',{xPercent:-3,rotation:-.6},{xPercent:3,rotation:.6,ease:'none',scrollTrigger:{trigger:'.torn',start:'top bottom',end:'bottom top',scrub:1}});

/* about: head slides down behind the headline */
gsap.fromTo('.a-head',{y:-30},{y:150,ease:'none',scrollTrigger:{trigger:'.about-stage',start:'top 70%',end:'bottom 10%',scrub:.8}});
gsap.fromTo('.a-ball',{y:-30,rotation:-40},{y:90,rotation:90,ease:'none',scrollTrigger:{trigger:'.about-stage',start:'top 80%',end:'bottom 10%',scrub:.8}});
gsap.from('.a-bubble',{scale:0,transformOrigin:'0 100%',duration:.6,ease:'back.out(2)',scrollTrigger:{trigger:'.about-stage',start:'top 70%'}});
gsap.from('.cloud',{scale:0,duration:.6,delay:.2,ease:'back.out(2)',scrollTrigger:{trigger:'.about-stage',start:'top 70%'}});
gsap.from('.badge',{scale:.6,opacity:0,rotation:-60,duration:1.2,ease:'power3.out',scrollTrigger:{trigger:'.badge',start:'top 88%'}});

/* touch devices: highlight the row nearest to centre */
if(!fine){
  rows.forEach(function(r){ScrollTrigger.create({trigger:r,start:'top 58%',end:'bottom 42%',onToggle:function(s){if(s.isActive)setActive(r);else if(active===r)setActive(null)}})});
}
})();
