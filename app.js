(function(){
"use strict";
var $=function(id){return document.getElementById(id)};
var v=$('v'),ov=$('ov'),stage=$('stage'),tl=$('tl');
var SVG='http://www.w3.org/2000/svg';
var CATS=['شخصية','حركة','صورة وخلفية','صوت','موسيقى ومؤثرات','نص وترجمة','توقيت','فكرة','تاني'];
var KIND={frame:T('على الصورة'),moment:T('على اللحظة'),range:T('على فترة'),line:T('على سطر'),scene:T('على مشهد')};
var STATUS={open:T('لسه'),done:T('اتعدلت'),wontdo:T('سيبناها')};
var COLOR={open:'#ff5c5c',done:'#3ddc97',wontdo:'#a3abd0'};
var versions=[],cur=null,script=null,notes=[],approvals={},db=null,dbState='loading';
var tool=null,draft=null,from=null,selected=null,filter='all',lastLine=null,drawing=null;
var base=[],added=[],removed={},sizes={},usage=null,opened=false,localSrc={},hist=[],fut=[],busy=false,info={},saved_info={},openEp=null;
function plain(n){var o={};for(var k in n)if(k!=='id')o[k]=n[k];return o}

function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function btn(text,cls,fn){var b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b}
function fmt(s,d){s=Math.max(0,s||0);var m=Math.floor(s/60),x=s-m*60;return m+':'+(x<10?'0':'')+(d===0?Math.floor(x):x.toFixed(1))}
function dur(){return (script&&script.duration)||v.duration||1}
function sceneAt(t){if(!script)return null;var r=script.scenes[0]||null;script.scenes.forEach(function(s){if(s.t!=null&&t>=s.t)r=s});return r}
function sceneById(id){return script?script.scenes.filter(function(s){return s.id===id})[0]:null}
function lineById(id){var r=null;if(script)script.scenes.forEach(function(s){s.lines.forEach(function(l){if(l.id===id)r=l})});return r}
function toast(msg){var t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(function(){t.hidden=true},1800)}
function banner(msg){$('banner').textContent=msg||'';$('banner').hidden=!msg}
function mine(){return notes.filter(function(n){return cur&&n.episode===cur.episode})}
/* where a note sits on the draft being shown: its own second, or for a fixed draft-4 note its second on draft 5 */
function tOf(n){return cur?n.t:null}
function verLabel(id){var x=versions.filter(function(y){return y.id===id})[0];return x?x.label:''}
function nextLabel(){return T('نسخة ')+(versionsOf(cur.episode).length+1)}
function t2Of(n){return n.t2==null?null:tOf(n)+(n.t2-n.t)}
function seek(t){if(v.readyState)v.currentTime=Math.min(Math.max(0,t),dur()-0.02);else v.dataset.pending=t;setTimeout(tick,30)}

/* ---------- drawing ---------- */
function shapeNode(s,cls,st){
  var g=document.createElementNS(SVG,'g');
  function add(tag,attrs){[['#141829',11],[cls==='draft'?'#ffd25e':COLOR[st]||COLOR.open,cls==='sel'?8:6]].forEach(function(p){
    var n=document.createElementNS(SVG,tag);for(var k in attrs)n.setAttribute(k,attrs[k]);
    n.setAttribute('fill','none');n.setAttribute('stroke',p[0]);n.setAttribute('stroke-width',p[1]);n.setAttribute('stroke-linecap','round');n.setAttribute('stroke-linejoin','round');
    if(cls==='dim')n.setAttribute('opacity','0.8');g.appendChild(n)})}
  if(s.k==='rect')add('rect',{x:s.x,y:s.y,width:s.w,height:s.h,rx:6});
  else if(s.k==='circle')add('ellipse',{cx:s.x+s.w/2,cy:s.y+s.h/2,rx:s.w/2,ry:s.h/2});
  else if(s.k==='arrow'){var a=Math.atan2(s.y2-s.y1,s.x2-s.x1),L=28;
    add('path',{d:'M'+s.x1+' '+s.y1+'L'+s.x2+' '+s.y2+'M'+(s.x2-L*Math.cos(a-0.5))+' '+(s.y2-L*Math.sin(a-0.5))+'L'+s.x2+' '+s.y2+'L'+(s.x2-L*Math.cos(a+0.5))+' '+(s.y2-L*Math.sin(a+0.5))})}
  else if(s.k==='pen'&&s.p&&s.p.length>3){var d='M'+s.p[0]+' '+s.p[1];for(var i=2;i<s.p.length;i+=2)d+='L'+s.p[i]+' '+s.p[i+1];add('path',{d:d})}
  return g}
function paintOverlay(){
  while(ov.firstChild)ov.removeChild(ov.firstChild);
  var t=v.currentTime||0;
  if(draft){draft.shapes.forEach(function(s){ov.appendChild(shapeNode(s,'draft'))})}
  else mine().forEach(function(n){
    var a=tOf(n);if(!n.shapes||!n.shapes.length||a==null)return;
    var isSel=selected===n.id;
    if(n.kind==='range'?t>=a-0.1&&t<=t2Of(n):t>=a-0.3&&t<=a+1)n.shapes.forEach(function(s){ov.appendChild(shapeNode(s,isSel?'sel':'dim',n.status))})});
  if(drawing)ov.appendChild(shapeNode(drawing,'draft'))}
function pt(e){var r=ov.getBoundingClientRect();return [Math.round(Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*1280),Math.round(Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))*720)]}
var anchor=null;
ov.addEventListener('pointerdown',function(e){
  if(!tool){v.paused?play():v.pause();return}
  e.preventDefault();ov.setPointerCapture(e.pointerId);v.pause();anchor=pt(e);
  drawing=tool==='pen'?{k:'pen',p:[anchor[0],anchor[1]]}:tool==='arrow'?{k:'arrow',x1:anchor[0],y1:anchor[1],x2:anchor[0],y2:anchor[1]}:{k:tool,x:anchor[0],y:anchor[1],w:0,h:0}});
ov.addEventListener('pointermove',function(e){
  if(!drawing)return;var p=pt(e);
  if(drawing.k==='pen'){var n=drawing.p.length;if(Math.abs(p[0]-drawing.p[n-2])+Math.abs(p[1]-drawing.p[n-1])>6&&n<600)drawing.p.push(p[0],p[1])}
  else if(drawing.k==='arrow'){drawing.x2=p[0];drawing.y2=p[1]}
  else{drawing.x=Math.min(anchor[0],p[0]);drawing.y=Math.min(anchor[1],p[1]);drawing.w=Math.abs(p[0]-anchor[0]);drawing.h=Math.abs(p[1]-anchor[1])}
  paintOverlay()});
function endDraw(){
  if(!drawing)return;var s=drawing;drawing=null;
  var tiny=s.k==='pen'?s.p.length<6:s.k==='arrow'?Math.abs(s.x2-s.x1)+Math.abs(s.y2-s.y1)<20:s.w+s.h<20;
  if(tiny){ /* a tap: mark the spot with a small circle */
    if(s.k==='pen')s={k:'circle',x:s.p[0]-45,y:s.p[1]-45,w:90,h:90};
    else if(s.k==='arrow')s={k:'arrow',x1:s.x1-90,y1:s.y1-90,x2:s.x1,y2:s.y1};
    else s={k:s.k,x:s.x-45,y:s.y-45,w:90,h:90}}
  if(!draft)openComposer({kind:'frame',t:v.currentTime});
  if(!draft){paintOverlay();return}
  if(draft.shapes.length<12){draft.shapes.push(s);draft.redo=[]}
  if(draft.kind==='moment')draft.kind='frame';
  $('c-undo').hidden=false;paintOverlay();syncUndo()}
ov.addEventListener('pointerup',endDraw);
ov.addEventListener('pointercancel',function(){drawing=null;paintOverlay()});
function setTool(t){tool=t;stage.classList.toggle('drawing',!!t);
  document.querySelectorAll('[data-tool]').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.tool===t))});
  if(t){v.pause();toast(T('ارسم على الصورة بصباعك أو بالماوس'))}}
document.querySelectorAll('[data-tool]').forEach(function(b){b.addEventListener('click',function(){setTool(tool===b.dataset.tool?null:b.dataset.tool)})});

/* ---------- notes at the current second ---------- */
var hereKey=null;
function verNotes(){return mine().filter(function(n){return tOf(n)!=null}).sort(function(a,b){return tOf(a)-tOf(b)})}
function isHere(n,t){
  var a=tOf(n),wide=n.kind==='range'||n.kind==='line'||n.kind==='scene';
  return wide?t>=a-0.3&&t<=(n.t2!=null?t2Of(n):a)+0.3:t>=a-1&&t<=a+1.5}
