/* Norrsken : réglages, programmes d'origine et lecture d'un backup de Nord Stage 4.
   Tables de lecture du fichier : ns4decode, © 2024 Randy, © 2025 guyd789 & Randy, licence MIT (texte dans CREDITS.txt), via Norrbro. */
(()=>{
const LAYERS=[{k:'org',n:'Orgue A'},{k:'org',n:'Orgue B'},{k:'pia',n:'Piano A'},{k:'pia',n:'Piano B'},{k:'syn',n:'Synthé A'},{k:'syn',n:'Synthé B'},{k:'syn',n:'Synthé C'}];
const DV=['Libre','1/1','1/2','1/4','1/4 T','1/8','1/8 T','1/16','1/16 T','1/32','4/1','4/1 T','2/1','2/1 T','1/1 T','1/2 T','1/32 T','1/64'],
  SY=['Libre','1/1','1/2','1/4','1/8 pt','1/4 T','1/8','1/16 pt','1/8 T','1/16','1/4 pt','1/2 T','1/4 S','1/8 S','1/16 S','1/16 T','1/32','1/32 T','1/64'];
const FX={m1:0,m1sync:0,m1rate:.55,m1amt:.6,m2:0,m2rate:.4,m2amt:.5,eq:0,amp:0,drive:.2,bass:.5,mid:.5,midf:.45,treb:.5,cp:0,comp:.4,cpf:0,dl:0,dtime:.68,dsync:0,dfb:.35,dmix:.25,dpp:0,dana:0,rv:0,rty:1,rmix:.3,rtone:0,m1v:0,m2v:0,ampv:0,dfl:0,dfx:0,dfv:0,rvv:0};
const BASE={on:0,vol:.7,pan:.5,oct:0,sus:1,bnd:2,aux:0,zones:[1,1,1,1]};
const DEF={
  org:{...BASE,bnd:0,...FX,eq:1,amp:5,drive:.15,model:0,d0:8,d1:8,d2:8,d3:0,d4:0,d5:0,d6:0,d7:0,d8:0,cv:0,perc:0,pthird:0,pfast:1,psoft:0,click:.4,pre:1},
  pia:{...BASE,bnd:0,...FX,model:0,timb:0,touch:0,uni:0,dync:0,softrel:0,reson:1,reso:.5,pno:0},
  syn:{...BASE,...FX,osc:0,wav:1,dig:0,alg:0,smp:'cordes',ctrl:0,int:0,det:.3,fine:0,uni:0,mode:0,glide:0,ft:1,cut:.75,res:.15,fenv:.5,ktrk:1,velf:0,fdrv:0,vela:2,aa:.05,ad:.5,as:.8,ar:.3,ma:0,md:.45,ms:0,mr:.3,menvc:0,menvp:0,oa:0,od:.4,or:.3,oamt:0,opit:0,ovel:0,vrate:.6,vdly:.7,prio:0,sopt:0,sbr:0,lfow:0,lforate:.55,lfosync:0,lfoamt:0,lfodst:0,vib:0,vsrc:1,arp:0,adir:1,arpm:0,arpz:0,arpk:1,arpdiv:5,arprate:.45,arpr:0,gate:.6,arpp:0,arpl:16,pacc:Array(16).fill(0),pdur:Array(16).fill(0),ppan:Array(16).fill(0),hold:0,hx:0,ext:0,touch:0}};
const WAV=['Triangle','Scie','Impulsion','Synchro','Super scie','Double scie','Bruit','Sinus'],DIG=['Voix','Verre','Orgue','Métal','Anche','Creux','Nasal','Cordes'],FMN=['1:1','1:2','1:3','1:½','1:3,5','Cloche 14','Cloche 7','Double 5'];
const SMP=[['cordes','Cordes'],['violoncelles','Violoncelles'],['cor','Cor'],['trompette','Trompette'],['flute','Flûte'],['clarinette','Clarinette'],['tuyaux','Orgue d\'église'],['marimba','Marimba'],['glock','Glockenspiel'],['tines','Tines'],['droit','Piano droit']];
const PIA=[[0,'Piano à queue'],[1,'Piano droit'],[2,'Tines 1977'],[3,'Anches'],[4,'Électrique FM'],[5,'Clavi'],[6,'Marimba'],[7,'Glockenspiel']];
const DB=[["16'","5⅓'","8'","4'","2⅔'","2'","1⅗'","1⅓'","1'"],["16'","8'","4'","2'","II","III","IV","Doux","Brillant"],["Basse 16","Cordes 16","Flûte 8","Htbois 8","Tromp. 8","Cordes 8","Flûte 4","Cordes 4","2⅔'"],["16'","8'","5⅓'","4'","2⅔'","2'","1⅗'","1⅓'","1'"],["16'","8'","Bourdon","5⅓'","4'","2⅔'","2'","1⅓'","1'"],["16'","8'","","","","","","",""]];

/* un programme : p[7] réglages (seulement ce qui diffère du départ), m[7] morphings, deux scènes */
const full=x=>{const p=LAYERS.map((l,i)=>{const q={...structuredClone(DEF[l.k]),...structuredClone(x.p?.[i]||{})};if(q.arp===5){q.arp=1;q.arpm=1}if(q.arp)q.adir=q.arp;if(q.arprng!=null){q.arpr=cl(q.arprng/4);delete q.arprng}return q});const on=p.map(q=>q.on),vol=p.map(q=>q.vol);
  return{n:x.n||'Sans nom',c:x.c||'',id:x.id||'',bpm:x.bpm||120,rot:x.rot??1,split:x.split||[null,null,null],xf:x.xf||[0,0,0],p,m:LAYERS.map((_,i)=>structuredClone(x.m?.[i]||{})),sc:x.sc?structuredClone(x.sc):[{on:[...on],vol:[...vol]},{on:[...on],vol:[...vol]}],cur:x.cur||0,note:x.note||'',tr:x.tr||0,fx:x.fx??1,gl:[...(x.gl||[0,0,0])],fs:[...(x.fs||[0,0])],ml:[...(x.ml||[0,0,0])],rm:[...(x.rm||[0,0,0])],ang:x.ang||0}};
const slim=x=>({...x,p:x.p.map((q,i)=>Object.fromEntries(Object.entries(q).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(DEF[LAYERS[i].k][k]))))});
const P=(n,c,p,o={})=>({n,c,p,...o}),R=(rty,rmix)=>({rv:1,rty,rmix});
const orgue=(s,o={})=>({on:1,...Object.fromEntries([...s].map((c,i)=>['d'+i,+c])),...o});
const USINE=[
P('Grand de scène','Piano',{2:{on:1,vol:.78,...R(2,.22)}}),
P('Tines et chorus','Piano électrique',{2:{on:1,model:2,vol:.74,eq:1,amp:2,drive:.12,treb:.58,m2:4,m2rate:.4,m2amt:.45,...R(1,.2)}},{m:{2:{m1amt:[null,null,null]}}}),
P('Anches saturées','Piano électrique',{2:{on:1,model:3,vol:.7,eq:1,amp:3,drive:.42,m1:1,m1rate:.75,m1amt:.35,...R(0,.18)}},{m:{2:{drive:[.8,null,null]}}}),
P('Trois tirettes','Orgue',{0:orgue('888000000',{cv:6,perc:1,pthird:1,...R(1,.16)})}),
P('Gospel à fond','Orgue',{0:orgue('888888888',{cv:6,drive:.42,...R(2,.2)})},{rot:2}),
P('Jazz velours','Orgue',{0:orgue('838000000',{cv:5,perc:1,pthird:1,psoft:1,drive:.08,...R(0,.2)})},{rot:1}),
P('Transistor 66','Orgue',{0:orgue('068600457',{model:1,amp:3,drive:.35,...R(5,.22)})}),
P('Nef','Orgue',{0:orgue('688606040',{model:3,eq:0,...R(4,.45)})}),
P('Grand et cordes','Couches',{2:{on:1,vol:.75,...R(2,.22)},4:{on:1,osc:3,smp:'cordes',vol:.5,aa:.45,ar:.6,cut:.85,...R(3,.4)}},{m:{4:{vol:[.78,null,null]}}}),
P('Clavi funk','Clavi',{2:{on:1,model:5,vol:.72,eq:1,amp:4,drive:.15,m1:5,m1amt:.55,cp:1,comp:.5}}),
P('Ballade FM','Piano électrique',{2:{on:1,model:4,vol:.72,m2:5,m2rate:.35,m2amt:.4,...R(3,.35)}}),
P('Nappe boréale','Synthé',{4:{on:1,wav:4,ctrl:.45,vol:.62,aa:.62,ar:.72,as:1,cut:.58,res:.12,lfoamt:.18,lforate:.16,...R(3,.5)},5:{on:1,osc:1,dig:0,ctrl:.3,oct:1,vol:.36,aa:.7,ar:.75,cut:.7,dl:1,dsync:4,dfb:.5,dmix:.3,dpp:1,...R(4,.5)}},{m:{4:{cut:[.92,null,null]}}}),
P('Cuivres 82','Synthé',{4:{on:1,wav:5,ctrl:.8,det:.35,vol:.66,cut:.42,fenv:.82,ma:.3,md:.6,ms:.45,aa:.2,ar:.35,m2:4,m2amt:.5,...R(2,.25)}}),
P('Solo qui chante','Synthé',{4:{on:1,wav:1,ctrl:.15,mode:2,glide:.42,vol:.66,cut:.62,res:.3,fenv:.65,md:.5,as:1,vib:0,dl:1,dsync:5,dfb:.35,dmix:.24,dana:1,...R(2,.2)}},{m:{4:{vib:[.6,null,.5]}}}),
P('Basse ronde','Basse',{4:{on:1,wav:2,ctrl:.1,mode:1,oct:-1,vol:.76,cut:.36,res:.22,fenv:.74,md:.35,ms:.1,fdrv:1,as:.75,ar:.15,cp:1,comp:.4}}),
P('Basse et tines','Partage',{2:{on:1,model:2,vol:.72,zones:[0,1,1,1],m2:1,m2rate:.3,m2amt:.6,...R(1,.2)},4:{on:1,wav:0,ctrl:.4,mode:1,zones:[1,0,0,0],vol:.78,cut:.5,ar:.15,cp:1}},{split:[60,null,null]}),
P('Séquence polaire','Synthé',{4:{on:1,wav:2,ctrl:.3,arp:3,arpdiv:7,arprng:1,vol:.62,cut:.5,res:.35,fenv:.72,md:.32,as:.4,ad:.4,ar:.25,dl:1,dsync:7,dfb:.5,dmix:.32,dpp:1,...R(3,.32)}},{bpm:118,m:{4:{cut:[.85,null,null]}}}),
P('Cloches de glace','Synthé',{4:{on:1,osc:2,alg:4,ctrl:.52,vol:.6,aa:0,ad:.72,as:0,ar:.68,cut:.95,md:.62,dl:1,dsync:4,dfb:.4,dmix:.25,dpp:1,...R(4,.45)}}),
P('Orchestre','Orchestre',{4:{on:1,osc:3,smp:'cordes',vol:.68,aa:.3,ar:.5,cut:.95,...R(3,.35)},5:{on:0,osc:3,smp:'cor',vol:.55,aa:.25,ar:.45,cut:.95,...R(3,.35)},6:{on:0,osc:3,smp:'flute',oct:1,vol:.4,aa:.25,ar:.4,cut:.95,...R(3,.35)}},{sc:[{on:[0,0,0,0,1,0,0],vol:[.7,.7,.7,.7,.68,.55,.4]},{on:[0,0,0,0,1,1,1],vol:[.7,.7,.7,.7,.68,.55,.4]}]}),
P('Pompe à minuit','Synthé',{4:{on:1,wav:4,ctrl:.6,vol:.66,cut:.75,as:1,ar:.35,m1:6,m1sync:3,m1amt:.85,...R(2,.3)}},{bpm:124}),
P('Marimba et souffle','Couches',{2:{on:1,model:6,vol:.78,dl:1,dsync:5,dfb:.3,dmix:.2,dpp:1,...R(1,.25)},4:{on:1,osc:3,smp:'flute',vol:.35,aa:.4,ar:.5,cut:.8,...R(3,.4)}}),
P('Droit du salon','Piano',{2:{on:1,model:1,vol:.76,timb:1,softrel:1,pno:1,...R(0,.22)}}),
P('Motif de verre','Synthé',{4:{on:1,osc:1,dig:1,ctrl:.3,arp:3,adir:3,arpdiv:7,arprng:1.5,arpp:1,arpl:16,pacc:[1,0,0,1,0,0,1,0,1,0,0,1,0,0,1,0],pdur:[0,3,0,0,3,0,0,3,0,3,0,0,1,1,0,3],ppan:[0,1,0,2,0,1,0,2,0,1,0,2,0,1,0,2],vol:.82,aa:0,ad:.42,as:.2,ar:.35,cut:.72,fenv:.6,md:.4,velf:1,dl:1,dsync:4,dfb:.55,dmix:.35,dfx:5,dfl:1,...R(4,.35)}},{bpm:112,m:{4:{arpr:[.75,null,null]}}}),
P('Rideau découpé','Synthé',{4:{on:1,wav:4,ctrl:.5,uni:1,arp:1,arpm:2,arpdiv:7,arprng:3,arpp:1,arpl:16,pacc:[1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,1],pdur:[0,0,3,0,0,3,0,0,3,0,0,3,0,0,2,0],ppan:Array(16).fill(0),vol:.78,aa:.2,ar:.55,as:1,cut:.62,res:.2,m2:5,m2amt:.5,dl:1,dsync:4,dfb:.45,dmix:.28,dfx:1,...R(3,.42)}},{bpm:120,m:{4:{cut:[.9,null,null]}}})];

/* ---------- lecture d'un backup .ns4b, d'un .ns4p ou de la copie zip de Norrbro ---------- */
const N4=