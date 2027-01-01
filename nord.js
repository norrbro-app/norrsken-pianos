/* Lien avec le Nord Stage 4, en lecture seule.
   1. lecture des programmes par le câble USB : échange décrit par le projet OpenNord, déjà employé par Norrbro ;
   2. suivi en direct : programme choisi, couches et boutons bougés, d'après les messages MIDI du clavier.
   Rien n'est jamais écrit ni modifié sur le clavier. */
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

/* un emplacement vide : l'état de départ du Stage 4, piano A seul, tout le reste à sa valeur d'origine.
   Établi d'après les valeurs que gardent les couches jamais touchées d'un programme. */
const VIDE='AAABOSwhRwArQgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAANIikJBAAAAAAABEn+/v7//f39/WtsAAAAAVsgANQCAAXhCEQhCIQhEIQgEIQCEIBCEAhCAQhAAACAAADUAgAF4QhEIQiEIRCEIBCEAhCAQhAIQgEIQAAAgAANiA/v7/Af39/BAf39/gP7+/gAAAEB/f38A/v7+C+KwB//v/9//wH9/fwgP7+/gTP7+/jAAAAAAwn+/v7//f39/AAAAALUEAEgUJU8AAAAAALkEAEgUJU9oAAAAA2ID+/v8B/f38EB/f3+A/v7+AAAAQH9/fwD+/v4L4rAH/+//3//Af39/CA/v7+BM/v7+MAAAAANiA/v7/Af39/BAf39/gP7+/gAAAEB/f38A/v7+C+KwB//v/9//wH9/fwgP7+/gTP7+/jAAAAAB4If7+/v/9/f3/+/v7+AAAAAAAAAAAAAAAAEAAAAAAygZA5T2zUFCMAAD4MAAACDgAP7+/g2f39/YAAAAAAAAAAAAAAAAAP7+/gH9/fwYAAAAAygZA5T2zUFCMAAD4MAAACDgAP7+/g2f39/YAAAAAAAAAAAAAAAAAP7+/gH9/fwYAAAAAygZA5T2zUFCMAAD4MAAACDgAP7+/g2f39/YAAAAAAAAAAAAAAAAAP7+/gH9/fwYAAAAAvAAEAf39/AAAB2AAPDw8ABAf39/QP7+/iv4AP9/f38A/v7+AB/f38BDAMpkAAAAAvAAEAf39/AAAB2AAPDw8ABAf39/QP7+/iv4AP9/f38A/v7+AB/f38BDAMpkAAAAAvAAEAf39/AAAB2AAPDw8ABAf39/QP7+/iv4AP9/f38A/v7+AB/f38BDAMpkAAAAA2ID+/v8B/f38EB/f3+A/v7+AAAAQH9/fwD+/v4L4rAH/+//3//Af39/CA/v7+BM/v7+MAAAAANiA/v7/Af39/BAf39/gP7+/gAAAEB/f38A/v7+C+KwB//v/9//wH9/fwgP7+/gTP7+/jAAAAADYgP7+/wH9/fwQH9/f4D+/v4AAABAf39/AP7+/gvisAf/7//f/8B/f38ID+/v4Ez+/v4wAAAAA=';
const vierge=()=>{const b=new Uint8Array(868);b.set(Uint8Array.from(atob(VIDE),c=>c.charCodeAt(0)),44);return b};

/* ---------- suivi en direct ---------- */
const B=Reg.B,rd=(b,w,o)=>{let v=0;for(let k=o;k<o+w;k++)v=v*2+(b[k>>3]>>7-(k&7)&1);return v},wr=(b,w,o,v)=>{for(let k=0;k<w;k++){const p=o+k,m=128>>(p&7);if(v>>w-1-k&1)b[p>>3]|=m;else b[p>>3]&=~m}};
/* contrôleur ou réglage NRPN vers la case du programme (numéros : midi.guide et ns4mcp, comme dans Norrbro) */
const CC={13:'orgA',14:'orgB',34:'piaA',63:'piaB',43:'synA',37:'synB',39:'synC',40:'pa',41:'pb',36:'pc',110:'rdrive',108:'rotor',8:'scene',9:'oon1',2:'oon2',33:'pon1',3:'pon2',42:'son1',5:'son2',80:'ol1',81:'ol2',72:'pl1',88:'pl2',61:'sl1',75:'sl2',
  59:'fc',60:'fr',73:'fea',49:'fa',50:'fde',51:'fre',68:'aa',69:'ad',71:'ar',56:'oc',55:'opc',47:'opf',48:'gl',45:'va',46:'vr',79:'lr',54:'la',74:'arr',76:'arg',
  85:'m1a',86:'m1r',89:'m2a',90:'m2r',93:'dm',94:'dt',95:'df',113:'rea',101:'amd',102:'amb',103:'amm',107:'amf',104:'amh',117:'coa'};for(let i=0;i<9;i++)CC[16+i]='db'+(i+1);
const NR={'2:16':'omodel','2:20':'ovib','2:19':'ovibt','2:18':'operc','2:21':'oph','2:22':'ops','2:23':'opl','2:32':'ptype','2:33':'pmodel','2:34':'pmodel','2:41':'ptim','2:43':'ptouch','2:42':'pdyn','2:40':'puni','3:51':'ft','3:49':'fd','3:50':'fk','3:1':'owt','3:2':'owf','3:3':'owv','3:16':'vm','3:18':'su','3:80':'lw','3:81':'ld','3:72':'arm','3:74':'ard','3:73':'arp',
  '2:64':'m1','2:65':'m1t','2:72':'m2','2:73':'m2t','2:88':'de','2:91':'dp','2:89':'dan','2:104':'re','2:105':'ret','2:80':'am','2:81':'amt','2:96':'co','2:97':'cof'};
const NB={omodel:6,ovibt:6,oph:2,ops:2,opl:2,ptype:6,ptim:6,ptouch:3,pdyn:4,puni:4,ft:6,fd:4,fk:4,owt:4,owf:8,vm:3,su:4,lw:5,ld:4,arm:3,ard:4,m1t:12,m2t:12,ret:12,amt:10},FOC={82:['org',0],83:['org',1],109:['pia',0],112:['pia',1],115:['syn',0],119:['syn',1],31:['fx',0],91:['fxp',0]};
const INCONNU=1; // numéro de son réservé : « choisi sur le Nord, nom inconnu »
const cases=k=>k in B.org?['org',B.org[k]]:k in B.pia?['pia',B.pia[k]]:k in B.syn?['syn',B.syn[k]]:k in B.fx?['fx',B.fx[k]]:null;
class Suivi{
  constructor(b){this.b=Reg.norm(b).slice();this.f={org:0,pia:0,syn:0,fx:0};this.vise()}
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
      case'va':put(k,Math.round(v*50/127));return true}
    const c=cases(k);if(!c)return false;const w=c[1][0];put(k,/^db/.test(k)?Math.round(v*8/127):NB[k]?i:w===1?+(v>0):v);return true}
}
globalThis.Nord={vierge,lireUSB,norrbro,Suivi,Stop,CC,NR,FOC,INCONNU,trame,OP,aUSB:()=>!!navigator.usb};
})();