/* before and after of a note that was handled */
function resultCard(n,withNote){
  var c=el('div','res '+n.status),x=el('div','txt');
  if(withNote){x.appendChild(el('b',null,(n.status==='done'?'✓ ':'')+STATUS[n.status]+(n.status==='done'&&verLabel(n.fixedIn)?T(' في ')+verLabel(n.fixedIn):'')+'  ('+fmt(tOf(n)!=null?tOf(n):n.t)+')'));
    if(n.text){var q=el('div','q',n.text.length>90?n.text.slice(0,90)+'…':n.text);q.title=n.text;x.appendChild(q)}}
  function line(cls,k,text){if(!text)return;var d=el('div',cls);d.appendChild(el('span','k',k));var v_=el('span',null,text);v_.dir='auto';d.appendChild(v_);x.appendChild(d)}
  line('bf',n.status==='wontdo'?T('الاقتراح:'):T('قبل:'),n.before);line('af',n.status==='wontdo'?T('القرار:'):n.before?T('بعد:'):T('اللي حصل:'),n.after);
  c.appendChild(x);
  [[n.shotBefore,T('قبل التعديل'),n.version],[n.shot,T('بعد التعديل'),n.fixedIn]].forEach(function(p){
    if(!p[0])return;var f=el('figure'),img=el('img');img.src=p[0];img.alt=p[1];f.appendChild(img);f.appendChild(el('figcaption',null,p[1]+(verLabel(p[2])?' ('+verLabel(p[2])+')':'')));
    f.addEventListener('click',function(){f.classList.toggle('big')});c.appendChild(f)});
  return c}
function paintHere(){
  var t=v.currentTime||0,list=cur&&!draft?verNotes().filter(function(n){return isHere(n,t)}):[];
  var full=v.paused;
  var key=(full?'p':'r')+list.map(function(n){return n.id+':'+n.updated+':'+n.status+':'+(n.after||'')}).join('|');
  if(key===hereKey)return;hereKey=key;
  var box=$('here');box.textContent='';
  list.forEach(function(n){
    var text=n.text||(n.audio?T('🎤 نوت صوتية'):T('رسمة من غير كلام'));
    function edit(){v.pause();selected=n.id;if(n.version===cur.id&&(n.kind==='frame'||n.kind==='moment'))seek(n.t);openComposer(n);renderNotes()}
    if(full&&n.status!=='open'&&(n.before||n.after||n.shot)){
      var c=resultCard(n,true);if(n.version===cur.id)c.querySelector('.txt').appendChild(btn(T('✎ لسه محتاجة تعديل'),'',edit));box.appendChild(c);return}
    var label=n.status==='open'?T('✎ لسه ')+fmt(tOf(n))+': '+text+T(' · هتتعدل في ')+nextLabel():(n.status==='done'?'✓ ':'')+STATUS[n.status]+' '+fmt(tOf(n))+': '+text;
    var b=btn(label,n.status,n.status==='open'?edit:function(){v.pause();seek(tOf(n))});
    b.title=text;box.appendChild(b)})}
function jumpNote(dir){
  if(!cur)return;var t=v.currentTime||0,times=verNotes().map(tOf);
  if(dir<0)times.reverse();
  var x=times.filter(function(a){return dir>0?a>t+0.2:a<t-0.7})[0];
  if(x==null){toast(dir>0?T('مفيش نوت بعد كده'):T('مفيش نوت قبل كده'));return}
  v.pause();seek(x+0.01)}

/* ---------- composer ---------- */
function openComposer(o){
  if(!cur)return;v.pause();
  var sc=o.scene?sceneById(o.scene):sceneAt(o.t||0);
  draft={id:o.id||null,kind:o.kind,t:Math.round((o.t||0)*100)/100,t2:o.t2!=null?Math.round(o.t2*100)/100:null,scene:sc?sc.id:null,line:o.line||null,
    cat:o.cat||'تاني',pri:o.pri||'must',text:o.text||'',shapes:(o.shapes||[]).slice(),audio:o.audio||null,episode:cur.episode,version:o.version||cur.id};
  $('c-text').value=draft.text;$('c-err').hidden=true;renderComposer();paintOverlay();drawTimeline();
  if(o.kind!=='frame'){setTimeout(function(){$('c-text').focus()},30)}}
function composerTitle(){
  var d=draft;
  if(d.kind==='range')return T('نوت من ')+fmt(d.t)+T(' لـ ')+fmt(d.t2);
  if(d.kind==='line'){var l=lineById(d.line);return T('نوت على سطر ')+(l?l.who+T(' عند '):'')+fmt(d.t)}
  if(d.kind==='scene'){var s=sceneById(d.scene);return T('نوت على مشهد: ')+(s?s.name:'')}
  return T('نوت على ')+fmt(d.t)}
function renderComposer(){
  syncUndo();var open=!!draft;$('composer').hidden=!open;$('controls').hidden=open;$('desk').classList.toggle('composing',open);['b-note','b-from','b-to','here'].forEach(function(i){$(i).hidden=open});$('b-voice').hidden=open||!mic;hereKey=null;paintHere();
  if(!open)return;
  $('c-title').textContent=composerTitle();
  var ok=draft.scene&&approvals[cur.episode+'_'+draft.scene];
  $('c-warn').hidden=!ok;$('c-warn').textContent=ok?T('المشهد ده متعلّم تمام. لو حفظت النوت هيتفتح تاني.'):'';
  var cats=$('c-cats');cats.textContent='';
  CATS.forEach(function(c){var b=btn(T(c),'',function(){draft.cat=c;renderComposer()});b.setAttribute('aria-pressed',String(draft.cat===c));cats.appendChild(b)});
  var pri=$('c-pri');pri.textContent='';
  [['must',T('لازم تتعدل')],['nice',T('لو ينفع')]].forEach(function(p){var b=btn(p[1],'',function(){draft.pri=p[0];renderComposer()});b.setAttribute('aria-pressed',String(draft.pri===p[0]));pri.appendChild(b)});
  $('c-undo').hidden=!draft.shapes.length;
  $('c-save').disabled=!db;renderAudio()}
function audioBox(id,remove){
  var box=el('div','audio'),a=el('audio');a.controls=true;a.src=blobUrl(id);box.appendChild(a);
  var d=el('a',null,T('نزّل الصوت'));d.href=blobUrl(id);d.download='voice-note.webm';box.appendChild(d);
  if(remove)box.appendChild(btn(T('امسح التسجيل'),'',remove));
  return box}
function renderAudio(){
  var box=$('c-audio');box.textContent='';box.hidden=!(draft&&draft.audio);
  if(!box.hidden)box.appendChild(audioBox(draft.audio,function(){draft.audio=null;renderAudio()}))}
function setStatus(n,s,extra){
  if(!db)return;var ref=db.collection('notes').doc(n.id),was=plain(n),now=plain(n);now.status=s;now.updated=Date.now();for(var k in extra)now[k]=extra[k];
  ref.set(now).then(function(){record({u:function(){return ref.set(was)},r:function(){return ref.set(now)}})}).catch(function(){toast(T('ما اتحفظش، جرّب تاني'))})}
/* one frame of a version as a small picture */
function frameOf(ver,time){return new Promise(function(resolve){
  var src=localSrc[ver.id]||ver.video;if(!src){resolve(null);return}
  var x=el('video'),h=setTimeout(function(){done(null)},6000);
  function done(r){clearTimeout(h);x.onloadeddata=x.onseeked=x.onerror=null;x.removeAttribute('src');x.load();resolve(r)}
  x.muted=true;x.preload='auto';x.onerror=function(){done(null)};
  x.onloadeddata=function(){x.currentTime=Math.min(Math.max(0.05,time),(x.duration||time+1)-0.05)};
  x.onseeked=function(){try{var c=el('canvas');c.width=360;c.height=Math.round(360*x.videoHeight/x.videoWidth)||202;c.getContext('2d').drawImage(x,0,0,c.width,c.height);done(c.toDataURL('image/jpeg',0.8))}catch(e){done(null)}};
  x.src=src})}
function askChange(n,acts){
  acts.textContent='';
  function field(hint,value){var i=el('input');i.type='text';i.dir='auto';i.placeholder=hint;i.setAttribute('aria-label',hint);i.value=value||'';i.addEventListener('keydown',function(e){if(e.key==='Enter')ok.click()});acts.appendChild(i);return i}
  var was=field(T('كان إزاي قبل؟'),n.before||n.text),now_=field(T('بقى إزاي؟'),n.after);
  var ok=btn(T('احفظ'),'primary',function(){
    ok.disabled=true;var from_=versions.filter(function(x){return x.id===n.version})[0],other=from_&&cur&&from_.id!==cur.id;
    var pics=other?Promise.all([frameOf(from_,n.t),frameOf(cur,n.t)]):Promise.resolve([null,null]);
    pics.then(function(r){setStatus(n,'done',{before:was.value.trim(),after:now_.value.trim(),fixedIn:other?cur.id:n.fixedIn||null,shotBefore:r[0]||n.shotBefore||null,shot:r[1]||n.shot||null})})});
  acts.appendChild(ok);now_.focus()}
