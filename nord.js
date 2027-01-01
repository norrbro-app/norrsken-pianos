/* Lien avec le Nord Stage 4.
   Lecture des programmes par USB (rien n'est écrit sur le clavier par ce câble).
   En MIDI, chaque commande circule dans les deux sens : le clavier et la page se suivent. */
(()=>{
/* ---------- lecture par USB ---------- */
const OP={begin:4,end:6,open:12,close:14,read:18,info:30,next:32},PERMIS=new Set(Object.values(OP)); // les seules commandes possibles : aucune ne crée, n'écrit ni n'efface
const T16=new Uint16Array(256);for(let n=0;n<256;n++){let a=n<<8;for(let i=0;i<8;i++)a=a&0x8000?(a<<1^0x1021)&0xffff:a<<1&0xffff;T16[n]=a}
const crc=d=>{let c=0xffff;for(const x of d)c=(c<<8&0xff00)^T16[(c>>>8^x)&255];return c};
class Stop extends Error{}
const MUET='Le Nord ne répond plus. Débranche-le, rebranche-le, puis recommence.';let mort=false,dev=null,itf=0,out=3,inp=2;
function trame(op,mots){if(!PERMIS.has(op))throw new Stop('Commande refusée.');const n=18+mots.length*4,b=new Uint8Array(n),v=new DataView(b.buffer);[n,12,10,op,...mots].forEach((w,i)=>v.setUint32(i*4,w>>>0));v.setUint16(n-2,crc(b.subarray(0,n-2)));return b}
async function ask(op,...mots){
  if(mort)throw new Stop(MUET);let t;const fin=new Promise((_,no)=>t=setTimeout(()=>{mort=true;no(new Stop(MUET))},6000));
  let r;try{r=await Promise.race([dev.transferOut(out,trame(op,mots)).then(()=>dev.transferIn(inp,8192)),fin])}finally{clearTimeout(t)}
  const d=new Uint8Array(r.data.buffer,r.data.byteOffset,r.data.byteLength),v=new DataView(d.buffer,d.byteOffset,d.byteLength);
  if(d.length<18||v.getUint32(0)!==d.length||v.getUint16(d.length-2)!==crc(d.subarray(0,d.length-2))||v.getUint32(12)!==(op|1)){mort=true;throw new Stop('Réponse inattendue du Nord. Débranche-le, rebranche-le, puis recommence.')}
  const p=d.subarray(16,d.length-2),w=i=>i*4+4<=p.length?v.getUint32(16+i*4):0;return{p,w,ok:w(0)===0,etat:w(0)}}
async function ouvre(){
  if(!navigator.usb)throw new Stop('Ce navigateur ne sait pas lire en USB. Utilise Chrome ou Edge, sur un ordinateur.');
  const nord=d=>d.vendorId===0x0ffc;
  try{dev=(await navigator.usb.getDevices()).find(nord)||await navigator.usb.requestDevice({filters:[{vendorId:0x0ffc}]})}
  catch(e){throw new Stop(e.name==='NotFoundError'?'Aucun Nord choisi. S\'il n\'était pas dans la liste, vérifie qu\'il est allumé et relié en USB.':'Le navigateur refuse l\'accès USB.')}
  if(dev.productId!==0x2e){dev=null;throw new Stop('Cet appareil n\'est pas un Nord Stage 4.')}
  try{await dev.open();if(!dev.configuration)await dev.selectConfiguration(1);
    for(const i of dev.configuration.interfaces){const a=i.alternate||i.alternates[0],e=a.endpoints.filter(e=>e.type==='bulk'),o=e.find(e=>e.direction==='out'),n=e.find(e=>e.direction==='in');if(o&&n&&a.interfaceClass!==1){itf=i.interfaceNumber;out=o.endpointNumber;inp=n.endpointNumber;break}}
    await dev.claimInterface(itf)}catch{await ferme();throw new Stop('Le Nord est occupé. Ferme Nord Sound Manager, puis recommence.')}}
async function ferme(){const d=dev;dev=null;if(!d)return;try{await d.releaseInterface(itf)}catch{}try{await d.close()}catch{}}
/* parcourt une zone du clavier : noms, et contenu si « contenu » donne le type attendu */
async function zone(p,contenu,pas){
  let r=await ask(OP.begin,p);if(r.etat===18){await ask(OP.end);r=await ask(OP.begin,p)}
  if(!r.ok){await ask(OP.end).catch(()=>{});return[]}
  const l=[];try{let bank=0,cur=0xffffffff;
    while(bank<64&&l.length<2000){const n=await ask(OP.next,bank,cur,0);if(n.w(0)===1){bank=n.w(1)+1;cur=0xffffffff;continue}if(n.w(0)!==0)break;
      const i=await ask(OP.info,n.w(1),n.w(2));cur=n.w(2);if(!i.ok)continue;const t=i.w(4),e={bank:n.w(1),slot:n.w(2),size:i.w(3),type:String.fromCharCode(t>>>24,t>>>16&255,t>>>8&255,t&255),name:new TextDecoder().decode(i.p.subarray(36,36+i.w(8))).replace(/\0.*$/,'').trim()};
      if(contenu&&e.type!==contenu)return[];if(!contenu||e.size>0&&e.size<65536)l.push(e)}
    if(contenu)for(const[k,e]of l.entries()){pas?.(k+1,l.length);if(!(await ask(OP.open,e.bank,e.slot)).ok)continue;const b=new Uint8Array(44+e.size);let o=0; // 44 octets d'en-tête, comme dans un fichier .ns4p
      try{while(o<e.size){const r=await ask(OP.read,e.bank,e.slot,o,Math.min(4096,e.size-o)),x=r.p.subarray(20,20+e.size-o);if(!r.ok||!x.length)throw new Stop(`Lecture interrompue sur « ${e.name} ».`);b.set(x,44+o);o+=x.length}}finally{if(!mort)await ask(OP.close,e.bank,e.slot)}
      e.b=b}
  }finally{if(!mort)await ask(OP.end).catch(()=>{})}return l}
/* rend { progs:[{id,n,b}], noms:[…] } ; les noms des sons viennent en dernier : s'ils manquent, les programmes sont déjà là */
async function lireUSB(dit){
  mort=false;await ouvre();try{dit('Lecture du Nord…');const P=(await zone(6,'ns4p',(i,n)=>{if(i%8===1)dit(`Lecture des programmes, ${i} sur ${n}`)})).filter(e=>e.b&&e.bank<8&&e.slot<64),L=(await zone(10,'ns4l')).filter(e=>e.b&&e.bank===0&&e.slot<8);
    const noms=[];try{dit('Lecture des noms de tes sons…');for(const p of[1,5])noms.push(...(await zone(p)).map(e=>e.name))}catch{}
    return{progs:[...P.map(e=>({id:`nord-${e.bank}-${e.slot}`,n:e.name,b:e.b})),...L.map(e=>({id:'nord-L-'+e.slot,n:e.name,b:e.b}))],noms}}finally{await ferme()}}

/* ---------- ce que Norrbro a déjà lu, sur cet appareil ---------- */
const lit=(k,d)=>{try{return JSON.parse(localStorage.getItem('nord.'+k))??d}catch{return d}};
function norrbro(){const raw=lit('raw',{}),N=lit('progs',{}),V=lit('live',{}),l=[];for(const k in raw)try{const v=k[0]==='L',i=+(v?k.slice(1):k),b=Uint8Array.from(atob(raw[k]),c=>c.charCodeAt(0));if(!(i>=0&&i<(v?8:512))||b.length<868)continue;l.push({id:v?'nord-L-'+i:`nord-${i>>6}-${i&63}`,n:(v?V[i]:N[i]?.[0])||'Sans nom',b})}catch{}return l}

/* ---------- suivi en direct ---------- */
const B=Reg.B,rd=(b,w,o)=>{let v=0;for(let k=o;k<o+w;k++)v=v*2+(b[k>>3]>>7-(k&7)&1);return v},wr=(b,w,o,v)=>{for(let k=0;k<w;k++){const p=o+k,m=128>>(p&7);if(v>>w-1-k&1)b[p>>3]|=m;else b[p>>3]&=~m}};
/* contrôleur ou réglage NRPN vers la case du programme (numéros : midi.guide et ns4mcp, comme dans Norrbro) */
const CC={13:'orgA',14:'orgB',34:'piaA',63:'piaB',43:'synA',37:'synB',39:'synC',40:'pa',41:'pb',36:'pc',110:'rdrive',108:'rotor',8:'scene',9:'oon1',2:'oon2',33:'pon1',3:'pon2',42:'son1',5:'son2',80:'ol1',81:'ol2',72:'pl1',88:'pl2',61:'sl1',75:'sl2',
  59:'fc',60:'fr',73:'fea',49:'fa',50:'fde',51:'fre',68:'aa',69:'ad',71:'ar',56:'oc',55:'opc',47:'opf',48:'gl',45:'va',46:'vr',79:'lr',54:'la',74:'arr',76:'arg',
  12:'ooct',35:'poct',44:'soct',52:'oa',53:'od',57:'or',77:'arun',25:'fgrp',28:'gco',29:'gde',30:'gre',118:'sedit',
  85:'m1a',86:'m1r',89:'m2a',90:'m2r',93:'dm',94:'dt',95:'df',113:'rea',101:'amd',102:'amb',103:'amm',107:'amf',104:'amh',117:'coa'};for(let i=0;i<9;i++)CC[16+i]='db'+(i+1);
const NR={'2:16':'omodel','2:20':'ovib','2:19':'ovibt','2:18':'operc','2:21':'oph','2:22':'ops','2:23':'opl','2:32':'ptype','2:33':'pmodel','2:34':'pmodel','2:41':'ptim','2:43':'ptouch','2:42':'pdyn','2:40':'puni','2:44':'acou','3:51':'ft','3:49':'fd','3:50':'fk','3:1':'owt','3:2':'owf','3:3':'owv','3:16':'vm','3:17':'prio','3:18':'su','3:8':'sbr','3:80':'lw','3:81':'ld','3:72':'arm','3:74':'ard','3:73':'arp','3:75':'arpz','3:64':'velf','3:56':'vela',
  '2:64':'m1','2:65':'m1t','2:72':'m2','2:73':'m2t','2:88':'de','2:91':'dp','2:89':'dan','2:92':'dflt','2:104':'re','2:105':'ret','2:106':'rtone','2:80':'am','2:81':'amt','2:96':'co','2:97':'cof'};
const NB={omodel:6,ovibt:6,oph:2,ops:2,opl:2,ptype:6,ptim:6,ptouch:3,pdyn:4,puni:4,ft:6,fd:4,fk:4,owt:4,owf:8,vm:3,su:4,lw:5,ld:4,arm:3,ard:4,m1t:12,m2t:12,ret:12,amt:10},FOC={82:['org',0],83:['org',1],109:['pia',0],112:['pia',1],115:['syn',0],119:['syn',1],31:['fx',0],91:['fxp',0]};
const INCONNU=1; // numéro de son réservé : « choisi sur le Nord, nom inconnu »
const cases=k=>k in B.org?['org',B.org[k]]:k in B.pia?['pia',B.pia[k]]:k in B.syn?['syn',B.syn[k]]:k in B.fx?['fx',B.fx[k]]:null;
class Suivi{
  constructor(b){var n=typeof Reg.norm==='function'?Reg.norm(b):b;var u=n instanceof Uint8Array?n:Uint8Array.from(n||[]);this.b=u.slice();this.f={org:0,pia:0,syn:0,fx:0};this.vise()}
  get sc(){return rd(this.b,...B.g.scene)}
  vise(){const F=B.foc,s=this.sc+1,b=this.b;this.f.org=rd(b,1,F.org[s]);this.f.pia=rd(b,1,F.pia[s]);this.f.syn=Math.min(2,rd(b,2,F.syn[s]));const k=rd(b,2,F.fxs[1]);this.f.fx=k===0?0:k===1?1+rd(b,1,F.fxp[1]):3+Math.min(2,rd(b,2,F.fxy[1]))}
  /* couche choisie sur le clavier ; rend la section */
  couche(c,v){const s=FOC[c][0],n=s==='fx'?3:s==='org'||s==='pia'||s==='fxp'?2:3,i=v<n?v:Math.floor(v*n/128);if(s==='fxp'){this.f.fx=1+i;return'fx'}this.f[s]=s==='fx'?[0,1+this.f.pia,3+this.f.syn][i]:i;return s}
  /* pose une valeur dans le programme ; rend faux si le réglage n'est pas suivi */
  pose(k,v){const b=this.b,f=this.f;
    if(k==='scene'){wr(b,...B.g.scene,v>63?1:0);this.vise();return true}
    if(/^[ops]l[12]$/.test(k)){const l=B.lay[k],n=1<<l.length,a=lit('learn',{})[k]?.[v],m=typeof a==='string'&&/^[ABC-]+$/.test(a)?[...a].reduce((x,c)=>c==='-'?x:x|1<<'ABC'.indexOf(c),0):v>0&&v<n?v:Math.floor(v*n/128);l.forEach((o,i)=>wr(b,1,o,m>>i&1));return true}
    if(k in B.g){const[w,o]=B.g[k];wr(b,w,o,w===7?v:w===6?Math.max(-30,Math.min(30,Math.round((v-64)/2.1)))&63:k==='rotor'?+(v>63):+(v>0));return true}
    const i=NB[k]?Math.floor(v*NB[k]/128):v,S=f.syn,put=(q,x,j)=>{const[s,d]=cases(q);wr(b,d[0],d[j??f[s]+1],x)};
    switch(k){
      case'ovibt':if(rd(b,B.org.omodel[0],B.org.omodel[f.org+1])!==0&&rd(b,B.org.omodel[0],B.org.omodel[f.org+1])!==5)return false;wr(b,3,874,i);return true;
      case'ptype':case'pmodel':if(k==='ptype')put('ptype',i);put('pid',INCONNU);return true;
      case'ptim':if(rd(b,B.pia.ptype[0],B.pia.ptype[f.pia+1])===3)return false;break;
      case'owt':put('ana',1);put('aty',i);return true;
      case'owf':wr(b,6,[4484,4868,5252][S],i);return true;
      case'owv':wr(b,7,[4490,4874,5258][S],v);return true;
      case'vm':put('mono',+(i===1));put('lega',+(i===2));return true; // sur le fil : Poly, Mono, Legato
      case'opc':put(k,Math.max(-24,Math.min(24,Math.round((v-64)/2)))&63);return true;
      case'opf':case'amb':case'amm':case'amh':put(k,Math.max(-60,Math.min(60,v-64))&127);return true;
      case'va':put(k,Math.round(v*50/127));return true;
      case'ooct':case'poct':case'soct':put(k,(Math.max(-4,Math.min(4,Math.round((v-64)/8))))&15);return true;
      case'oa':wr(b,7,4543+384*S,v);return true;case'od':wr(b,7,4550+384*S,v);return true;case'or':wr(b,7,4557+384*S,v);return true;
      case'gco':wr(b,1,431,+(v>0));return true;case'gde':wr(b,1,432,+(v>0));return true;case'gre':wr(b,1,433,+(v>0));return true;
      case'fgrp':wr(b,1,3204,+(v>0));return true;case'arun':wr(b,1,3383+408*S,+(v>0));return true;
      case'prio':wr(b,2,3327+408*S,Math.min(2,Math.floor(v*3/128)));return true;case'sbr':wr(b,1,4826+384*S,+(v>63));return true;
      case'velf':wr(b,1,4811+384*S,+(v>63));return true;case'vela':wr(b,2,4688+384*S,Math.min(3,Math.floor(v*4/128)));return true;
      case'arpz':wr(b,1,3421+408*S,+(v>63));return true;
      case'acou':{const n=Math.min(3,Math.floor(v*4/128));put('sres',n&1);put('srel',+(n>1));return true}
      case'dflt':case'rtone':return false}
    const c=cases(k);if(!c)return false;const w=c[1][0];put(k,/^db/.test(k)?Math.round(v*8/127):NB[k]?i:w===1?+(v>0):v);return true}
}
/* valeur d'application vers les messages MIDI du Nord (sans le canal : l'octet d'état reste 0xB0) */
function emis(i,k,v,st){
  const o=[],R=x=>Math.max(0,Math.min(127,x+0.5|0)),U=x=>R((+x||0)*127),p=st?.p||[],sc=st?.cur&1||0;
  const cc=(n,x)=>o.push([0xb0,n,R(x)]),nr=(s,x)=>{const[m,l]=s.split(':');o.push([0xb0,99,+m],[0xb0,98,+l],[0xb0,6,R(x)])};
  const qn=(n,idx)=>R(Math.min(127,((+idx)+.5)*128/n|0)),bit=x=>x?127:0;
  const foc=()=>{if(!(i>=0))return;const s=i<2?0:i<4?1:2;cc([[82,83],[109,112],[115,119]][s][sc],i-[0,2,4][s])};
  if(k==='scene'){cc(8,bit(v));return o}if(k==='rot'){cc(108,v>1?127:0);return o}if(k==='gl'){cc([28,29,30][i]??28,bit(v));return o}if(k==='ml'){if(i===2)cc(25,bit(v));return o}
  const avant=o.length;
  if(k==='foc'){foc();return o}
  if(k==='on'){const a=i<2?0:i<4?2:4,n=i<4?2:3,lay=i<2?[80,81]:i<4?[72,88]:[61,75],sec=i<2?[9,2]:i<4?[33,3]:[42,5];let m=0;for(let j=0;j<n;j++)if(p[a+j]?.on)m|=1<<j;cc(lay[sc],m);cc(sec[sc],m?127:0)}
  else if(k==='vol')cc([13,14,34,63,43,37,39][i],st?.volCC?st.volCC(v):U(v));
  else if(/^d\d$/.test(k))cc(16+(+k[1]),v/8*127);
  else if(k==='pan'&&i>=4)cc([40,41,36][i-4],64+(v-.5)*126);
  else if(k==='fenv')cc(73,v*127*7/10);
  else if(k==='dfb')cc(95,v/.9*127);
  else if(k==='rmix')cc(113,v/.85*127);
  else if(k==='glide')cc(48,v/.8*127);
  else if(k==='bass'||k==='mid'||k==='treb')cc({bass:102,mid:103,treb:104}[k],64+(v-.5)*120);
  else if(k==='oct')cc([12,12,35,35,44,44,44][i],64+(+v||0)*8);
  else if(k==='semi')cc(55,64+(+v||0)*2);
  else if(k==='fine')cc(47,64+(+v||0));
  else if(k==='vib')cc(45,U(v));
  else if(k==='model'&&i<2)nr('2:16',qn(6,+v||0));
  else if(k==='model'&&i<4)nr('2:32',qn(6,[0,1,2,2,4,3,5,5][+v]??0));
  else if(k==='ft')nr('3:51',qn(6,{0:0,1:1,2:5,4:4,6:2,7:3}[+v]??1));
  else if(k==='lfodst')nr('3:81',qn(4,{0:0,1:2,2:1}[+v]??0));
  else if(k==='timb')nr('2:41',qn(6,{0:0,1:1,2:3,3:4,4:2,5:5}[+v]??0));
  else if(k==='touch')nr('2:43',qn(3,{0:1,1:2,2:0}[+v]??1));
  else if(k==='adir')nr('3:74',qn(4,Math.max(0,(+v||1)-1)));
  else if(k==='m1'||k==='m2'){const inv=k==='m1'?{0:0,2:0,1:1,3:2,5:3,4:4,6:5}:{0:0,1:0,3:1,4:2,2:3,5:4,6:5};nr(k==='m1'?'2:64':'2:72',bit(v));if(v)nr(k==='m1'?'2:65':'2:73',qn(12,(inv[+v]??0)*2))}
  else if(k==='amp')nr('2:81',qn(10,[0,1,3,5,5,7,8,9][+v]??0));
  else if(k==='rty')nr('2:105',qn(12,({6:0,0:1,1:2,2:3,3:4,4:5}[+v]??2)*2));
  else if(k==='arp'){nr('3:73',bit(v));if(v)nr('3:74',qn(4,Math.max(0,(+v||1)-1)))}
  else if(k==='softrel'||k==='reson')nr('2:44',qn(4,(p[i]?.reson?1:0)|(p[i]?.softrel?2:0)));
  else{
    const C={cut:59,res:60,ctrl:56,lforate:79,lfoamt:54,aa:68,ad:69,ar:71,ma:49,md:50,mr:51,m1rate:86,m1amt:85,m2rate:90,m2amt:89,drive:101,midf:107,comp:117,dtime:94,dmix:93,arprate:74,arpr:76,vrate:46,oa:52,od:53,or:57};
    const N={perc:['2:18',2],pthird:['2:21',2],pfast:['2:22',2],psoft:['2:23',2],dync:['2:42',4],fdrv:['3:49',4],ktrk:['3:50',4],lfow:['3:80',5],mode:['3:16',3],cp:['2:96',2],cpf:['2:97',2],dl:['2:88',2],dpp:['2:91',2],dana:['2:89',2],rv:['2:104',2],eq:['2:80',2],arpz:['3:75',2],arpm:['3:72',3],uni:[i<4?'2:40':'3:18',4]};
    if(C[k]!=null)cc(C[k],U(v));else if(N[k])nr(N[k][0],N[k][1]===2?bit(v):qn(N[k][1],+v||0));
  }
  if(o.length>avant&&i>=0){const f=[];const cc2=(n,x)=>f.push([0xb0,n,R(x)]);const s=i<2?0:i<4?1:2;cc2([[82,83],[109,112],[115,119]][s][sc],i-[0,2,4][s]);return f.concat(o)}
  return o}
globalThis.Nord={lireUSB,norrbro,Suivi,Stop,CC,NR,FOC,INCONNU,trame,OP,emis,aUSB:()=>!!navigator.usb};
})();