function closeComposer(){stopMic();draft=null;from=null;$('b-from').setAttribute('aria-pressed','false');setTool(null);renderComposer();paintOverlay();drawTimeline()}
$('c-text').addEventListener('input',function(){if(draft)draft.text=this.value});
$('c-cancel').addEventListener('click',closeComposer);
$('c-undo').addEventListener('click',function(){undo()});
/* one step back or forward: shapes while a note is open, saved and deleted notes otherwise */
function syncUndo(){
  $('b-undo').disabled=draft?!draft.shapes.length:!hist.length;
  $('b-redo').disabled=draft?!(draft.redo&&draft.redo.length):!fut.length}
function record(op){hist.push(op);if(hist.length>50)hist.shift();fut=[];syncUndo()}
function step(back){
  if(draft){
    draft.redo=draft.redo||[];
    if(back&&draft.shapes.length)draft.redo.push(draft.shapes.pop());
    else if(!back&&draft.redo.length)draft.shapes.push(draft.redo.pop());
    $('c-undo').hidden=!draft.shapes.length;paintOverlay();syncUndo();return}
  if(busy)return;var from_=back?hist:fut,to=back?fut:hist,op=from_.pop();if(!op)return;
  busy=true;syncUndo();
  (back?op.u():op.r()).then(function(){to.push(op);toast(back?T('رجعت خطوة'):T('قدام خطوة'))}).catch(function(){from_.push(op);toast(T('ما اتنفذتش، جرّب تاني'))}).then(function(){busy=false;syncUndo()})}
function undo(){step(true)}
function redo(){step(false)}
$('b-undo').addEventListener('click',undo);
$('b-redo').addEventListener('click',redo);
function fail(e){$('c-err').hidden=false;$('c-err').textContent=T('ما اتحفظش (')+((e&&e.code)||T('خطأ'))+T('). جرّب احفظ تاني.')}
$('c-save').addEventListener('click',function(){
  if(!db||!draft)return;
  if(mic&&mic.active()){var self=this;mic.stop().then(function(){self.click()},function(){self.click()});return}
  var d=draft,text=d.text.trim();
  if(!text&&!d.shapes.length&&!d.audio){$('c-err').hidden=false;$('c-err').textContent=T('اكتب النوت أو ارسم على الصورة الأول.');return}
  var ref=d.id?db.collection('notes').doc(d.id):db.collection('notes').doc();
  var old=notes.filter(function(n){return n.id===d.id})[0];
  var body={episode:d.episode,version:d.version,kind:d.kind,t:d.t,t2:d.t2,scene:d.scene,line:d.line,cat:d.cat,pri:d.pri,text:text,shapes:d.shapes,audio:d.audio||null,
    status:'open',reply:old?old.reply||'':'',created:old?old.created:Date.now(),updated:Date.now()};
  $('c-save').disabled=true;
  var key=cur.episode+'_'+d.scene,before=old?plain(old):null;
  ref.set(body).then(function(){
    record({u:function(){return before?ref.set(before):ref.delete()},r:function(){return ref.set(body)}});
    if(d.scene&&approvals[key])db.collection('approvals').doc(key).set({version:cur.id,scene:d.scene,ok:false,at:Date.now()}).catch(function(){});
    closeComposer();toast(T('النوت اتحفظت'))}).catch(function(e){$('c-save').disabled=false;fail(e)})});
$('b-note').addEventListener('click',function(){openComposer({kind:'moment',t:v.currentTime})});
$('b-from').addEventListener('click',function(){from=v.currentTime;this.setAttribute('aria-pressed','true');drawTimeline();toast(T('البداية ')+fmt(from)+T('. شغّل ودوس «لحد هنا»'))});
$('b-to').addEventListener('click',function(){
  if(from==null){toast(T('دوس «من هنا» الأول'));return}
  var a=Math.min(from,v.currentTime),b=Math.max(from,v.currentTime);
  openComposer({kind:'range',t:a,t2:Math.max(b,a+0.5)})});

/* ---------- transport and timeline ---------- */
function play(){var p=v.play();if(p&&p.catch)p.catch(function(){toast(T('دوس شغّل تاني'))})}
$('b-play').addEventListener('click',function(){v.paused?play():v.pause()});
$('b-back').addEventListener('click',function(){seek(v.currentTime-5)});
$('b-fwd').addEventListener('click',function(){seek(v.currentTime+5)});
$('b-pn').addEventListener('click',function(){jumpNote(-1)});
$('b-nn').addEventListener('click',function(){jumpNote(1)});
$('b-prev').addEventListener('click',function(){v.pause();seek(v.currentTime-1/24)});
$('b-next').addEventListener('click',function(){v.pause();seek(v.currentTime+1/24)});
var SPEEDS=[1,1.5,2,0.5];
$('b-speed').addEventListener('click',function(){var i=(SPEEDS.indexOf(v.playbackRate)+1)%SPEEDS.length;v.playbackRate=SPEEDS[i];v.defaultPlaybackRate=SPEEDS[i];this.textContent=SPEEDS[i]+'x'});
function drawTimeline(){
  tl.textContent='';if(!script)return;var D=dur();
  function box(cls,a,b){var e=el('div',cls);e.style.left=(a/D*100)+'%';if(b!=null)e.style.width=((b-a)/D*100)+'%';tl.appendChild(e);return e}
  script.scenes.forEach(function(s){if(s.t==null)return;box('sc'+(approvals[cur.episode+'_'+s.id]?' ok':''),s.t,s.end!=null?s.end:D).title=s.name});
  if(from!=null)box('rg',from,Math.max(from+1,draft&&draft.t2!=null?draft.t2:v.currentTime));
  verNotes().sort(function(a,b){return (a.status==='open')-(b.status==='open')}).forEach(function(n){box('mk '+n.status,tOf(n),n.kind==='range'?t2Of(n):null)});
  box('head',v.currentTime||0)}
function tlSeek(e,snap){var r=tl.getBoundingClientRect(),x=e.clientX-r.left,t=x/r.width*dur();
  if(snap&&cur){var best=9;verNotes().forEach(function(n){var d=Math.abs(tOf(n)/dur()*r.width-x);if(d<best){best=d;t=tOf(n)+0.01}})}
  seek(t)}
tl.addEventListener('pointerdown',function(e){tl.setPointerCapture(e.pointerId);tl.dataset.down='1';tlSeek(e,true)});
tl.addEventListener('pointermove',function(e){if(tl.dataset.down)tlSeek(e)});
tl.addEventListener('pointerup',function(){delete tl.dataset.down});
tl.addEventListener('pointercancel',function(){delete tl.dataset.down});

function tick(){
  var t=v.currentTime||0;
  $('clock').textContent=fmt(t)+' / '+fmt(dur(),0);
  $('b-play').textContent=v.paused?T('شغّل'):T('وقّف');
  var head=tl.querySelector('.head');if(head)head.style.left=(t/dur()*100)+'%';
  var rg=tl.querySelector('.rg');if(rg&&from!=null&&!draft)rg.style.width=(Math.max(0.5,t-from)/dur()*100)+'%';
  var sc=sceneAt(t);$('scname').textContent=sc?T('المشهد: ')+sc.name:'';
  var on=null;if(sc)sc.lines.forEach(function(l){if(l.t!=null&&t>=l.t-0.05&&t<l.end+0.6)on=l.id});
  if(on!==lastLine){
    var prev=document.querySelector('.row.on');if(prev)prev.classList.remove('on');
    lastLine=on;
    var row=on&&$('line-'+on);
    if(row){row.classList.add('on');if($('follow').checked&&!v.paused&&!draft&&!$('script').hidden)followRow(row)}}
  paintOverlay();paintHere()}
function followRow(row){
  if(window.matchMedia('(min-width:980px)').matches){var side=$('side');side.scrollTo({top:side.scrollTop+row.getBoundingClientRect().top-side.getBoundingClientRect().top-side.clientHeight/3,behavior:'smooth'})}
  else window.scrollBy({top:row.getBoundingClientRect().top-$('desk').getBoundingClientRect().bottom-30,behavior:'smooth'})}
var raf=0;function loop(){tick();if(!v.paused)raf=requestAnimationFrame(loop)}
v.addEventListener('play',function(){cancelAnimationFrame(raf);selected=null;loop()});
v.addEventListener('pause',tick);v.addEventListener('seeked',tick);v.addEventListener('timeupdate',tick);
v.addEventListener('loadedmetadata',function(){$('vmsg').hidden=true;if(v.dataset.pending){v.currentTime=+v.dataset.pending;delete v.dataset.pending}drawTimeline();tick()});
v.addEventListener('error',function(){if(!v.getAttribute('src'))return;$('vmsg').hidden=false;$('vmsg').textContent=cur&&cur.user&&!cur.video?T('المتصفح ما شغلش الملف ده. جرّب نسخة mp4.'):T('الفيديو ما اتحمّلش. حدّث الصفحة، ولو لسه، ابعتلي.')});

/* ---------- script ---------- */
function renderScript(){
  var box=$('script');box.textContent='';lastLine=null;if(!script)return;
  script.scenes.forEach(function(s){
    var ok=!!approvals[cur.episode+'_'+s.id];
    var sec=el('div','scene'+(ok?' ok':''));sec.id='scene-'+s.id;
    var h=el('header');h.appendChild(el('h3',null,s.name));
    if(s.t!=null)h.appendChild(btn(fmt(s.t,0)+' - '+fmt(s.end!=null?s.end:dur(),0),'time',function(){seek(s.t)}));
    h.appendChild(btn(T('نوت على المشهد'),'',function(){openComposer({kind:'scene',t:s.t!=null?s.t:v.currentTime,t2:s.end,scene:s.id})}));
    var a=btn(ok?T('✓ تمام'):T('المشهد تمام؟'),'',function(){
      if(!db){toast(T('الحفظ مش متاح'));return}
      var key=cur.episode+'_'+s.id;
      db.collection('approvals').doc(key).set({version:cur.id,scene:s.id,ok:!ok,at:Date.now()}).then(function(){toast(ok?T('اتفتح المشهد'):T('المشهد اتقفل: تمام'))}).catch(function(){toast(T('ما اتحفظش، جرّب تاني'))})});
    a.setAttribute('aria-pressed',String(ok));h.appendChild(a);sec.appendChild(h);
    if(!s.lines.length)sec.appendChild(el('div','empty',T('مشهد من غير كلام')));
    s.lines.forEach(function(l){
      var r=el('div','row');r.id='line-'+l.id;r.tabIndex=0;
      var ar=el('div','ar');ar.lang='ar';ar.appendChild(el('span','who',l.who));ar.appendChild(document.createTextNode(l.ar));
      var en=el('div','en');en.lang='en';en.appendChild(el('span','who',l.whoEn));en.appendChild(document.createTextNode(l.en));
      var has=mine().some(function(n){return n.line===l.id&&n.status==='open'});
      var b=btn(has?'✎ •':'✎','',function(e){e.stopPropagation();if(l.t!=null)seek(l.t);openComposer({kind:'line',t:l.t!=null?l.t:v.currentTime,t2:l.end,line:l.id,scene:s.id,cat:'نص وترجمة'})});
      b.setAttribute('aria-label',T('نوت على السطر ده'));
      r.appendChild(ar);r.appendChild(en);r.appendChild(b);
      r.addEventListener('click',function(){selected=null;if(l.t!=null)seek(l.t)});
      r.addEventListener('keydown',function(e){if(e.key==='Enter'&&l.t!=null)seek(l.t)});
      sec.appendChild(r)});
    box.appendChild(sec)});
  if(!script.scenes.length)box.appendChild(el('div','empty',T('مفيش سكريبت للفيديو ده.')));
  tick()}

/* ---------- notes list ---------- */
function renderNotes(){
  var all=mine(),open=all.filter(function(n){return n.status==='open'}).length;
  $('tab-n').textContent=T('الملاحظات (')+all.length+')';
  var okc=script?script.scenes.filter(function(s){return approvals[cur.episode+'_'+s.id]}).length:0;
  var fixed=all.filter(function(n){return n.status==='done'}).length;
  $('count').textContent=dbState==='ready'?open+T(' لسه، ')+fixed+T(' اتعدلت، ')+okc+T(' من ')+(script?script.scenes.length:0)+T(' مشهد تمام'):'';
  var f=$('filters');f.textContent='';
  [['all',T('الكل')],['open',T('لسه')],['done',T('اتعدلت')],['wontdo',T('سيبناها')]].forEach(function(x){
    var b=btn(x[1],'',function(){filter=x[0];renderNotes()});b.setAttribute('aria-pressed',String(filter===x[0]));f.appendChild(b)});
  var list=$('list');list.textContent='';
  var shown=all.filter(function(n){return filter==='all'||n.status===filter}).sort(function(a,b){return a.t-b.t});
  if(!shown.length){list.appendChild(el('div','empty',dbState==='loading'?T('بيحمّل الملاحظات'):filter==='all'?T('لسه مفيش ملاحظات. وقّف الفيديو على أي حاجة وارسم عليها.'):T('مفيش ملاحظات هنا.')));return}
  shown.forEach(function(n){
    var c=el('div','note '+n.status+(selected===n.id?' sel':''));
    var hd=el('div','hd');
    hd.appendChild(btn(n.kind==='range'?fmt(n.t)+' → '+fmt(n.t2):fmt(n.t),'go',function(){v.pause();selected=n.id;seek(tOf(n)!=null?tOf(n)+0.01:n.t);renderNotes();window.scrollTo({top:0,behavior:'smooth'})}));
    hd.appendChild(el('span','tag '+(n.status==='open'?'open':n.status==='done'?'done':''),STATUS[n.status]||n.status));
    hd.appendChild(el('span','tag'+(n.pri==='must'?' must':''),n.pri==='must'?T('لازم'):T('لو ينفع')));
    hd.appendChild(el('span','tag',T(n.cat)));
    c.appendChild(hd);
    if(n.text)c.appendChild(el('p',null,n.text));
    if(n.audio)c.appendChild(audioBox(n.audio));
    if(n.status==='open')c.appendChild(el('div','sub next',T('لسه ما اتعدلتش، المفروض تدخل في ')+nextLabel()));
    var sc=sceneById(n.scene),ver=versions.filter(function(x){return x.id===n.version})[0];
    c.appendChild(el('div','sub',[KIND[n.kind]||'',sc?sc.name:'',ver?ver.label:'',n.shapes&&n.shapes.length?T('فيه رسم'):''].filter(Boolean).join(T('، '))));
    if(n.reply)c.appendChild(el('p','reply','↳ '+n.reply));
    if(n.status!=='open'&&(n.before||n.after||n.shot))c.appendChild(resultCard(n,false));
    var acts=el('div','acts');
    ['open','done','wontdo'].filter(function(s){return s!==n.status}).forEach(function(s){acts.appendChild(btn('→ '+STATUS[s],'',function(){
      if(s==='done')askChange(n,acts);else setStatus(n,s)}))});
    if(n.status==='done')acts.appendChild(btn(T('✎ اكتب اللي اتغير'),'',function(){askChange(n,acts)}));
    acts.appendChild(btn(T('عدّل'),'',function(){seek(n.t);openComposer(n)}));
    var del=btn(T('امسح'),'',function(){
      if(!del.dataset.sure){del.dataset.sure='1';del.textContent=T('متأكد؟ امسح');return}
      if(!db)return;var r_=db.collection('notes').doc(n.id),kept=plain(n);
      r_.delete().then(function(){record({u:function(){return r_.set(kept)},r:function(){return r_.delete()}});toast(T('اتمسحت. ↶ بيرجعها'))}).catch(function(){toast(T('ما اتمسحتش'))})});
    acts.appendChild(del);c.appendChild(acts);list.appendChild(c)})}
function showTab(n){$('script').hidden=n;$('notes').hidden=!n;$('tab-s').setAttribute('aria-pressed',String(!n));$('tab-n').setAttribute('aria-pressed',String(n))}
$('tab-s').addEventListener('click',function(){showTab(false)});
$('tab-n').addEventListener('click',function(){showTab(true)});

/* ---------- keyboard ---------- */
document.addEventListener('keydown',function(e){
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='KeyZ'||e.code==='KeyY')){
    var typing=e.target.tagName==='INPUT'||(e.target.tagName==='TEXTAREA'&&e.target.value!=='');
    if(!typing){e.preventDefault();step(!(e.code==='KeyY'||e.shiftKey))}
    return}
  if(e.target.tagName==='TEXTAREA'){if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('c-save').click();if(e.key==='Escape')closeComposer();return}
  if(e.metaKey||e.ctrlKey||e.altKey||e.target.tagName==='SELECT'||e.target.tagName==='INPUT')return;
  var k=e.key;
  if(k===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();v.paused?play():v.pause()}
  else if(k==='ArrowRight')seek(v.currentTime+5);else if(k==='ArrowLeft')seek(v.currentTime-5);
  else if(k==='.'){v.pause();seek(v.currentTime+1/24)}else if(k===','){v.pause();seek(v.currentTime-1/24)}
  else if(k==='r')setTool('rect');else if(k==='c')setTool('circle');else if(k==='a')setTool('arrow');else if(k==='p')setTool('pen');
  else if(k==='n')$('b-note').click();else if(k==='v'&&mic)$('b-voice').click();else if(k==='Escape'){setTool(null);if(draft)closeComposer()}});

/* ---------- versions ---------- */
var ARAB=/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
function isAr(x){return (x.match(ARAB)||[]).length>(x.match(/[A-Za-z]/g)||[]).length}
var TIME=/^[\[(]?\s*(\d{1,3}):([0-5]\d(?:\.\d+)?)(?:\s*[-–—]\s*\d{1,3}:[0-5]\d(?:\.\d+)?)?\s*[\])]?[\s\-–—:|]*/;
function speaker(x){var w=x.match(/^([^:：|]{1,24})[:：]\s+(.*)$/);return w?{who:w[1].trim(),text:w[2].trim()}:{who:'',text:x}}
function parseScript(txt){
  var scenes=[],sc=null,n=0;
  function scene(name){sc={id:'s'+(scenes.length+1),name:name,t:null,end:null,lines:[]};scenes.push(sc)}
  String(txt||'').split(/\r?\n/).forEach(function(raw){
    var x=raw.trim();if(!x||/^(```|~~~)/.test(x)||/^[-*_=]{3,}$/.test(x)||/^\|?\s*:?-{2,}[\s|:\-]*$/.test(x))return;
    if(x.charAt(0)==='#'){scene(x.replace(/^#+\s*/,'').replace(/[*_`]/g,'')||T('مشهد'));return}
    x=x.replace(/\*\*|__|`/g,'').replace(/^(>\s*|[-*+•]\s+)+/,'').replace(/^\*(.*)\*$/,'$1').trim();
    var t=null,who='',en='',ar='',table=x.charAt(0)==='|';
    if(table){
      var cells=x.replace(/^\||\|$/g,'').split('|').map(function(c){return c.trim()}).filter(Boolean);
      if(cells.every(function(c){return /^(english|arabic|en|ar|عربي|العربي|إنجليزي|انجليزي|الإنجليزي|time|الوقت|speaker|المتكلم|#)$/i.test(c)}))return;
      cells.forEach(function(c){var m=c.match(TIME);
        if(m&&m[0].length===c.length){t=(+m[1])*60+(+m[2]);return}
        if(isAr(c))ar+=(ar?' ':'')+c;
        else if(/^\d+$/.test(c))return;
        else if(!who&&c.length<=16&&!/[.?!]$/.test(c)&&cells.length>2)who=c;
        else en+=(en?' ':'')+c})}
    else{
      var m=x.match(TIME);if(m){t=(+m[1])*60+(+m[2]);x=x.slice(m[0].length)}
      var parts=x.split('|').map(function(c){return c.trim()}).filter(Boolean);
      parts.forEach(function(c){var k=speaker(c);if(!who&&k.who)who=k.who;if(isAr(k.text))ar+=(ar?' ':'')+k.text;else en+=(en?' ':'')+k.text})}
    if(!en&&!ar)return;
    if(!sc)scene(T('السكريبت'));
    var last=sc.lines[sc.lines.length-1];
    if(last&&t==null&&((ar&&!en&&last.en&&!last.ar)||(en&&!ar&&last.ar&&!last.en))){if(ar)last.ar=ar;else{last.en=en;if(who){last.whoEn=who}}return}
    sc.lines.push({id:'u'+(++n),t:t,end:null,who:who,whoEn:who,en:en,ar:ar});
    if(t!=null&&sc.t==null)sc.t=t});
  var timed=[];scenes.forEach(function(s){s.lines.forEach(function(l){if(l.t!=null)timed.push(l)})});
  timed.forEach(function(l,i){var nx=timed[i+1];l.end=nx&&nx.t>l.t?Math.min(nx.t,l.t+12):l.t+4});
  var ts=scenes.filter(function(s){return s.t!=null});ts.forEach(function(s,i){s.end=ts[i+1]?ts[i+1].t:null});
  return {duration:null,scenes:scenes.filter(function(s){return s.lines.length||s.t!=null})}}
function langCount(txt){var c={both:0,en:0,ar:0};parseScript(txt).scenes.forEach(function(s){s.lines.forEach(function(l){if(l.en&&l.ar)c.both++;else if(l.en)c.en++;else c.ar++})});return c}
function showScript(j){script=j;renderScript();drawTimeline();renderNotes();tick()}
function setVideo(src,at){$('vmsg').hidden=false;$('vmsg').textContent=T('بيحمّل الفيديو');v.dataset.pending=at;v.src=src;v.load()}
function noVideo(){
  v.removeAttribute('src');v.load();var m=$('vmsg');m.hidden=false;m.textContent=T('الملف ده على جهازك: ')+(cur.fileName||'');
  m.appendChild(btn(T('اختار الملف'),'primary',function(){$('repick').click()}))}
function loadVersion(id,keep){
  var next=versions.filter(function(x){return x.id===id})[0];if(!next)return;
  var at=keep?v.currentTime:0;cur=next;$('ver').value=id;selected=null;
  $('swap').hidden=versions.filter(function(x){return x.episode===cur.episode}).length<2;
  syncDel();
  var src=localSrc[cur.id]||cur.video;
  if(src)setVideo(src,at);else if(cur.user)noVideo();else{$('vmsg').hidden=false;$('vmsg').textContent=T('الفيديو لسه ما اترفعش.')}
  if(cur.user){showScript(parseScript(cur.scriptText));return}
  fetch(next.script).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(j){if(cur===next)showScript(j)})
    .catch(function(){$('script').textContent=T('السكريبت ما اتحمّلش. حدّث الصفحة.')})}
$('ver').addEventListener('change',function(){loadVersion(this.value,true)});
$('swap').addEventListener('click',function(){var same=versions.filter(function(x){return x.episode===cur.episode}),i=same.indexOf(cur);if(same.length>1)loadVersion(same[i===0?1:i-1].id,true)});

var saved=(window.claude&&window.claude.hot&&window.claude.hot.data)||{};
function start(data){saved=data||saved;mergeVersions();$('vmsg').textContent=T('مفيش فيديو لسه. دوس «+ فيديو جديد».')}
if(window.claude&&window.claude.hot&&window.claude.hot.snapshot)window.claude.hot.snapshot(function(){return{version:cur&&cur.id,t:v.currentTime,draft:draft,from:from,notesTab:!$('notes').hidden,add:$('addbox').hidden?null:{n:$('a-name').value,s:$('a-script').value}}});
if(window.claude&&window.claude.hot&&window.claude.hot.ready)window.claude.hot.ready(start);else start(saved);

var use=window.claude&&window.claude.use?window.claude.use.bind(window.claude):null;
/* ---------- voice notes: speech turned into text in the note box ---------- */
var mic=null,micLang=window.LANG;
function stopMic(){if(mic&&mic.active())mic.stop().catch(function(){})}
function live(t){$('c-live').textContent=t||'';$('c-live').hidden=!t}
if(use)use('dictation').then(function(d){
  if(!d)return;mic=d;var b=$('c-mic');b.hidden=false;
  d.onPartial(function(e){if(draft)live(e.text)});
  var target=null;$('b-voice').hidden=!!draft;
  var meter=null,textBefore='';
  function hideRec(){if(meter){cancelAnimationFrame(meter.raf);clearInterval(meter.tick);if(meter.ctx)meter.ctx.close().catch(function(){});meter=null}$('c-rec').hidden=true;b.hidden=false}
  d.onStream(function(stream){
    hideRec();$('c-rec').hidden=false;b.hidden=true;textBefore=$('c-text').value;
    var t0=Date.now(),levels=[],canvas=$('c-wave'),g=canvas.getContext('2d'),m=meter={raf:0,tick:0,ctx:null},node=null,data=null;
    try{var Ctx=window.AudioContext||window.webkitAudioContext;m.ctx=new Ctx();m.ctx.resume().catch(function(){});node=m.ctx.createAnalyser();node.fftSize=512;m.ctx.createMediaStreamSource(stream).connect(node);data=new Uint8Array(node.fftSize)}catch(e){node=null}
    function clock(){var s=Math.floor((Date.now()-t0)/1000);$('c-rtime').textContent=Math.floor(s/60)+':'+(s%60<10?'0':'')+(s%60)}
    clock();m.tick=setInterval(clock,250);
    var last=0;
    (function draw(now){
      m.raf=requestAnimationFrame(draw);if(now-last<60)return;last=now||0;
      var level=0;if(node){node.getByteTimeDomainData(data);for(var i=0;i<data.length;i++){var x=(data[i]-128)/128;level+=x*x}level=Math.min(1,Math.sqrt(level/data.length)*4)}
      levels.push(level);if(levels.length>80)levels.shift();
      g.clearRect(0,0,canvas.width,canvas.height);g.fillStyle='#ffd25e';
      levels.forEach(function(l,i){var hh=Math.max(3,l*canvas.height);g.fillRect(canvas.width-(levels.length-i)*6,(canvas.height-hh)/2,3,hh)})})(0)});
  d.onState(function(e){if(e.state==='idle'||e.state==='finishing')hideRec()});
  $('c-rdone').addEventListener('click',function(){d.stop().catch(function(){})});
  $('c-rcancel').addEventListener('click',function(){d.cancel().catch(function(){});hideRec();if(draft){$('c-text').value=textBefore;draft.text=textBefore;live('')}});
  d.onAudio(function(e){
    var to=target;if(!to||draft!==to)return;
    return assetsApi.then(function(a){return a.upload(e.blob)}).then(function(up){if(draft===to){to.audio=up.id;renderAudio()}}).catch(function(){toast(T('ما اتحفظش، جرّب تاني'))})});
  $('b-voice').addEventListener('click',function(){openComposer({kind:'moment',t:v.currentTime});if(draft)b.click()});
  b.addEventListener('click',function(){target=draft});
  d.onFinal(function(e){
    if(!draft)return;var box=$('c-text');box.value=box.value?box.value+(/^\s/.test(e.text)?'':' ')+e.text:e.text.replace(/^\s+/,'');draft.text=box.value;live('')});
  d.onState(function(e){
    var on=e.state!=='idle';b.setAttribute('aria-pressed',String(on));
    b.textContent=e.state==='listening'?T('⏹ وقّف التسجيل'):e.state==='starting'?T('استنى'):e.state==='finishing'?T('بيكتب'):T('🎤 سجّل بصوتك');
    if(!on){live('');if(e.reason==='not_granted')toast(T('الميكروفون مقفول للصفحة دي'));else if(e.reason==='no_text')toast(T('الكلام ما اتحولش لنص، بس التسجيل محفوظ مع النوت'));else if(e.reason==='rate_limited'||e.reason==='upstream_error')toast(T('التسجيل ما اشتغلش، جرّب تاني'))}});
  b.addEventListener('click',function(){
    if(d.active()){d.stop().catch(function(){});return}
    v.pause();
    d.start(micLang?{language:micLang}:undefined).catch(function(e){
      if(e&&e.code==='unavailable'){if(micLang){micLang='';toast(T('دوس سجّل تاني'))}else{b.hidden=true;toast(T('التسجيل مش متاح هنا، اكتب النوت'))}}
      else if(e&&e.code==='not_granted')toast(T('لازم تسمح بالتسجيل عشان يشتغل'))})})});

/* ---------- add a video, copy for Claude ---------- */
var LIMIT=4*1024*1024*1024;
function mergeVersions(){
  versions=base.filter(function(x){return !removed[x.id]}).concat(added);var s=$('ver');s.textContent='';
  versions.forEach(function(x){var o=el('option',null,x.episodeName+(x.label?T('، ')+x.label:''));o.value=x.id;s.appendChild(o)});
  if(cur)s.value=cur.id}
function openNewest(){
  if(opened||!added.length)return;opened=true;
  loadVersion(added[added.length-1].id,false);if(added[added.length-1].episode==='sample'){v.dataset.pending=1;showTab(true)}}
var assetsApi=use?use('assets'):Promise.resolve(null);
var repick=el('input');repick.type='file';repick.accept='video/*';repick.id='repick';repick.hidden=true;document.body.appendChild(repick);
repick.addEventListener('change',function(){var f=this.files[0];if(!f||!cur)return;localSrc[cur.id]=URL.createObjectURL(f);setVideo(localSrc[cur.id],0);this.value=''});
function panel(id){['addbox','copybox','projbox'].forEach(function(x){$(x).hidden=x!==id});if(id)v.pause()}
function episodes(){var seen={},out=[];versions.forEach(function(x){if(!seen[x.episode]){seen[x.episode]=1;out.push(x)}});return out}
var PDFJS='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
function addScript(src){return new Promise(function(ok,no){var e=document.createElement('script');e.src=src;e.onload=ok;e.onerror=function(){e.remove();no(new Error('load'))};document.head.appendChild(e)})}
function pdfLib(){
  if(window.pdfjsLib&&window.pdfjsWorker)return Promise.resolve(window.pdfjsLib);
  return addScript(PDFJS+'pdf.worker.min.js').then(function(){return addScript(PDFJS+'pdf.min.js')}).then(function(){window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+'pdf.worker.min.js';return window.pdfjsLib})}
function pageLines(items){
  var rows=[];
  items.forEach(function(it){if(!it.str||!it.str.trim())return;var y=it.transform[5],x=it.transform[4],h=it.height||Math.abs(it.transform[3])||10;
    var r=rows.filter(function(r){return Math.abs(r.y-y)<h*0.5})[0];if(!r){r={y:y,parts:[]};rows.push(r)}r.parts.push({x:x,w:it.width||0,s:it.str,h:h})});
  rows.sort(function(a,b){return b.y-a.y});
  return rows.map(function(r){
    var rtl=isAr(r.parts.map(function(p){return p.s}).join(''));
    r.parts.sort(function(a,b){return rtl?b.x-a.x:a.x-b.x});
    var out='',prev=null;
    r.parts.forEach(function(p){
      if(prev){var gap=rtl?prev.x-(p.x+p.w):p.x-(prev.x+prev.w);if(gap>p.h*1.6)out+=' | ';else if(gap>p.h*0.12&&!/\s$/.test(out))out+=' '}
      out+=p.s;prev=p});
    out=out.normalize('NFKC').replace(/\s+/g,' ').trim();return isAr(out)?out.replace(/^([.!?؟،,:]+)\s*(.+)$/,'$2$1'):out}).filter(Boolean)}
function pdfText(file){
  return Promise.all([pdfLib(),file.arrayBuffer()]).then(function(r){return r[0].getDocument({data:new Uint8Array(r[1]),isEvalSupported:false}).promise}).then(function(doc){
    var all=[],chain=Promise.resolve();
    for(var i=1;i<=Math.min(doc.numPages,80);i++)(function(i){chain=chain.then(function(){return doc.getPage(i)}).then(function(pg){return pg.getTextContent()}).then(function(c){all=all.concat(pageLines(c.items))})})(i);
    return chain.then(function(){return all.join('\n')})})}
function docNote(t){var p=$('a-docnote');p.textContent=t||'';p.hidden=!t}
function describe(text){
  var c=langCount(text),n=c.both+c.en+c.ar;
  if(!n)return T('ما لقيتش سطور في الملف.');
  return T('اتقرا ')+n+T(' سطر: ')+c.both+T(' عربي وإنجليزي، ')+c.en+T(' إنجليزي بس، ')+c.ar+T(' عربي بس. راجعهم في المربع قبل ما تضيف.')}
var docFile='';
$('a-doc').addEventListener('change',function(){
  var f=this.files[0];if(!f)return;docFile='';
  if(f.size>10*1024*1024){docNote(T('ملف السكريبت أكبر من 10MB.'));return}
  docNote(T('بيقرا الملف'));$('a-save').disabled=true;
  var pdf=/\.pdf$/i.test(f.name)||f.type==='application/pdf';
  (pdf?pdfText(f):f.text()).then(function(text){
    $('a-script').value=text;docFile=f.name;
    docNote(text.trim()?describe(text):T('الملف ده مفيهوش نص يتقرا (ممكن يكون صور). الزق السكريبت بإيدك.'))})
  .catch(function(){docNote(T('ما قدرتش أقرا الملف ده. جرّب MD أو الزق النص في المربع.'))})
  .then(function(){$('a-save').disabled=false})});
$('b-add').addEventListener('click',function(){
  var sel=$('a-ep');sel.textContent='';var o=el('option',null,T('فيديو جديد خالص'));o.value='';sel.appendChild(o);
  episodes().forEach(function(x){var o=el('option',null,T('نسخة جديدة من: ')+x.episodeName);o.value=x.episode;sel.appendChild(o)});
  $('a-err').hidden=true;docNote('');panel('addbox');window.scrollTo({top:0})});
$('a-cancel').addEventListener('click',function(){panel(null)});
function aerr(t){$('a-err').hidden=false;$('a-err').textContent=t}
$('a-save').addEventListener('click',function(){
  var f=$('a-file').files[0],ep=$('a-ep').value,name=$('a-name').value.trim(),text=$('a-script').value,save=$('a-save');
  if(!db){aerr(T('الحفظ مش متاح هنا.'));return}
  if(!f){aerr(T('اختار ملف الفيديو الأول.'));return}
  if(new Blob([text]).size>200000){aerr(T('السكريبت طويل جدا. قسّمه على فيديوهين.'));return}
  var old=episodes().filter(function(x){return x.episode===ep})[0];
  var ref=db.collection('versions').doc(),n=versions.filter(function(x){return x.episode===ep}).length+1;
  var body={episode:ep||ref.id,episodeName:old?old.episodeName:(name||f.name.replace(/\.[^.]+$/,'')),label:old?(name||T('نسخة ')+n):T('نسخة 1'),
    fileName:f.name,fileSize:f.size,asset:null,scriptText:text,scriptFile:docFile,created:Date.now()};
  save.disabled=true;save.textContent=T('بيرفع');$('a-err').hidden=true;
  var note='';
  assetsApi.then(function(a){
    if(!a||f.size>LIMIT||!/^video\//.test(f.type)){note=T('الفيديو هيتشغل من جهازك');return null}
    return a.upload(f).catch(function(){note=T('الرفع ما نجحش، فالفيديو هيتشغل من جهازك');return null})})
  .then(function(up){
    if(up)body.asset=up.id;else localSrc[ref.id]=URL.createObjectURL(f);
    return ref.set(body).then(function(){
      added=added.filter(function(x){return x.id!==ref.id}).concat([{id:ref.id,user:true,episode:body.episode,episodeName:body.episodeName,label:body.label,video:body.asset?blobUrl(body.asset):null,asset:body.asset,fileName:body.fileName,scriptText:body.scriptText,created:body.created}]);
      opened=true;mergeVersions();loadVersion(ref.id,false);panel(null);showTab(false);$('a-name').value='';$('a-script').value='';$('a-file').value='';$('a-doc').value='';docFile='';docNote('');
      toast(note||T('الفيديو اتضاف واتحفظ'))})})
  .catch(function(e){aerr(T('ما اتحفظش (')+((e&&e.code)||T('خطأ'))+T('). جرّب تاني.'))})
  .then(function(){save.disabled=false;save.textContent=T('أضف الفيديو')})});
/* ---------- deleting drafts to free space ---------- */
function assetOf(x){return x.asset||null}
function syncDel(){
  var b=$('b-del');b.hidden=!(db&&cur&&(cur.user||versionsOf(cur.episode).length>1));b.textContent=T('امسح النسخة دي');delete b.dataset.sure}
/* everything but the newest draft of a video, and the newest one that has a saved file */
function oldVersions(ep){
  var list=versionsOf(ep),keep=list[list.length-1],kept=list.filter(assetOf).pop();
  return list.filter(function(x){return x!==keep&&x!==kept})}
function megas(list){var t=0,seen={};list.forEach(function(x){var a=assetOf(x);if(a&&!seen[a]){seen[a]=1;t+=sizes[a]||0}});return Math.round(t/1048576)}
function refreshUsage(){
  return assetsApi.then(function(a){if(!a||!a.list)return;return a.list().then(function(r){
    sizes={};r.assets.forEach(function(x){sizes[x.id]=x.sizeBytes});usage=r.usage;syncClean()})}).catch(function(){})}
function syncClean(){
  var b=$('p-clean'),old=openEp?oldVersions(openEp):[],mb=megas(old);delete b.dataset.sure;
  b.hidden=!(db&&old.length);b.textContent=T('امسح النسخ القديمة (')+old.length+(mb?T('، تفضّي ')+mb+T(' ميجا'):'')+')';
  var u=$('p-usage');u.hidden=!usage;if(usage)u.textContent=T('المساحة المستخدمة: ')+Math.round(usage.bytes/1048576)+T(' من ')+Math.round(usage.maxBytes/1048576)+T(' ميجا. النوتس والسكريبت بيفضلوا، ')}
function removeVersions(list){
  return assetsApi.then(function(a){
    if(!a&&list.some(assetOf)){toast(T('المسح مش متاح هنا'));return}
    var gone={},freed=true;
    return list.reduce(function(chain,x){return chain.then(function(){
      var row=x.user?db.collection('versions').doc(x.id).delete():db.collection('removed').doc(x.id).set({asset:assetOf(x),at:Date.now()});
      return row.then(function(){gone[x.id]=1;delete localSrc[x.id];
        if(x.user)added=added.filter(function(y){return y.id!==x.id});else removed[x.id]=true})})},Promise.resolve())
    .then(function(){
      mergeVersions();
      var still={};versions.forEach(function(y){var k=assetOf(y);if(k)still[k]=1});
      return list.reduce(function(chain,x){return chain.then(function(){var k=assetOf(x);if(!gone[x.id]||!k||still[k])return;
        still[k]=1;return a.delete(k).catch(function(){freed=false})})},Promise.resolve())})
    .then(function(){
      if(cur&&gone[cur.id]){var same=versionsOf(cur.episode);cur=null;mergeVersions();if(!versions.length){location.reload();return}loadVersion((same.length?same:versions)[(same.length?same:versions).length-1].id,false)}
      else syncDel();
      if(!$('projbox').hidden){renderProjects();fillProject()}
      refreshUsage();toast(freed?T('اتمسحت'):T('اتشالت من القايمة، بس المساحة ما اتفضتش'))})
  }).catch(function(){mergeVersions();toast(T('ما اتمسحش، جرّب تاني'))})}
$('b-del').addEventListener('click',function(){
  var b=this;if(!cur||!db)return;
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent=T('متأكد؟ مسح نهائي');return}
  b.hidden=true;removeVersions([cur])});
$('p-clean').addEventListener('click',function(){
  var b=this;if(!db||!openEp)return;
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent=T('متأكد؟ مسح نهائي ومش بيرجع');return}
  b.hidden=true;removeVersions(oldVersions(openEp))});
function claudeMessage(){
  var open=mine().filter(function(n){return n.status==='open'}).sort(function(a,b){return a.t-b.t});
  var out=[T('دي مراجعة فيديو من سيستم المونتاج.'),T('الفيديو: ')+cur.episodeName+(cur.label?T('، ')+cur.label:'')+' (version: '+cur.id+')'];
  if(cur.user)out.push(T('الملف: ')+cur.fileName+(cur.asset?T(' (مرفوع على السيستم)'):T(' (على جهازي، هرفقه لو احتجته)')));
  if(!cur.user)out.push(T('السكريبت: ملف ')+cur.script+T(' جوه صفحة السيستم.'));
  out.push('',T('المطلوب:'),T('1. راجع كل نوت وقول: تتعدل، ولا تفضل زي ما هي وليه، ولا محتاجة رأيي.'),T('2. ما تنفذش أي حاجة غير لما أقول «نفذها».'));
  if(cur.user){var c=langCount(cur.scriptText);
    if(c.both&&!c.en&&!c.ar)out.push(T('4. السكريبت فيه عربي وإنجليزي لكل سطر.'));
    else if(c.en)out.push(T('4. فيه ')+c.en+T(' سطر إنجليزي من غير عربي: ترجمهم.'))}
  out.push('',T('النوتس المفتوحة (')+open.length+'):');
  if(!open.length)out.push(T('مفيش.'));
  open.forEach(function(n,i){
    var at=tOf(n)!=null?tOf(n):n.t,l=n.line?lineById(n.line):null,sc=sceneById(n.scene),ver=versions.filter(function(x){return x.id===n.version})[0];
    out.push((i+1)+'. '+fmt(at)+(n.kind==='range'?T(' لـ ')+fmt(n.t2):'')+' ['+T(n.cat)+T('، ')+(n.pri==='must'?T('لازم'):T('لو ينفع'))+']'+(n.version!==cur.id&&ver?T(' (على ')+ver.label+')':'')+(n.kind==='scene'&&sc?T(' مشهد: ')+sc.name:'')+(l?T(' السطر: ')+(l.en||l.ar):'')+': '+(n.text||(n.audio?T('نوت صوتية من غير نص (الملف عندي)'):T('رسمة على الصورة من غير كلام')))+(n.audio&&n.text?T(' (فيه تسجيل صوتي)'):'')+(n.shapes&&n.shapes.length?T(' (فيه رسم على الصورة)'):''))});
  if(cur.user&&cur.scriptText.trim())out.push('',T('السكريبت:'),cur.scriptText.trim());
  return out.join('\n')}
$('b-copy').addEventListener('click',function(){if(!cur)return;$('k-text').value=claudeMessage();panel('copybox');window.scrollTo({top:0})});
$('k-close').addEventListener('click',function(){panel(null)});
$('k-copy').addEventListener('click',function(){copyText($('k-text'))});

/* ---------- projects ---------- */
function meta(ep){var o={},a=info[ep]||{},b=saved_info[ep]||{};for(var k in a)o[k]=a[k];for(var k2 in b)o[k2]=b[k2];return o}
function thumbUrl(m){return m.thumbAsset?blobUrl(m.thumbAsset):m.thumb||''}
function versionsOf(ep){return versions.filter(function(x){return x.episode===ep})}
function renderProjects(){
  var g=$('p-grid');g.textContent='';
  episodes().forEach(function(x){
    var m=meta(x.episode),list=versionsOf(x.episode),c=btn('','card',function(){openProject(x.episode)}),src=thumbUrl(m);
    if(src){var im=el('img');im.src=src;im.alt='';c.appendChild(im)}else c.appendChild(el('span','ph',(m.name||x.episodeName).charAt(0)));
    c.appendChild(el('span',null,m.name||x.episodeName));c.appendChild(el('small',null,list.length+T(' نسخة، آخرها: ')+list[list.length-1].label));
    c.setAttribute('aria-pressed',String(openEp===x.episode));g.appendChild(c)})}
function fillProject(){
  var ep=openEp,m=meta(ep),list=versionsOf(ep);if(!list.length){$('p-detail').hidden=true;return}
  $('p-detail').hidden=false;$('p-name').textContent=m.name||list[0].episodeName;
  var vs=$('p-vers');vs.textContent='';
  list.forEach(function(x){vs.appendChild(btn(x.label||x.episodeName,'',function(){loadVersion(x.id,false);panel(null)}))});
  var src=thumbUrl(m),im=$('p-thumb');im.hidden=!src;if(src)im.src=src;else im.removeAttribute('src');
  $('p-title').value=m.title||'';$('p-desc').value=m.description||'';$('p-tags').value=m.tags||'';
  $('p-files').hidden=!m.files;$('p-files').textContent=m.files||'';
  $('p-save').hidden=!db;syncClean()}
function openProject(ep){openEp=ep;$('p-img').value='';fillProject();renderProjects();$('p-detail').scrollIntoView({block:'nearest',behavior:'smooth'})}
$('b-proj').addEventListener('click',function(){if(!cur)return;openEp=cur.episode;renderProjects();fillProject();panel('projbox');window.scrollTo({top:0});refreshUsage()});
$('p-close').addEventListener('click',function(){panel(null)});
function saveProject(extra,msg){
  var ep=openEp,m=meta(ep),body={name:m.name||'',title:$('p-title').value,description:$('p-desc').value,tags:$('p-tags').value,thumbAsset:m.thumbAsset||null,updated:Date.now()};
  for(var k in extra)body[k]=extra[k];
  return db.collection('projects').doc(ep).set(body).then(function(){saved_info[ep]=body;renderProjects();if(openEp===ep)fillProject();toast(msg)}).catch(function(){toast(T('ما اتحفظش، جرّب تاني'))})}
$('p-save').addEventListener('click',function(){if(db&&openEp)saveProject({},T('اتحفظ'))});
$('p-img').addEventListener('change',function(){
  var f=this.files[0];if(!f||!db||!openEp)return;
  if(f.size>10*1024*1024){toast(T('الصورة أكبر من 10MB'));return}
  assetsApi.then(function(a){if(!a){toast(T('رفع الصور مش متاح هنا'));return}
    return a.upload(f).then(function(up){return saveProject({thumbAsset:up.id},T('الصورة اتحفظت'))})}).catch(function(){toast(T('الصورة ما اترفعتش'))})});
[].forEach.call(document.querySelectorAll('[data-copy]'),function(b){b.addEventListener('click',function(){copyText($(b.getAttribute('data-copy')))})});
function copyText(t){
  function old(){t.focus();t.select();var ok=false;try{ok=document.execCommand('copy')}catch(e){}toast(ok?T('اتنسخت'):T('حدد النص وانسخه بإيدك'))}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t.value).then(function(){toast(T('اتنسخت'))}).catch(old);else old()}
$('p-make').addEventListener('click',function(){
  var ep=openEp,m=meta(ep),list=versionsOf(ep);if(!list.length)return;var x=list[list.length-1];
  var out=[T('عايز creative جديد من مشروع على سيستم المونتاج.'),T('المشروع: ')+(m.name||x.episodeName)+' (episode: '+ep+')',T('النوع: ')+$('p-kind').value,T('النسخة الأساسية: ')+(x.label||'')+' (version: '+x.id+')'];
  if($('p-title').value)out.push(T('العنوان: ')+$('p-title').value);
  if($('p-desc').value)out.push('',T('الوصف:'),$('p-desc').value);
  if(x.user){out.push('',T('ملف الفيديو: ')+x.fileName+(x.asset?T(' (مرفوع على السيستم)'):T(' (على جهازي، هرفقه)')));if(x.scriptText.trim())out.push('',T('السكريبت:'),x.scriptText.trim())}
  else out.push(T('السكريبت: ملف ')+x.script+T(' جوه صفحة السيستم.'));
  if(m.files)out.push(m.files);
  out.push('',T('المطلوب: ابني على النسخة دي، وما تغيرش السكريبت ولا الشخصيات. وريني الفكرة الأول وما تنفذش غير لما أوافق.'));
  $('k-text').value=out.join('\n');panel('copybox');window.scrollTo({top:0})});

/* ---------- saved data ---------- */
function noDb(){dbState='off';banner(T('المتصفح مانع التخزين، فمفيش حاجة هتتحفظ.'));renderNotes()}
if(!use)noDb();else use('db').then(function(d){
  if(!d){noDb();return}
  db=d;if(draft)renderComposer();
  var slow=setTimeout(function(){banner(T('الملاحظات المحفوظة لسه ما ظهرتش.'))},10000);
  db.collection('notes').onSnapshot(function(snap){
    notes=snap.docs.map(function(x){var o=Object.assign({},x.data());o.id=x.id;return o});
    if(!snap.metadata.fromCache){dbState='ready';clearTimeout(slow);banner('')}
    if(cur){renderNotes();drawTimeline();if(script)renderScript();paintOverlay();paintHere()}},
    function(e){clearTimeout(slow);banner(T('مش قادر أقرا الملاحظات (')+e.code+').')});
  $('b-add').hidden=false;
  db.collection('versions').onSnapshot(function(snap){
    added=snap.docs.map(function(x){var o=x.data();return {id:x.id,user:true,episode:o.episode||x.id,episodeName:o.episodeName||T('فيديو'),label:o.label||'',video:o.asset?blobUrl(o.asset):null,asset:o.asset||null,fileName:o.fileName||'',scriptText:o.scriptText||'',created:o.created||0}})
      .sort(function(a,b){return a.created-b.created});
    mergeVersions();
    if(cur&&cur.user){var same=versions.filter(function(x){return x.id===cur.id})[0];
      if(same){var changed=same.scriptText!==cur.scriptText;cur=same;$('ver').value=cur.id;if(changed)showScript(parseScript(cur.scriptText));syncDel()}}
    openNewest()},function(){});
  db.collection('removed').onSnapshot(function(snap){
    removed={};snap.docs.forEach(function(x){removed[x.id]=true});
    if(!base.length)return;mergeVersions();
    if(cur&&removed[cur.id]){cur=null;mergeVersions();loadVersion(versions[versions.length-1].id,false)}else if(cur)syncDel();
    if(!$('projbox').hidden){renderProjects();fillProject()}},function(){});
  db.collection('projects').onSnapshot(function(snap){
    saved_info={};snap.docs.forEach(function(x){saved_info[x.id]=x.data()});
    if(!$('projbox').hidden)renderProjects()},function(){});
  db.collection('approvals').onSnapshot(function(snap){
    approvals={};snap.docs.forEach(function(x){if(x.data().ok)approvals[x.id]=true});
    if(cur&&script){renderScript();drawTimeline();renderNotes()}},function(){});
});

/* ---------- tell Claude ---------- */
if(use)use('room').then(function(room){
  var send=$('send'),note=$('sendnote');
  Promise.resolve(room&&room.canSendToClaudeSession?room.canSendToClaudeSession():'off').catch(function(){return 'off'}).then(function(can){
    send.hidden=can!=='available';
    var deliver=window.MessageEvent&&'userActivation' in MessageEvent.prototype?'send':'stage';
    send.onclick=function(){note.textContent='';
      var n=mine().filter(function(x){return x.status==='open'}).length;
      room.sendToClaudeSession({choice:T('خلصت المراجعة'),version:cur&&cur.id,openNotes:n},{deliver:deliver})
        .then(function(){note.textContent=T('بص على المحادثة.')}).catch(function(){note.textContent=T('ممكن ما وصلتش. اكتبلي: خلصت المراجعة.')})}})});
})();
