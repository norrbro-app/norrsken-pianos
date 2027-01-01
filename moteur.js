/* Norrsken, moteur audio. Tout le son est calculé ici, dans un AudioWorklet.
   7 couches : 0-1 orgue, 2-3 piano, 4-6 synthé. Chaque couche a sa chaîne d'effets. */
const SR=sampleRate,TAU=Math.PI*2,SUB=32,BL=128;
const clamp=(x,a,b)=>x<a?a:x>b?b:x,mtof=m=>440*2**((m-69)/12),rnd=()=>Math.random()*2-1;
const tanh=x=>{if(x>3)return 1;if(x<-3)return -1;const y=x*x;return x*(27+y)/(27+9*y)};
const exp1=(x,a,b)=>a*(b/a)**clamp(x,0,1);          // bouton 0..1 vers échelle exponentielle
const coef=t=>1-Math.exp(-1/(Math.max(1e-4,t)*SR));  // coefficient d'un lissage à un pôle

/* ce que vaut chaque position d'un bouton du Nord, d'après les valeurs qu'il affiche (ns4decode) */
const ATT=[.0005,.0006,.0007,.0009,.0011,.0013,.0015,.0018,.0021,.0025,.003,.0035,.004,.0047,.0055,.0063,.0073,.0084,.0097,.011,.013,.014,.016,.019,.021,.024,.027,.031,.034,.039,.043,.049,.054,.061,.068,.075,.084,.093,.103,.114,.126,.139,.153,.169,.186,.202,.224,.246,.269,.295,.322,.352,.384,.419,.456,.496,.54,.586,.636,.69,.748,.81,.876,.947,1.02,1.1,1.19,1.28,1.38,1.49,1.6,1.72,1.85,1.99,2.13,2.28,2.45,2.62,2.81,3,3.21,3.43,3.6,3.91,4.17,4.45,4.74,5.05,5.37,5.72,6.08,6.47,6.87,7.3,7.75,8.22,8.72,9.25,9.8,10,11,12,12,13,14,15,15,16,17,18,19,20,21,22,24,25,26,27,29,30,32,34,35,37,39,41,43,45],
  DEC=[.003,.0035,.004,.0046,.0053,.006,.0069,.0079,.009,.01,.012,.013,.015,.017,.019,.021,.023,.026,.029,.033,.036,.041,.045,.05,.055,.061,.068,.075,.082,.091,.1,.11,.12,.132,.144,.158,.173,.188,.206,.224,.244,.265,.288,.313,.34,.368,.399,.432,.467,.505,.545,.588,.634,.683,.736,.792,.851,.915,.983,1.05,1.13,1.21,1.3,1.39,1.49,1.59,1.7,1.82,1.94,2.07,2.21,2.36,2.51,2.67,2.85,3.03,3.22,3.42,3.64,3.86,4.1,4.35,4.61,4.89,5.18,5.49,5.81,6.15,6.5,6.88,7.27,7.68,8.11,8.57,9.04,9.54,10,11,11,12,12,13,14,14,15,16,17,18,19,20,20,22,23,24,25,26,27,29,30,31,33,34,36,38,39,41,43,60],
  DLY=[1.5,1.42,1.36,1.3,1.25,1.2,1.15,1.11,1.07,1.03,1,.952,.909,.87,.833,.79,.75,.732,.714,.698,.682,.667,.652,.638,.625,.612,.6,.588,.577,.566,.556,.546,.541,.536,.531,.526,.522,.517,.513,.508,.504,.5,.496,.492,.488,.484,.48,.476,.472,.469,.465,.462,.458,.455,.451,.448,.444,.441,.438,.435,.432,.428,.423,.417,.411,.405,.4,.395,.39,.385,.38,.375,.366,.357,.349,.341,.333,.326,.319,.313,.306,.3,.289,.278,.268,.259,.25,.238,.227,.217,.198,.188,.179,.17,.163,.156,.15,.144,.139,.134,.129,.125,.119,.114,.109,.104,.099,.094,.083,.075,.068,.063,.058,.054,.05,.047,.044,.042,.04,.037,.034,.031,.03,.028,.026,.024,.022,.02],
  LPT=[0,0,0,0,0,.01,.02,.03,.04,.06,.08,.1,.13,.16,.19,.23,.27,.31,.36,.41,.5,.53,.59,.66,.74,.82,.91,1,1.1,1.2,1.3,1.4,1.5,1.7,1.8,1.9,2,2.2,2.4,2.5,2.7,2.8,3,3.2,3.4,3.6,3.8,4,4.2,4.5,4.8,5,5.2,5.5,5.8,6,6.2,6.5,6.8,7,7.3,7.7,8,8.3,8.7,9,9.3,9.7,10,10.6,11,11.3,11.7,12,12.5,13,13.3,13.7,14,14.5,15,15.5,16,16.5,17,17.5,18,18.5,19,20,20.5,21,21.5,22,22.5,23,24,24.5,25,26,26.5,27,28,28.5,29,30,30.5,31,32,33,33.5,34,35,36,37,37.5,38,39,40,41,42,42.5,43,44,45,46,47,48];
const tb=(T,v)=>{const x=clamp(v,0,1)*127,i=x|0;return T[i]+((T[i+1]??T[i])-T[i])*(x-i)};
const rel=v=>v>.997?45:tb(DEC,v);                                          // la relâche suit la table du déclin
const frq=v=>{const r=clamp(v,0,1)*127;return r<117?440*2**((r-60)/12):11840*2**((r-117)*.1434)},  // coupure : 14 Hz à 32 kHz
  lfoh=v=>523.25*2**((clamp(v,0,1)*127-127)/9),                            // LFO : 0,03 à 523 Hz
  eqh=v=>{const r=clamp(v,0,1)*127;return r<64?200*5**(r/64):1000*8**((r-64)/63)};

/* ---------- tables d'ondes, sans repliement : une version par octave ---------- */
const TN=2048,SIN=new Float32Array(TN+1);for(let i=0;i<=TN;i++)SIN[i]=Math.sin(TAU*i/TN);
const sin=p=>{p-=Math.floor(p);const x=p*TN,i=x|0;return SIN[i]+(SIN[i+1]-SIN[i])*(x-i)};
function table(h,ph=0,hc){ // h(n) : amplitude de l'harmonique n (phase sinus), hc(n) : en cosinus
  const mips=[];let rms=0;
  for(let top=512;top>=1;top>>=1){const t=new Float32Array(TN+1);
    for(let n=1;n<=top;n++){const a=h(n),c=hc?hc(n):0;if(Math.abs(a)+Math.abs(c)<1e-5)continue;if(c)for(let i=0;i<TN;i++)t[i]+=c*SIN[(i*n+TN/4)&(TN-1)];const o=ph?((n*n*ph)%1)*TN|0:0;for(let i=0;i<TN;i++)t[i]+=a*SIN[(i*n+o)&(TN-1)]}
    if(!mips.length){for(let i=0;i<TN;i++)rms+=t[i]*t[i];rms=Math.sqrt(rms/TN)||1}
    for(let i=0;i<TN;i++)t[i]*=.5/rms;t[TN]=t[0];mips.push(t)}
  return mips}
const mip=(T,f)=>{const m=SR/2/f;let i=0,h=512;while(h>m&&i<9){h>>=1;i++}return T[i]};
const rd=(t,p)=>{const x=p*TN,i=x|0;return t[i]+(t[i+1]-t[i])*(x-i)};
const formant=(l,b=.8)=>n=>{let s=0;for(const[c,w,a]of l)s+=a*Math.exp(-(((n-c)/w)**2));return (s+.03/n)*b};
const T={
  sin:table(n=>n===1?1:0),tri:table(n=>n&1?(n%4===1?1:-1)/(n*n):0),saw:table(n=>1/n),sqr:table(n=>n&1?1/n:0),
  voix:table(formant([[1,1,1],[3,1.2,.8],[7,2,.35],[11,2,.2]]),.13),verre:table(n=>[1,0,0,.5,0,0,.4,0,0,0,.3,0,0,0,0,.2][n-1]||0),
  orgue:table(n=>[1,.8,.5,.6,0,.3,0,.45,0,0,0,.2,0,0,0,.25][n-1]||0),metal:table(n=>n%3===1?.9/Math.sqrt(n)*Math.exp(-n/40):.1/n,.31),
  anche:table(n=>(n&1?1:.25)/n**.6*Math.exp(-n/14)),creux:table(n=>n===1?1:n&1?.7/n**.7*Math.exp(-n/22):0),
  nasal:table(n=>n<4?.25:Math.exp(-(((n-7)/4)**2))+.4/n),cordes:table(n=>(1/n**1.1)*(1+.6*Math.sin(n*1.7)),.17),
  ondeA:table(n=>1/n**1.35),ondeB:table(n=>n&1?1/n**.9*Math.exp(-n/18):.12/n),
  vif:table(n=>n**-.62*Math.exp(-n/160)),vifc:table(n=>n&1?n**-.62*Math.exp(-n/160):0),org7:table(n=>[1,.8,.55,.5,0,.4,0,.35,0,0,0,.2,0,0,0,.2][n-1]||0),
  demi:table(n=>n===1?.5:0,0,n=>n&1?0:-.6366/(n*n-1)),para:table(()=>0,0,n=>1/(n*n))};
/* ondes additives du type « Wave » : dosage des harmoniques, refait d'après leur nom (aucune donnée du Nord). « /2 » : une octave plus bas */
const hs=t=>{const o=t.split(',').map(x=>x.split(':').map(Number)),m=new Map(o);return n=>m.get(n)||0},li=(...l)=>n=>l[n-1]||0,tir=t=>{const m=new Map([...t].map((c,i)=>[[1,3,2,4,6,8,10,12,16,20,24,32][i],(+c/8)**1.4]));return n=>m.get(n)||0},alea=n=>{const x=Math.sin(n*12.9898)*43758.5453;return x-Math.floor(x)};
const ADD=[[hs('1:1,4:.6,7:.5,11:.35,17:.2,23:.12'),hs('1:1,4:.45,10:.2'),hs('1:1,3:.5,6:.35,13:.15'),hs('1:1,2:.25,8:.2,15:.08'),hs('1:1,4:.3,9:.08'),hs('2:1,3:.7,4:.6,5:.35,7:.3,9:.2,12:.15')],
  [li(1,.35,.12,.05,.02),li(1,.12,.25,.03,.05),li(1,.04,.55,.05,.35,.05,.2,.08,.12,.05,.08),li(1,.08,.75,.1,.6,.12,.45,.15,.3,.12,.2,.08,.12),li(.7,1,.8,.55,.4,.3,.22,.18,.14,.1,.07,.05),li(.9,1,.9,.7,.35,.45,.3,.25,.2,.12,.1,.08,.05)],
  [...[2,3,4,5,6,7,8].map(k=>n=>n===1?1:n%k?0:.8*k/n),n=>(.25+1.5*alea(n))/n,n=>n**-.6*Math.exp(-n/90),n=>n>1?1/n:0,n=>n&1?n**-.6*Math.exp(-n/90):0,hs('1:.6,6:.5,9:.45,13:.4,18:.35,26:.25,37:.18'),hs('1:.5,8:.5,11:.45,19:.4,27:.35,41:.25,58:.2'),n=>n%9>2?0:.9/Math.sqrt(n)*Math.exp(-n/50)],
  [[tir('888000000'),.5],[tir('838000000'),.5],[tir('888000000'),.5],[tir('888800000'),.5],[tir('888808008'),.5],[tir('008806040'),.5],[tir('800000888'),.5],[tir('888888888'),.5],[tir('888888888765'),.5],n=>n**-1.15*Math.exp(-n/30)],
  [li(1,.3,.12,.05,.02,0,0,0,0,.05),li(1,.5,.35,.2,.1,.05,.03),li(.8,1,.3,.4,.1,.15,0,.08),hs('1:1,2:.2,13:.12,14:.3,15:.12'),hs('1:1,2:.5,3:.3,5:.15,7:.25,9:.12,11:.1'),li(1,.15,.4,.05,.08,0,.12,0,0,0,.06),n=>n**-1.35*(.35+Math.abs(Math.sin(Math.PI*n/8))),n=>n**-.7*Math.abs(Math.sin(Math.PI*n/5.3))*Math.exp(-n/26),n=>n**-.6*Math.abs(Math.sin(Math.PI*n/9.2))*Math.exp(-n/34),n=>n**-.45*Math.abs(Math.sin(Math.PI*n/3.4))*Math.exp(-n/40)]];
const VOIX=['voix','verre','orgue','metal','anche','creux','nasal','cordes'],faites={};
/* une onde n'est calculée qu'au premier programme qui la demande */
function onde(c,w){if(c===5)return[T[VOIX[w]]||T.voix,1];const k=c+'/'+w;if(!faites[k]){const d=ADD[c]?.[w]||ADD[0][0],f=Array.isArray(d)?d[0]:d;faites[k]=[table(f,c===2&&w>6||c===4&&w>5?.37:0),Array.isArray(d)?d[1]:1]}return faites[k]}
/* étages de la modulation de fréquence, de l'algorithme A au E : P est le rapport choisi */
const IV=[[0,0],[0,12],[0,7],[0,19],[0,12,24],[0,12,19]],UNI=[[0],[-1,1],[-1,1,-.5,.5],[-1,1,-.6,.6,-.25,.25]],UD=[0,.07,.12,.18];

/* ---------- briques ---------- */
class SVF{constructor(){this.a=0;this.b=0}
  set(f,q){const g=this.g=Math.tan(Math.PI*clamp(f,16,SR*.46)/SR),k=this.k=1/q;this.a1=1/(1+g*(g+k));this.a2=g*this.a1;this.a3=g*this.a2}
  run(x){const v3=x-this.b,v1=this.a1*this.a+this.a2*v3,v2=this.b+this.a2*this.a+this.a3*v3;this.a=2*v1-this.a;this.b=2*v2-this.b;this.bp=v1;this.hp=x-this.k*v1-v2;return this.lp=v2}
  clr(){this.a=this.b=0}}
class Shelf{constructor(){this.x1=this.x2=this.y1=this.y2=0;this.c=[1,0,0,0,0];this.key=''}
  set(ty,f,db,q=.7){const key=ty+f.toFixed(0)+'/'+db.toFixed(2);if(key===this.key)return;this.key=key;
    const A=10**(db/40),w=TAU*f/SR,c=Math.cos(w),s=Math.sin(w),al=s/(2*q),r=2*Math.sqrt(A)*al;let b0,b1,b2,a0,a1,a2;
    if(ty==='l'){b0=A*((A+1)-(A-1)*c+r);b1=2*A*((A-1)-(A+1)*c);b2=A*((A+1)-(A-1)*c-r);a0=(A+1)+(A-1)*c+r;a1=-2*((A-1)+(A+1)*c);a2=(A+1)+(A-1)*c-r}
    else if(ty==='h'){b0=A*((A+1)+(A-1)*c+r);b1=-2*A*((A-1)+(A+1)*c);b2=A*((A+1)+(A-1)*c-r);a0=(A+1)-(A-1)*c+r;a1=2*((A-1)-(A+1)*c);a2=(A+1)-(A-1)*c-r}
    else{b0=1+al*A;b1=-2*c;b2=1-al*A;a0=1+al/A;a1=-2*c;a2=1-al/A}
    this.c=[b0/a0,b1/a0,b2/a0,a1/a0,a2/a0]}
  run(x){const c=this.c,y=c[0]*x+c[1]*this.x1+c[2]*this.x2-c[3]*this.y1-c[4]*this.y2;this.x2=this.x1;this.x1=x;this.y2=this.y1;return this.y1=y}}
class Line{constructor(sec){let n=1;while(n<sec*SR+8)n<<=1;this.b=new Float32Array(n);this.m=n-1;this.w=0}
  put(x){this.b[this.w=(this.w+1)&this.m]=x}
  at(d){const i=d|0,f=d-i,p=this.w-i;return this.b[p&this.m]*(1-f)+this.b[(p-1)&this.m]*f}
  clr(){this.b.fill(0)}}
class Env{constructor(){this.v=0;this.s=0}
  on(re){this.s=1;if(re)this.v=0}off(){if(this.s)this.s=4}
  tick(a,d,s,r){ // un pas = SUB échantillons
    if(this.s===1){this.v+=SUB/(a*SR);if(this.v>=1){this.v=1;this.s=2}}
    else if(this.s===2)this.v+=(s-this.v)*(1-Math.exp(-SUB*4/(d*SR)));
    else if(this.s===4){this.v*=Math.exp(-SUB*5/(r*SR));if(this.v<2e-4){this.v=0;this.s=0}}
    return this.v}}

/* ---------- voix ---------- */
const tl=new Float32Array(SUB),tr=new Float32Array(SUB),bf=new Float32Array(SUB);
class Voice{constructor(){this.on=false;this.env=new Env;this.mod=new Env;this.oe=new Env;this.f=[new SVF,new SVF,new SVF,new SVF];this.ph=new Float64Array(24);this.dc=new Float64Array(8);this.ks=new Float32Array(4096);this.ld=new Float64Array(8);this.pl=this.pr=1}
  start(L,key,n,v,g,kind){this.L=L;this.key=key;this.n=n;this.v=v;this.g=g;this.kind=kind;this.on=true;this.rel=false;this.held=false;this.sost=false;this.t=0;this.amp=0;this.cut=0;this.kill=false;this.age=++Voice.c;
    for(const f of this.f)f.clr();this.ld.fill(0);this.dc.fill(0);this.r0=this.r1=this.r2=0;this.lp1=this.lp2=0;this.fb=0;this.mod.v=0;this.oe.v=0}
}
Voice.c=0;

/* sons enregistrés : [{r,v,g,l,rr,sr,ls,le}] rangés par hauteur */
const SETS={};
function zone(set,n,vel){const z=SETS[set];if(!z||!z.length)return null;let b=null,bd=1e9;const lay=vel<.45?0:vel<.78?1:2;
  for(const s of z){if(s.lo!=null&&(n<s.lo||n>s.hi))continue;const d=Math.abs(s.r-n)*4+Math.abs(s.v-lay);if(d<bd){bd=d;b=s}}return b}
function herm(b,p,ls,le){const i=p|0,f=p-i,n=b.length;const w=j=>le&&j>=le?j-(le-ls):j;const a=b[i>0?i-1:0],c=b[i],d=b[w(i+1)]||0,e=b[w(i+2)]||0,
  c1=.5*(d-a),c2=a-2.5*c+2*d-.5*e,c3=.5*(e-a)+1.5*(c-d);return((c3*f+c2)*f+c1)*f+c}

/* ---------- effets ---------- */
class Rot{constructor(){this.lo=new SVF;this.d=new Line(.02);this.b=new Line(.02);this.h=0;this.r=.3;this.hs=.8;this.rs=.7;this.c1=0;this.c2=0}
  run(L,R,n,sp,drive,ang){if(!sp&&ang&&this.hs<.12){const t=[0,.82,0,.64,.5,.14,.32][ang]||0,k=1-Math.exp(-n/SR/.4);for(const q of['h','r']){let d=t-this[q];d-=Math.round(d);this[q]+=d*k;this[q]-=Math.floor(this[q])}}const th=sp===2?6.7:sp===1?.8:0,tr_=sp===2?5.9:sp===1?.7:0,kh=1-Math.exp(-n/SR/(th>this.hs?.35:.6)),kr=1-Math.exp(-n/SR/(tr_>this.rs?1.7:1.3));
    this.hs+=(th-this.hs)*kh;this.rs+=(tr_-this.rs)*kr;this.lo.set(800,.7);const g=1+drive*9,mk=1/(1+drive*2.2);
    for(let i=0;i<n;i++){let x=(L[i]+R[i])*.5;if(drive>.01)x=(tanh(x*g+.12*drive)-tanh(.12*drive))*mk*1.6;const lo=this.lo.run(x),hi=this.lo.hp+this.lo.k*this.lo.bp*.5;
      this.h+=this.hs/SR;if(this.h>=1)this.h--;this.r+=this.rs/SR;if(this.r>=1)this.r--;this.d.put(hi);this.b.put(lo);
      const a=sin(this.h),b=sin(this.h+.25),q=sin(this.h+.36),c=sin(this.r),e=sin(this.r+.25),dl=SR*.0012,D=SR*.00045;
      // pavillon : effet Doppler, volume et brillance selon l'angle
      const hl=this.d.at(dl+D*(1+a)),hr=this.d.at(dl+D*(1+q));this.c1+=(hl-this.c1)*(.42+.32*b);this.c2+=(hr-this.c2)*(.42+.32*sin(this.h+.61));
      const bl=this.b.at(dl+D*.4*(1+c)),br=this.b.at(dl+D*.4*(1-c));
      L[i]=(this.c1*(1.05+.45*b)*1.15+bl*(1+.22*e))*.72;R[i]=(this.c2*(1.05+.45*sin(this.h+.61))*1.15+br*(1-.22*e))*.72}}}
class Scan{constructor(){this.d=new Line(.01);this.p=0} // vibrato / chorus de l'orgue
  run(L,n,ty){if(!ty)return;const dep=[0,.35,.6,1,.35,.6,1][ty]*SR*.00052,mix=ty>3;for(let i=0;i<n;i++){this.p+=6.87/SR;if(this.p>=1)this.p--;this.d.put(L[i]);const t=this.p<.5?4*this.p-1:3-4*this.p,y=this.d.at(4+dep*(1+t*.96+.04*sin(this.p)));L[i]=mix?(L[i]+y)*.62:y}}}
class Mod1{constructor(){this.p=0;this.f=[new SVF,new SVF];this.e=0;this.o=1;this.mp=0}
  run(L,R,n,ty,rate,amt,bpm,sync,va,ped){const f=sync?bpm/60*DIV[sync]:exp1(rate,.2,ty===3?2000:14);let g=0;
    if(ty===6&&va){if(ped>.5&&this.mp<=.5)this.o=0;this.mp=ped}
    for(let i=0;i<n;i++){this.p+=f/SR;if(this.p>=1)this.p-=Math.floor(this.p);let l=L[i],r=R[i];
      switch(ty){
        case 1:{const m=1-amt*(.5-.5*(va?tanh(sin(this.p)*9):sin(this.p)));l*=m;r*=m;break}
        case 2:{const s=(va?tanh(sin(this.p)*3.5):sin(this.p))*amt;l*=1-Math.max(0,s);r*=1+Math.min(0,s);l*=1.12;r*=1.12;break}
        case 3:{const s=sin(this.p),q=va?sin(this.p+.25):s;l+=(l*s*1.4-l)*amt;r+=(r*q*1.4-r)*amt;break}
        // wah : balayé par le LFO, ou fixe en mode pédale. Wah automatique : la frappe ouvre le filtre
        case 4:case 5:{if(ty===5){const a=Math.abs(l+r)*1.6;this.e+=(a-this.e)*(a>this.e?.004:va?.00007:.00012)}
          if(!(i&15)){const c=ty===4?va?rate:.5-.5*Math.cos(TAU*this.p):clamp(this.e*(.6+rate*9),0,1),fr=ty===5&&va?160*(3200/160)**c:380*(2300/380)**c,q=ty===5&&va?2.2:3.6;this.f[0].set(fr,q);this.f[1].set(fr,q)}
          this.f[0].run(l);this.f[1].run(r);const u=ty===5&&va?this.f[0].lp*1.05:this.f[0].bp*1.1,w=ty===5&&va?this.f[1].lp*1.05:this.f[1].bp*1.1,d=Math.min(1,2-2*amt)*.9,m=Math.min(1,2*amt);l=l*d+u*m;r=r*d+w*m;break}
        case 6:{if(va)this.o=Math.min(1,this.o+f/SR);const x=va?this.o:this.p;g=x<.04?1-x/.04:Math.min(1,((x-.04)/.62)**1.4);const m=1-amt*(1-g);l*=m;r*=m;break}}
      L[i]=l;R[i]=r}}}
const DIV=[0,.25,.5,1,1.5,2,3,4,6,8,.0625,.09375,.125,.1875,.375,.75,12,16]; // battements par temps : ronde, blanche, noire, ternaire…
class Mod2{constructor(){this.p=0;this.q=0;this.a=new Float32Array(24);this.d=[new Line(.06),new Line(.06)];this.fl=0;this.fr=0;this.rf=0;this.lo=[new SVF,new SVF]}
  run(L,R,n,ty,rate,amt,va){const a=this.a,f=exp1(rate,.06,9);
    if(va&&(ty===2||ty===3||ty===4||ty===5))for(let i=0;i<n;i++)L[i]=R[i]=(L[i]+R[i])*.5; // variantes mono
    if(ty<=2){ // phaser, vibe
      const st=ty===1?va?12:6:4,fb=ty===1?.72*amt*(va?.7:1):.15,ec=ty===1?.12:va?0:.25;
      for(let i=0;i<n;i++){this.p+=f/SR;if(this.p>=1)this.p--;this.q+=f*.618/SR;if(this.q>=1)this.q--;for(let c=0;c<2;c++){let x=(c?R:L)[i];const dry=x,o=sin(this.p+c*ec),o2=va&&ty===1?sin(this.q+c*.25):0;x+=(c?this.fr:this.fl)*fb;
          for(let k=0;k<st;k++){const lf=ty===1?.5+.5*(k<6?o:o2):(.5+.5*o)**2.2,fc=ty===1?220*18**(lf*(.35+.65*amt)):[180,520,1500,3900][k]*(.55+2.2*lf*amt),g=fc*Math.PI/SR,q=(1-g)/(1+g),j=c*12+k,y=-q*x+a[j];a[j]=x+q*y;x=y}
          if(c)this.fr=x;else this.fl=x;const w=ty===1?.5:.35+.35*amt;(c?R:L)[i]=(dry*(1-w)+x*w)*1.25}}return}
    if(ty===3){const fb=.35+.45*amt,ec=va?0:.25;for(let i=0;i<n;i++){this.p+=f*.5/SR;if(this.p>=1)this.p--;for(let c=0;c<2;c++){const x=(c?R:L)[i],y=this.d[c].at(SR*(.0006+.0042*(.5+.5*sin(this.p+c*ec)*Math.min(1,amt*2.5))));this.d[c].put(x+tanh(y*fb));(c?R:L)[i]=(x+y*(.55+.35*amt))*.8}}return}
    if(ty===4&&va){const D=SR*.0034*(.2+amt);for(let i=0;i<n;i++){this.p+=f*.3/SR;if(this.p>=1)this.p--;const x=L[i],t=this.p<.5?4*this.p-1:3-4*this.p;this.d[0].put(x);this.fl+=(this.d[0].at(SR*.0055+D*(1+t))-this.fl)*.38;const y=this.fl*(.45+.45*amt);L[i]=(x*.8+y)*.92;R[i]=(x*.8-y*.55)*1.05}return}
    if(ty===4||ty===5){const D=SR*(ty===4?.0028:.0022)*(.25+amt),x2=ty===4?clamp((amt-.5)*2,0,1)*.42:0;for(let i=0;i<n;i++){this.p+=f*(ty===4?.35:.18)/SR;if(this.p>=1)this.p--;this.q+=f*1.9/SR;if(this.q>=1)this.q-=Math.floor(this.q);const l=L[i],r=R[i];this.d[0].put(l);this.d[1].put(r);
        if(ty===4){const b=SR*.009,s=sin(this.p),e=x2?sin(this.p+.33):0;L[i]=l*.72+this.d[0].at(b+D*(1+s))*.6+(x2?this.d[1].at(b*1.6+D*(1+e))*x2:0);R[i]=r*.72+this.d[1].at(b+D*(1-s))*.6+(x2?this.d[0].at(b*1.6+D*(1-e))*x2:0)}
        else{let u=0,w=0;for(let k=0;k<3;k++){const m=D*(1+.85*sin(this.p+k/3)+.12*sin(this.q+k/3)),x=this.d[k&1].at(SR*.007+m);u+=x*(va?.57:[1,.6,.1][k]);w+=x*(va?.57:[.1,.6,1][k])}L[i]=l*.3+u*.62;R[i]=r*.3+w*.62}}return}
    // tourbillon : vibrato et panoramique rapides, avec l'inertie d'un moteur ; variante : seulement le grave
    this.rf+=(1.2+f*1.2-this.rf)*(1-Math.exp(-n/SR/.7));const F=this.rf;if(va){this.lo[0].set(700,.7);this.lo[1].set(700,.7)}
    for(let i=0;i<n;i++){this.p+=F/SR;if(this.p>=1)this.p--;const s=sin(this.p);let l=L[i],r=R[i],hl=0,hr=0;if(va){const a=this.lo[0].run(l),b=this.lo[1].run(r);hl=(l-a)*.7;hr=(r-b)*.7;l=a*1.25;r=b*1.25}const x=(l+r)*.5;this.d[0].put(x);const y=this.d[0].at(SR*.0012+SR*.0005*amt*(1+s)*(va?1.8:1)),c=sin(this.p+.25)*.6*amt;L[i]=l*(1-amt)+y*amt*(1+c)+hl;R[i]=r*(1-amt)+y*amt*(1-c)+hr}}}
class Amp{constructor(){this.eq=[0,1].map(()=>[new Shelf,new Shelf,new Shelf]);this.cab=[0,1].map(()=>[new SVF,new SVF,new Shelf]);this.fl=[0,1].map(()=>[new SVF,new SVF]);this.rot=new Rot;this.px=[0,0];this.dc=[0,0]}
  // 1 deux haut-parleurs, 2 transistors, 3 petit combo ; 5 cabine rotative (jouée en bout de chaîne) ; 6 et 7 filtres résonants
  run(L,R,n,ty,drive,b,m,mf,t,va){
    if(ty!==5){const dr=drive*drive,g=1+dr*(ty===3?34:ty===2?10:22),bias=ty===2?0:.18,z=tanh(bias),mk=1.15/(1+Math.log2(g)*.62);
      const C=(va?[null,[80,3500,5,620],[70,5200,4,900],[190,2900,6,950]]:[null,[90,4800,2.5,2300],[60,7500,2,3600],[150,3600,5,1300]])[ty]||null;
      for(let c=0;c<2;c++){const B=c?R:L,cab=this.cab[c];if(C){cab[0].set(C[0],.7);cab[1].set(C[1],.75);cab[2].set('p',C[3],C[2],.8)}let px=this.px[c],dc=this.dc[c];
        if(C||dr>1e-4)for(let i=0;i<n;i++){const x=B[i]*g;const y=(tanh((x+px)*.5+bias)+tanh(x+bias))*.5-z;px=x;dc+=(y-dc)*.0008;let o=(y-dc)*mk*(g<1.05?1.05:1.3);if(C){cab[0].run(o);o=cab[1].run(cab[0].hp);o=cab[2].run(o)}B[i]=o}
        this.px[c]=px;this.dc[c]=dc}}
    if(ty>5){const fc=exp1(mf,40,16000),Q=.62+m*m*13,k=1-m*.3;for(let c=0;c<2;c++){const B=c?R:L,[f,q]=this.fl[c];f.set(fc,.62);q.set(fc,Q);for(let i=0;i<n;i++){if(ty===6)B[i]=tanh(q.run(f.run(B[i]))*k);else{f.run(B[i]);q.run(f.hp);B[i]=tanh(q.hp*k)}}}}
    const M=ty>5?.5:m;if(Math.abs(b-.5)+Math.abs(M-.5)+Math.abs(t-.5)>.01)for(let c=0;c<2;c++){const B=c?R:L,e=this.eq[c];e[0].set('l',100,(b-.5)*30);e[1].set('p',eqh(mf),(M-.5)*30,.8);e[2].set('h',4000,(t-.5)*30);for(let i=0;i<n;i++)B[i]=e[2].run(e[1].run(e[0].run(B[i])))}}}
class Comp{constructor(){this.e=0}run(L,R,n,a,fast){const th=.32*(1-a*.88),ra=1-1/(2+a*6),A=fast?.02:.004,Rr=fast?.0006:.00012,mk=(.32/th)**(ra*.62);let e=this.e;for(let i=0;i<n;i++){const x=Math.max(Math.abs(L[i]),Math.abs(R[i]));e+=(x-e)*(x>e?A:Rr);const g=(e>th?(th/e)**ra:1)*mk;L[i]*=g;R[i]*=g}this.e=e}}
/* écho : les filtres et les effets sont dans la boucle, donc chaque répétition s'en éloigne davantage */
class Dly{constructor(){this.d=[new Line(2.7),new Line(2.7)];this.t=0;this.l=[0,0];this.h=[0,0];this.p=0;this.a=new Float32Array(BL);this.b=new Float32Array(BL);this.f=[0,1].map(()=>[new SVF,new SVF]);this.m=new Mod2;this.ap=null}
  run(L,R,n,time,sync,bpm,fb,mix,pp,ana,fl,fx,fv){const T_=clamp(sync?60/bpm*[0,4,2,1,.75,.6667,.5,.375,.3333,.25,1.5,1.3333,1.2,.6,.3,.16667,.125,.08333,.0625][sync]:tb(DLY,time),.01,2.5)*SR;if(!this.t)this.t=T_;const k=ana?.00025:.0012,lc=ana?.24:.8,hc=ana?.012:.004,A=this.a,B=this.b,fo=fx===4?SR*(fv?.04:.02):0,F=this.f;
    if(fl)for(let c=0;c<2;c++){F[c][0].set(fl===3?2400:1900,.62);F[c][1].set(fl===3?420:750,.62)}
    for(let i=0;i<n;i++){this.t+=(T_-this.t)*k;this.p+=.7/SR;if(this.p>=1)this.p--;const w=(ana?this.t*(1+.0011*sin(this.p)):this.t)-i;let a=this.d[0].at(w),b=this.d[1].at(w+fo);
      this.l[0]+=(a-this.l[0])*lc;this.l[1]+=(b-this.l[1])*lc;a=this.l[0];b=this.l[1];this.h[0]+=(a-this.h[0])*hc;this.h[1]+=(b-this.h[1])*hc;a-=this.h[0];b-=this.h[1];
      if(fl&1){a=F[0][0].run(a);b=F[1][0].run(b)}if(fl&2){F[0][1].run(a);a=F[0][1].hp;F[1][1].run(b);b=F[1][1].hp}
      if(ana){a=tanh(a*1.5)*.7;b=tanh(b*1.5)*.7}A[i]=a;B[i]=b}
    if(fx&&fx<4){this.m.run(A,B,n,[0,4,2,5][fx],fx===2?.45:.38,fv?.85:.5,0);const g=fx===2?.92:.85;for(let i=0;i<n;i++){A[i]*=g;B[i]*=g}}
    if(fx===5){this.ap??=[0,1].map(c=>[151,337,673,1129].map(x=>[new Line(.03),(x+c*23)*SR/48000]));const w=fv?1:.5;for(let c=0;c<2;c++){const D=c?B:A;for(let i=0;i<n;i++){let x=D[i];for(const q of this.ap[c]){const z=q[0].at(q[1]),v=x-z*.62;q[0].put(v);x=z+v*.62}D[i]=D[i]*(1-w)+x*w}}}
    const G_=fb*.918,dr=1-Math.max(0,mix-.5)*1.4;for(let i=0;i<n;i++){const a=A[i],b=B[i];if(pp){this.d[0].put(tanh((L[i]+R[i])*.5+b*G_));this.d[1].put(tanh(a*(G_>.1?1:G_*10)*.98))}else{this.d[0].put(tanh(L[i]+a*G_));this.d[1].put(tanh(R[i]+b*G_))}
      L[i]=L[i]*dr+a*mix*1.25;R[i]=R[i]*dr+b*mix*1.25}}}
/* réverbe : huit lignes à retard croisées. Taille, durée, amorti, mouvement, pré-délai, diffusion */
const RV=[[.32,.45,.35,.2,.002],[.48,.9,.42,.3,.008],[.75,2.1,.4,.5,.018],[1,3.2,.3,.6,.028],[1.35,6.5,.22,.8,.04],[.4,1.9,.16,.4,.001],[.28,1.7,.5,.1,.001]];
class Verb{constructor(){this.d=[1557,1617,1491,1422,1277,1356,1188,1116].map(x=>x*2.3*SR/44100);this.l=this.d.map(x=>new Line(x*1.8/SR+.01));this.s=new Float32Array(8);this.hp=new Float32Array(8);this.pre=new Line(.06);this.ap=[142,379,107,277].map(x=>[new Line(.02),x*SR/44100]);this.p=0;this.y=new Float32Array(8)}
  run(L,R,n,ty,mix,tone,va){mix*=.85;let[c,t60,da,mo,pd]=RV[ty];if(va){if(ty>1&&ty<6)mo=2.4+mo*2;else{c*=1.3;t60*=1.25;da*=.6}}const y=this.y,D=this.d,dm=clamp(1-da*(tone===1?1.7:tone===2?.45:1),.12,.97),gs=[];for(let k=0;k<8;k++)gs[k]=10**(-3*D[k]*c/SR/t60);
    const dep=SR*.0004*mo,sp=ty===6?.72:.6;
    for(let i=0;i<n;i++){this.p+=.6/SR;if(this.p>=1)this.p--;this.pre.put((L[i]+R[i])*.5);let x=this.pre.at(pd*SR+1);for(const a of this.ap){const z=a[0].at(a[1]),v=x-z*sp;a[0].put(v);x=z+v*sp}
      let s=0;for(let k=0;k<8;k++){const v=this.l[k].at(D[k]*c+dep*(1+SIN[((this.p+k/8)*TN|0)&(TN-1)]));this.s[k]+=(v-this.s[k])*dm;this.hp[k]+=(this.s[k]-this.hp[k])*.006;y[k]=(this.s[k]-this.hp[k])*gs[k];s+=y[k]}
      s*=.25;for(let k=0;k<8;k++)this.l[k].put(y[k]-s+(k&1?-x:x)*.42);
      const wl=(y[0]+y[2]-y[4]+y[6])*.85,wr=(y[1]-y[3]+y[5]+y[7])*.85,dr=1-mix*mix*.75;L[i]=L[i]*dr+wl*mix;R[i]=R[i]*dr+wr*mix}}}
class Reso{constructor(){this.l=[];for(let k=0;k<12;k++)this.l.push([new Line(.02),SR/mtof(45+k),0]);this.g=0} // cordes par sympathie, pédale baissée
  run(L,R,n,amt,ped){const T_=ped*amt;for(let i=0;i<n;i++){this.g+=(T_-this.g)*.0003;const x=(L[i]+R[i])*.05*this.g;let s=0,q=0,k=0;for(const a of this.l){const v=a[0].at(a[1]);a[2]+=(v-a[2])*.45;a[0].put(x+a[2]*(.9+.092*ped));k++&1?s+=v:q+=v}L[i]+=s*.8;R[i]+=q*.8}}}

/* ---------- orgue ---------- */
const WH=91,wf=[];for(let i=0;i<WH;i++)wf.push(mtof(24+i)*(1+Math.sin(i*12.9)*.00025)/SR);
const DBO=[-12,7,0,12,19,24,28,31,36]; // écarts des neuf tirettes, en demi-tons
/* orgues à transistors et à tuyaux : [hauteurs, tirette, onde douce, onde riche, part de riche] ; Vox : les tirettes 8 et 9 dosent doux et brillant */
const POLY={1:{m:1,r:[[-12,0],[0,1],[12,2],[24,3],[7,4],[28,4],[19,5],[24,5],[31,5],[19,6],[24,6],[28,6],[36,6]].map(([o,d])=>[o,d,'tri','sqr',.4])},
  2:{m:.95,r:[[-12,0,'creux'],[-12,1,'saw'],[0,2,'tri'],[0,3,'nasal'],[0,4,'anche'],[0,5,'saw'],[12,6,'tri'],[12,7,'saw'],[19,8,'tri']].map(([o,d,w])=>[o,d,w,w,0])},
  3:{m:.8,r:[-12,0,7,12,19,24,28,31,36].map((o,d)=>[o,d,'ondeA','creux',d&1?.25:.125])},4:{m:.8,r:[-12,0,0,7,12,19,24,31,36].map((o,d)=>[o,d,'sin','ondeA',d&1?.25:.125])}};
class Organ{constructor(){this.ph=new Float64Array(WH);this.g=new Float32Array(WH);this.tg=new Float32Array(WH);this.keys=new Map;this.perc=0;this.pp=[0,0];this.pf=0;this.click=0;this.cv=new Scan;this.pv=[];this.noise=0;this.lk=0}
  on(n,v,g,P){const first=![...this.keys.values()].some(k=>k.d);this.keys.set(n,{d:true,g,h:false});if(first){this.perc=P.psoft?.42:.8;this.pf=0}this.lastp=n;if(P.model===0||P.model===5)this.click=1;
    if(P.model>0&&P.model<5){let v_=this.pv.find(q=>q.n===n);if(!v_){v_={n,e:0,ph:new Float64Array(16).map(()=>Math.random()),dt:Math.random()*2-1};this.pv.push(v_)}v_.r=false;v_.g=g}}
  off(n,held){const k=this.keys.get(n);if(!k)return;k.d=false;if(held){k.h=true;return}this.rel(n)}
  rel(n){this.keys.delete(n);this.click=Math.max(this.click,.35);for(const v of this.pv)if(v.n===n)v.r=true}
  lift(){for(const[n,k]of[...this.keys])if(k.h&&!k.d)this.rel(n)}
  clr(){this.keys.clear();for(const v of this.pv)v.r=true}
  live(){return this.keys.size||this.pv.length||this.g.some(x=>x>1e-5)||this.lk>0}
  run(L,R,n,P,s,pit){L.fill(0,0,n);const db=s.db;
    if(P.model===0||P.model===5){const bas=P.model===5,tg=this.tg;tg.fill(0);let nk=0;
      for(const[k,o]of this.keys){nk++;for(let d=0;d<(bas?2:9);d++){if(d===8&&P.perc)continue;const a=db[d];if(a<.01)continue;let w=k+(bas?d?0:-12:DBO[d])-24;while(w<0)w+=12;while(w>=WH)w-=12;tg[w]+=(a/8)**1.5*o.g*(w<12?.8:1)*(w>66?1-.012*(w-66):1)*(bas?1.5:1);if(bas&&w<79)tg[w+12]+=(a/8)**1.5*o.g*(d?.1:.22)}}
      const K=1-Math.exp(-1/(SR*.0011));for(let w=0;w<WH;w++){const t=tg[w];let g=this.g[w];if(t<1e-6&&g<1e-6){this.g[w]=0;continue}const f=wf[w]*pit;let p=this.ph[w];const T_=t*.1/(1+.05*nk);for(let i=0;i<n;i++){g+=(T_-g)*K;p+=f;if(p>=1)p--;const x=p*TN,j=x|0;L[i]+=g*(SIN[j]+(SIN[j+1]-SIN[j])*(x-j))}this.g[w]=g;this.ph[w]=p}
      if(P.perc&&!bas&&this.perc>1e-4&&this.lastp!=null){const f=mtof(this.lastp+(P.pthird?19:12))*pit/SR,de=Math.exp(-1/(SR*(P.pfast?.075:.26)));for(let i=0;i<n;i++){this.pf+=(1-this.pf)*.02;this.pp[0]+=f;if(this.pp[0]>=1)this.pp[0]--;L[i]+=sin(this.pp[0])*this.perc*this.pf*.15;this.perc*=de}if(!nk)this.perc*=.9}
      if(this.click>.002){const c=s.click;for(let i=0;i<n;i++){const x=rnd();this.noise+=(x-this.noise)*.5;L[i]+=(x-this.noise)*this.click*c*.11;this.click*=.9935}}
    }else{const M=POLY[P.model],at=P.model>2?.03:.003,re=P.model>2?.12:.012,vox=P.model===1,fa=P.model===2,do_=(db[7]/8)**1.4*1.5,br=(db[8]/8)**1.4*1.1;
      for(const v of this.pv){const k=1-Math.exp(-n/SR/(v.r?re:at)),t=v.r?0:v.g;const e0=v.e;v.e+=(t-v.e)*k;
        M.r.forEach(([o,d,w1,w2,b],j_)=>{const a=fa?db[d]>4?.62:0:(db[d]/8)**1.4,A_=vox?do_:1-b,B_=vox?br:b;if(a<.004||A_+B_<.004)return;const f=mtof(v.n+o+(P.model>2?(v.dt*.05+(d-4)*.012)*(P.cv?1.9:1):0))*pit;if(f>SR*.4)return;const ta=mip(T[w1],f),tb=mip(T[w2],f),q=f/SR;let p=v.ph[j_];const g0=e0*a*.085*M.m,g1=(v.e-e0)*a*.085*M.m/n;
          for(let i=0;i<n;i++){p+=q;if(p>=1)p--;const x=p*TN,j=x|0,fr=x-j;let y=(ta[j]+(ta[j+1]-ta[j])*fr)*A_;if(B_)y+=(tb[j]+(tb[j+1]-tb[j])*fr)*B_;L[i]+=(g0+g1*i)*y}v.ph[j_]=p})}
      this.pv=this.pv.filter(v=>!v.r||v.e>1e-4)}
    if(P.model!==3&&P.model!==4)this.cv.run(L,n,P.cv|0);for(let i=0;i<n;i++)R[i]=L[i]}}

/* ---------- couche ---------- */
const SM=['vol','pan','cut','res','ctrl','lfoamt','vib','mix','fenv','m1rate','m1amt','m2rate','m2amt','drive','bass','mid','midf','treb','comp','dtime','dfb','dmix','rmix','click','reso','tone','lforate','oamt'];
/* vitesse libre de l'arpège, en battements par minute (huit crans du bouton entre deux valeurs) */
const ABP=[16,34,54,70,84,96,108,124,142,170,204,252,318,428,632,910,1150],abpm=v=>{const x=clamp(v,0,1)*15.875,i=x|0;return ABP[i]+(ABP[i+1]-ABP[i])*(x-i)};
class Layer{constructor(i){this.i=i;this.kind=i<2?'org':i<4?'pia':'syn';this.p=null;this.m={};this.s={db:new Float32Array(9)};this.org=i<2?new Organ:null;this.held=[];this.L=new Float32Array(BL);this.R=new Float32Array(BL);
    this.m1=new Mod1;this.m2=new Mod2;this.amp=new Amp;this.cp=new Comp;this.dl=new Dly;this.rv=new Verb;this.rs=i===2||i===3?new Reso:null;this.tb=[0,1,2,3,4,5].map(()=>new Shelf);this.tail=0;this.lfo=0;this.sh=0;this.lv=0;this.arp={k:[],i:0,t:0,c:[],st:0,gt:0,op:0,g:0,pl:1,pr:1};this.hk=new Set;this.pl=this.pr=1;this.th=0;this.tn=0;this.gl=null;this.pk=0;this.g0=0;this.pn=.5}
  tgt(k,src){let v=this.p[k];const m=this.m[k];if(m)for(let j=0;j<3;j++)if(m[j]!=null)v+=src[j]*(m[j]-this.p[k]);return v}
  smooth(src){for(const k of SM){if(this.p[k]==null)continue;const t=this.tgt(k,src),s=this.s[k];this.s[k]=s==null?t:s+(clamp(t,k==='oamt'?-1:0,1)-s)*.22}
    if(this.org)for(let d=0;d<9;d++){const t=clamp(this.tgt('d'+d,src),0,8);this.s.db[d]+=(t-this.s.db[d])*.25}}}

class Moteur extends AudioWorkletProcessor{
  constructor(){super();this.la=[...Array(7)].map((_,i)=>new Layer(i));this.v=[...Array(56)].map(()=>new Voice);this.src=[0,0,0];this.ss=[0,0,0];this.bend=0;this.bs=0;this.sus=0;this.sos=false;this.soft=false;this.g={bpm:120,master:.8,tune:0,trans:0,rot:1,split:[null,null,null],xf:[0,0,0],fx:1,solo:-1,rm:[0,0,0],ang:0};this.beat=0;this.ma=.8;this.lim=1;this.down=new Map;this.n=0;this.pkL=0;this.time=0;this.run=true;
    this.port.onmessage=e=>{const d=e.data;Array.isArray(d)?d.forEach(x=>this.msg(x)):this.msg(d)}}
  msg(d){const L=this.la[d.i];switch(d.t){
    case'layer':{const was=L.p;L.p=d.p;L.m=d.m||{};if(was&&(was.on&&!d.p.on||was.model!==d.p.model))this.hush(L);if(was&&(!!was.arp!==!!d.p.arp||was.arpm!==d.p.arpm)){L.arp.k=[];this.hush(L)}if(was&&was.hold&&!d.p.hold)this.lache(L);break}
    case'set':if(L.p){L.p[d.k]=d.v;if(d.k==='on'&&!d.v||d.k==='model'||d.k==='arpm'||d.k==='arp'){this.hush(L);L.arp.k=[]}if(d.k==='hold'&&!d.v)this.lache(L)}break;
    case'morph':if(d.a)L.m[d.k]=d.a;else delete L.m[d.k];break;
    case'glob':this.g[d.k]=d.v;break;
    case'on':this.noteOn(d.n,d.v,d.x|0);break;case'off':this.noteOff(d.n,d.x|0);break;
    case'src':this.src[d.i]=d.v;break;case'bend':this.bend=d.v;break;
    case'sus':this.pedal(d.v);break;case'sos':this.sost(d.v);break;case'soft':this.soft=d.v;break;
    case'smp':SETS[d.id]=d.z;break;case'unsmp':delete SETS[d.id];break;
    case'panic':for(const l of this.la){this.hush(l,true);l.arp.k=[];l.arp.c=[];l.hk.clear()}this.down.clear();this.sus=0;break}}
  hush(L,now){for(const v of this.v)if(v.on&&v.L===L){if(now)v.kill=true;else this.rel(v)}if(L.org)L.org.clr();L.held=[];L.hk.clear()}
  // notes gardées par « KB Hold » : elles tiennent jusqu'aux suivantes
  lache(L){for(const n of L.hk)if(!this.down.has(n+1e3*(L.p.aux|0))){L.arp.k=L.arp.k.filter(k=>k.n!==n);this.untrig(L,n,false)}L.hk.clear()}
  rel(v){v.rel=true;v.held=false;v.env.off();v.mod.off();v.oe.off()}
  pedal(x){const was=this.sus;this.sus=x;if((was<.35)!==(x<.35))for(const l of this.la)if(l.kind==='pia'&&l.p?.on&&l.p.pno){l.th=x<.35?.6:1;l.tail=Math.max(l.tail,SR)}if(was>=.35&&x<.35){for(const v of this.v)if(v.on&&v.held&&!v.sost)this.rel(v);for(const l of this.la){if(l.org)l.org.lift();l.arp.k=l.arp.k.filter(k=>!k.h)}}}
  sost(on){this.sos=on;for(const v of this.v)if(v.on){if(on&&!v.rel&&!v.held)v.sost=true;else if(!on&&v.sost){v.sost=false;if(v.held&&this.sus<.35)this.rel(v)}}}
  zg(L,n){ // gain de la couche à cette touche, selon les points de partage
    const z=L.p.zones,sp=this.g.split;let g=0;let lo=-1e3;const pts=[];sp.forEach((s,i)=>{if(s!=null)pts.push([s,[0,6,12][this.g.xf[i]||0]])});
    for(let k=0;k<=pts.length;k++){if(!z[k])continue;let a=1;if(k>0){const[s,w]=pts[k-1];a=Math.min(a,w?clamp((n-s+w+.5)/(2*w),0,1):n>=s?1:0)}if(k<pts.length){const[s,w]=pts[k];a=Math.min(a,w?clamp((s+w-n-.5)/(2*w),0,1):n<s?1:0)}g+=a}return Math.min(1,g)}
  noteOn(n,v,x){this.down.set(n+1e3*x,v);for(const L of this.la){if(!L.p||!L.p.on||(L.p.aux|0)!==x)continue;const P=L.p,g=this.zg(L,n);if(g<=.01)continue;if(L.hk.size){if(this.down.size===1)this.lache(L);else L.hk.delete(n)}
      if(P.arp){const A=L.arp;A.k=A.k.filter(k=>k.n!==n);if(!A.k.length)this.depart(L);A.k.push({n,v,g,h:false});if(P.arpm!==2)continue}this.trig(L,n,v,g)}}
  // départ de l'arpège : tout de suite, ou sur la grille si un autre tourne déjà et que « KB Sync » est éteint
  depart(L){const A=L.arp,P=L.p,seul=!this.la.some(l=>l!==L&&l.p?.arp&&l.arp.k.length);A.t=0;A.gt=0;if(P.arpk||!P.arpdiv||seul){A.i=0;A.st=0;if(seul)this.beat=0;return}const b=this.beat*DIV[P.arpdiv],f=b-Math.floor(b);A.i=0;A.st=Math.floor(b)+(f>.3?1:0);if(f>.3)A.t=A.gt=(1-f)*this.pas(L);else A.late=f}
  pas(L){const P=L.p;return P.arpdiv?60/this.g.bpm/DIV[P.arpdiv]*SR:30/abpm(L.tgt('arprate',this.ss))*SR}
  noteOff(n,x){this.down.delete(n+1e3*x);for(const L of this.la){if(!L.p||(L.p.aux|0)!==x)continue;const P=L.p;if(P.hold&&L.kind==='syn'){if(P.on&&this.zg(L,n)>.01){L.hk.add(n);continue}}const S=this.sus>=.35&&P.sus;if(P.arp){for(const k of L.arp.k)if(k.n===n)k.h=true;if(!S)L.arp.k=L.arp.k.filter(k=>k.n!==n);if(P.arpm!==2)continue}this.untrig(L,n,S)}}
  trig(L,key,v,g){const P=L.p,n=key+this.g.trans+(P.oct|0)*12;
    if(L.kind==='org'){if(n>=12&&n<=120)L.org.on(n,v,g,P);L.tail=SR;return}
    L.tail=SR*8;const pr=P.prio|0,mieux=()=>L.held.reduce((a,b)=>pr===1?b.n<a.n?b:a:pr===2?b.n>a.n?b:a:b),curve=[1,.65,1.5,0][P.touch|0],vv=curve?v**curve:.8;
    if(L.kind==='syn'&&P.mode){const old=this.v.find(q=>q.on&&q.L===L&&!q.rel&&!q.kill&&!q.u);L.held=L.held.filter(h=>h.key!==key);L.held.push({key,n,v:vv,g});if(old&&pr&&mieux().key!==key)return;if(old){old.pl=L.pl;old.pr=L.pr;for(const q of this.v)if(q.on&&q.L===L&&!q.rel&&!q.kill){q.key=key;q.n=n;q.held=false;if(P.mode===1){q.v=vv;q.env.on();q.mod.on();q.oe.on()}}return}}
    this.voice(L,key,n,vv,g)}
  voice(L,key,n,v,g){const P=L.p;for(const q of this.v)if(q.on&&q.L===L&&q.key===key&&!q.kill&&L.kind==='pia')this.rel(q);
    let b=null;for(const q of this.v)if(!q.on){b=q;break}if(!b){let bs=1e9;for(const q of this.v){const s=(q.rel?0:q.held?1e6:2e6)+q.amp*1e5+q.age*1e-3;if(s<bs){bs=s;b=q}}}
    b.start(L,key,n,v,g,L.kind);b.pl=L.pl;b.pr=L.pr;b.env.v=0;b.env.on();b.mod.on();b.oe.on();const glide=P.glide>.01&&L.gl!=null;b.pn=glide?L.gl:n;L.gl=n;
    for(let i=0;i<24;i++)b.ph[i]=L.kind==='syn'?Math.random():0;
    const reel=L.kind==='pia'||P.osc===3,set=reel?(L.kind==='pia'?(typeof P.model==='string'?P.model:''):(typeof P.smp==='string'&&P.smp.startsWith('u:')?P.smp:'')):null;
    b.z=null;b.mdl=-1;if(reel){if(!set){b.on=false;return}const so=L.kind==='syn'?P.sopt|0:0;if(so===1||so===2)b.v=v=.8;b.z=zone(set,n,v);b.nord=set.startsWith('u:');b.pos=L.kind==='syn'&&b.z?Math.min(b.z.l.length*.3,(so>1?.07:0)*b.z.sr):0;if(!b.z){b.on=false;return}}}
  untrig(L,key,S){if(L.org){for(const n of[key+this.g.trans+(L.p.oct|0)*12])L.org.off(n,S);return}
    if(L.kind==='syn'&&L.p.mode){L.held=L.held.filter(h=>h.key!==key);const pr=L.p.prio|0,h=L.held.length?L.held.reduce((a,b)=>pr===1?b.n<a.n?b:a:pr===2?b.n>a.n?b:a:b):null;if(h&&(!L.p.arp||L.p.arpm===2)){for(const q of this.v)if(q.on&&q.L===L&&q.key===key&&!q.rel){q.key=h.key;q.n=h.n;if(L.p.mode===1&&0)q.env.on()}return}}
    for(const v of this.v)if(v.on&&v.L===L&&v.key===key&&!v.rel){if(S||v.sost)v.held=true;else this.rel(v)}}
  pluck(b){ // clavier à cordes frappées : corde simulée, excitée par un petit choc
    const f=mtof(b.n),T_=SR/f,N=Math.min(4000,Math.floor(T_-1));b.kn=T_;b.kw=0;b.ks.fill(0);const w=Math.max(3,Math.floor(T_*.12)),v=.35+.65*b.v;let l=0;for(let i=0;i<N;i++){const x=i<w?Math.sin(Math.PI*i/w):0,y=x+rnd()*.25*b.v*(i<w*2?1:.1);l+=(y-l)*(.25+.7*b.v);b.ks[i]=l*v}b.kw=N;b.kl=0}
  arps(L,n){const A=L.arp,P=L.p;for(const c of A.c)c.t-=n;const dead=A.c.filter(c=>c.t<=0);if(dead.length){A.c=A.c.filter(c=>c.t>0);for(const c of dead)this.untrig(L,c.key,false)}
    if(!P.arp||P.arpm===2||!A.k.length)return;A.t-=n;if(A.t>0)return;const step=this.pas(L);A.t+=step*(1-(A.late||0));A.late=0;if(A.t<0)A.t=step;
    const pt=P.arpp?A.st%P.arpl:0,du=P.arpp?P.pdur[pt]:0;A.st++;if(du===3)return; // pas vide du motif
    const o={len:step*(du===1?.32:du===2?1.04:P.gate||.6),ac:P.arpp&&P.pacc.some(x=>x)?P.pacc[pt]?1:-1:0,pan:P.arpp?P.ppan[pt]:0},rg=clamp(L.tgt('arpr',this.ss),0,1)*4,ks=P.arp===6?A.k:[...A.k].sort((a,b)=>a.n-b.n),N=ks.length,m=P.arpm===1?1+Math.round(N*rg):Math.max(1,Math.round(N*(1+rg)));
    let i=A.i++,q;if(P.arpz)i=i&1?(i>>1)+2:i>>1;if(P.arp===2)q=m-1-i%m;else if(P.arp===3){const c=Math.max(1,2*m-2);q=i%c;if(q>=m)q=c-q}else if(P.arp===4)q=Math.random()*m|0;else q=i%m;
    if(P.arpm===1)ks.forEach((k,t)=>this.arpn(L,k,k.n+12*Math.floor((q+N-1-t)/N),o));else this.arpn(L,ks[q%N],ks[q%N].n+12*Math.floor(q/N),o)}
  arpn(L,k,n,o){L.arp.c=L.arp.c.filter(c=>c.key!==n);this.untrig(L,n,false);L.pl=o.pan===2?.25:1;L.pr=o.pan===1?.25:1;this.trig(L,n,o.ac?o.ac>0?Math.min(1,k.v*1.2+.18):k.v*.8:k.v,k.g);L.pl=L.pr=1;L.arp.c.push({key:n,t:o.len})}
  // mode Gate : les notes tenues sont découpées par le motif ; le bouton Range règle la dureté de la découpe
  gate(L,l,r,n){const P=L.p,A=L.arp,step=this.pas(L),h=clamp(L.tgt('arpr',this.ss),0,1),k=1-Math.exp(-1/(SR*(.0012+(1-h)**1.6*step/SR*.3))),ac=P.arpp&&P.pacc.some(x=>x);
    for(let i=0;i<n;i++){if(--A.gt<=0){A.gt+=step*(1-(A.late||0));A.late=0;const pt=P.arpp?A.st%P.arpl:0,du=P.arpp?P.pdur[pt]:0,pn=P.arpp?P.ppan[pt]:0;A.st++;A.op=du===3?0:step*(du===1?.3:du===2?1.01:.56);if(du!==3){A.lv=ac?P.pacc[pt]?1.2:.72:1;A.tl=pn===2?.25:1;A.tr=pn===1?.25:1}}
      const t=A.op-->0?A.lv||1:0;A.g+=(t-A.g)*k;A.pl+=((A.tl??1)-A.pl)*.004;A.pr+=((A.tr??1)-A.pr)*.004;l[i]*=A.g*A.pl;r[i]*=A.g*A.pr}}

  piano(v,L,a,n){ // un sous-bloc de n échantillons
    const P=L.p,pit=2**((this.bs*(P.bnd?2:0)+this.g.tune/100)/12),nord=!!v.nord,dyn=(P.dync|0)/3;
    const vv=dyn?.85-(.85-v.v)*(v.v<.85?1-.55*dyn:1):v.v;let e=(nord?v.g*(.3+.7*vv):v.g*(.12+.88*vv**1.35))*(this.soft?.6:1);
    if(v.rel){const h=!nord&&v.n>88&&v.z&&P.model<2;const base=nord?(v.n<48?.48:v.n<78?.3:.14):(v.n<45?.13:.085);const r=(P.softrel?base*(nord?2.5:3.8):base);v.dmp=(v.dmp??1)*(h?1:Math.exp(-n/SR/r))}else v.dmp=1;
    const g0=v.amp,g1=e*v.dmp*(v.kill?0:1);v.amp=g1;const l=L.L,r=L.R;let sp=(v.n-64)/90;
    if(v.z){const z=v.z,st=2**((v.n-z.r)/12)*z.sr/SR*pit,b=z.l,c=z.rr,gg=z.g,lc=nord?1:clamp(.18+v.v*1.1,0,1),two=!nord&&P.uni?[0,1.0022,1.0038,1.006][P.uni|0]||1.0035:0;let p=v.pos;
      for(let i=0;i<n;i++){if(!z.le&&p>=b.length-4){v.on=false;break}if(z.le&&p>=z.le)p-=z.le-z.ls;let x=herm(b,p,z.ls,z.le),y=c?herm(c,p,z.ls,z.le):x;if(two){const q=Math.min(b.length-4,p*two);x=(x+herm(b,q,0,0)*.8)*.75;const u=Math.max(0,p*(2-two));y=(y+herm(c||b,u,0,0)*.8)*.75}
        v.lp1+=(x-v.lp1)*lc;v.lp2+=(y-v.lp2)*lc;const g=(g0+(g1-g0)*i/n)*gg;l[a+i]+=v.lp1*g*(c?1:1-sp*.35);r[a+i]+=v.lp2*g*(c?1:1+sp*.35);p+=st}v.pos=p}
    else if(v.mdl===0){const T_=v.kn/pit,M=4095,b=v.ks,k=v.n,fb=v.rel?.9:.9985-.000028*Math.max(0,k-40)*Math.max(0,k-40)*.35,pk=Math.max(2,T_*.17),d1=T_-1,i1=d1|0,fr=d1-i1;
      for(let i=0;i<n;i++){const w=v.kw,x=b[(w-i1)&M]*(1-fr)+b[(w-i1-1)&M]*fr;v.kl+=(x-v.kl)*.82;const y=v.kl*fb;v.kw=(w+1)&M;b[v.kw]=y;const o=y-b[(w-(pk|0))&M]*.85;v.lp1+=(o-v.lp1)*.75;const g=(g0+(g1-g0)*i/n)*1.05;l[a+i]+=v.lp1*g*(1-sp*.2);r[a+i]+=v.lp1*g*(1+sp*.2)}v.t+=n;if(v.t>SR*14)v.on=false}
    else{const f=mtof(v.n)*pit/SR,t=v.t/SR,ph=v.ph,de=Math.exp(-t*(.28+Math.max(0,v.n-36)*.018)),q=2.2-v.n*.012;
      if(v.mdl===1){ // piano à anches
        const dr=v.v*q*(.35+.65*Math.exp(-t*2.2)),bk=Math.exp(-t*14)*v.v*.3;for(let i=0;i<n;i++){ph[0]+=f;if(ph[0]>=1)ph[0]--;ph[1]+=f*4.2;if(ph[1]>=1)ph[1]-=Math.floor(ph[1]);const s=SIN[ph[0]*TN|0]*(1+dr*.6)+.18*dr*sin(ph[0]*2),y=s/(1.7+dr*.55-s*.62*Math.min(1.2,dr))-.0+bk*sin(ph[1])*.3;v.fb+=(y-v.fb)*.004;const o=(y-v.fb)*.46,g=(g0+(g1-g0)*i/n)*de;l[a+i]+=o*g;r[a+i]+=o*g}}
      else{ // piano électrique numérique (modulation de fréquence)
        const i1=.16*v.v*q*Math.exp(-t*1.1),i2=.13*v.v*v.v*Math.exp(-t*7);for(let i=0;i<n;i++){ph[0]+=f;if(ph[0]>=1)ph[0]--;ph[1]+=f*14;ph[1]-=Math.floor(ph[1]);ph[2]+=f*1.0016;if(ph[2]>=1)ph[2]--;const x=sin(ph[0]+i1*sin(ph[2])),y=sin(ph[2]+i2*sin(ph[1])),g=(g0+(g1-g0)*i/n)*de*.2;l[a+i]+=(x*1.1+y*.5)*g;r[a+i]+=(x*.5+y*1.1)*g}}
      v.t+=n;if(de*v.dmp<2e-4)v.on=false}
    if(v.rel&&v.dmp<3e-4||v.kill)v.on=false}

  /* une voix d'oscillateur : la voix k de l'unisson, dans le tampon b. ct : bouton OSC CTRL */
  gen(v,k,P,ct,q,nn,n,b){const ph=v.ph,f=q*SR,c=P.oc|0,w=P.ow|0;let p=ph[k],p2=ph[8+k],p3=ph[16+k],dc=false;
    if(P.osc===4){const[t,m]=onde(c,w),ta=mip(t,f*m),qq=q*m;if(c===5)for(let i=0;i<n;i++){p+=q;if(p>=1)p--;p2+=q*1.003;if(p2>=1)p2-=p2|0;let u=p+ct*.32*SIN[p2*TN|0];u-=Math.floor(u);b[i]=rd(ta,u)*.75+rd(ta,p2)*.4*ct}
      else for(let i=0;i<n;i++){p+=qq;if(p>=1)p--;b[i]=rd(ta,p)}}
    else if(P.osc){ // modulation de fréquence : P est le rapport du dernier modulateur
      const r=P.osc===1?w||.5:2**((w-12)/12),hi=clamp((nn-66)/78,0,.75),ix=1.5*ct*ct*(1-hi),qr=q*r;
      for(let i=0;i<n;i++){p+=q;if(p>=1)p--;p2+=qr;if(p2>=1)p2-=p2|0;const m=sin(p2);let y;
        switch(c){case 0:y=sin(p+ix*m);break;case 1:y=sin(p+ix*.45*sin(p+ix*m));break;case 2:p3+=q*3;if(p3>=1)p3-=p3|0;y=sin(p+ix*.6*sin(p3+ix*.6*m));break;case 3:y=sin(p+ix*sin(p+ix*.45*m));break;
          case 4:y=.62*(sin(p+ix*m)+sin(p+.13+ix*.8*sin(p)));break;default:y=.62*(sin(p+ix*m)+sin(p2+.13+ix*.5*sin(p)))}b[i]=y*.707}}
    else switch(c){
      case 0:{if(w===6){for(let i=0;i<n;i++)b[i]=rnd()*.87;break}const pw=w===4?.33:w===5?.1:0,ta=mip(pw?T.saw:[T.sin,T.tri,T.saw,T.sqr][w]||T.saw,f);
        for(let i=0;i<n;i++){p+=q;if(p>=1)p--;if(pw){let u=p+pw;if(u>=1)u--;b[i]=(rd(ta,p)-rd(ta,u))*.62}else b[i]=rd(ta,p)}break}
      case 1:{const d=w===1?4:2,ta=mip(T.saw,f),ts=mip([T.sqr,T.saw,T.sin][w]||T.sqr,f/d),g=ct*1.05,gm=1-.25*ct,qs=q/d;for(let i=0;i<n;i++){p+=q;if(p>=1)p--;p2+=qs;if(p2>=1)p2--;let y;if(w===1){let u=p2+.3;if(u>=1)u--;y=(rd(ts,p2)-rd(ts,u))*.66}else y=rd(ts,p2);b[i]=rd(ta,p)*gm+y*g}break}
      case 2:{ // synchro : l'onde repart à chaque période du maître ; la cassure est arrondie sur deux échantillons
        dc=true;const ch=w>5,r=2**(ct*2.6),pw=w===4?.33:w===5?.1:0,ta=mip(pw?T.saw:[T.sin,T.tri,T.saw,T.sqr,0,0,T.saw,T.saw,T.sqr][w]||T.saw,f*r),va=x=>{x-=x|0;if(!pw)return rd(ta,x);let u=x+pw;if(u>=1)u--;return(rd(ta,x)-rd(ta,u))*.62},h=ch?0:va(0)-va(r-1e-6);
        for(let i=0;i<n;i++){p+=q;if(p>=1)p--;let y=va(p*r);if(ch)y*=w===7?p<.5?1.6-3.2*p:0:1.5-1.5*p;else if(p<q){const t=p/q;y+=h*.5*(2*t-t*t-1)}else if(p>1-q){const t=(p-1)/q;y+=h*.5*(t*t+2*t+1)}b[i]=y}break}
      case 3:{ // Shape : triangle vers dent de scie, dent dédoublée, rapport cyclique, demi-sinus et parabole resserrés
        if(w===0){const ta=mip(T.tri,f),ts=mip(T.saw,f);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;b[i]=rd(ta,p)*(1-ct)+rd(ts,p)*ct}}
        else if(w===1){const ta=mip(T.saw,f);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;let y=rd(ta,p);if(ct>.004){let u=p+.5;if(u>=1)u--;y+=rd(ta,u)*ct*.8}b[i]=y}}
        else if(w===2){const ta=mip(T.saw,f),pw=.5+.47*ct,g=.577*(1+.45*ct);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;let u=p+pw;if(u>=1)u--;b[i]=(rd(ta,p)-rd(ta,u))*g}}
        else{dc=true;const wd=1-.85*ct,ta=mip(w===3?T.demi:T.para,f/wd),e=ta[0],g=1+.5*ct;for(let i=0;i<n;i++){p+=q;if(p>=1)p--;b[i]=(p<wd?rd(ta,p/wd):e)*g}}break}
      case 4:{ // Shape Sine : du sinus pur vers l'onde nommée
        dc=w===2||w===3;const lim=Math.min(.45,2*q);
        if(w===0){const A=Math.max(.5*(1-.97*ct),lim);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;b[i]=-.707*sin((p<A?p*.5/A:.5+(p-A)*.5/(1-A))+.25)}}
        else if(w===1){const W=Math.max(1-.95*ct,2*lim);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;const g=p<.5?0:1,u=(p*2-g)/W;b[i]=.707*sin((g+(u<1?u:1))*.5+.25)}}
        else if(w===2){const W=Math.max(1-.93*ct,2*lim);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;const u=p/W;b[i]=-(.707+.3*ct)*sin((u<1?u:1)+.25)}}
        else if(w===3){const A=Math.min(.5+.46*ct,1-lim);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;b[i]=.707*sin(p<A?p*.5/A:.5+(p-A)*.5/(1-A))}}
        else if(w===4){const x=Math.min(1,ct*4),g=(1+ct*6*(1-clamp((nn-72)/60,0,.8)))*.25;for(let i=0;i<n;i++){p+=q;if(p>=1)p--;const y=sin(p);b[i]=.707*(y*(1-x)+sin(y*g)*x)}}
        else{const ta=mip(w===5?T.saw:T.sqr,f);for(let i=0;i<n;i++){p+=q;if(p>=1)p--;b[i]=.707*sin(p)*(1-ct)+rd(ta,p)*ct}}break}
      case 5:{const l=IV[w]||IV[0],d=.5*ct**1.6,g=.95/Math.sqrt(l.length);b.fill(0,0,n);for(let j=0;j<l.length;j++){const qq=q*2**((l[j]+d*(j===0?-.5:j===1?.5:1))/12),ta=mip(T.saw,qq*SR);let x=j===0?p:j===1?p2:p3;for(let i=0;i<n;i++){x+=qq;if(x>=1)x-=x|0;b[i]+=rd(ta,x)*g}if(j===0)p=x;else if(j===1)p2=x;else p3=x}break}
      default:if(w===2){const r=1+ct*7;for(let i=0;i<n;i++){p+=q;if(p>=1)p--;p2+=q*r;if(p2>=1)p2-=p2|0;b[i]=.4*sin(p)+.85*sin(p)*sin(p2)}} // cloche : modulation d'amplitude
        else if(w===1)for(let i=0;i<n;i++){v.r0+=(rnd()-v.r0)*.018;b[i]=v.r0*9}else for(let i=0;i<n;i++){const x=rnd();v.r0=.99765*v.r0+x*.099;v.r1=.963*v.r1+x*.2965;v.r2=.57*v.r2+x*1.0527;b[i]=(v.r0+v.r1+v.r2+x*.1848)*.34}}
    if(dc){let d=v.dc[k];for(let i=0;i<n;i++){d+=(b[i]-d)*.0012;b[i]-=d}v.dc[k]=d}
    ph[k]=p;ph[8+k]=p2;ph[16+k]=p3}
  synth(v,L,a,n){const P=L.p,s=L.s,E=v.env.tick(tb(ATT,P.aa),tb(DEC,P.ad),P.ad>.997?1:P.as**1.6,rel(P.ar)),M=v.mod.tick(tb(ATT,P.ma),tb(DEC,P.md),P.md>.997?1:P.ms,rel(P.mr)),OE=s.oamt?v.oe.tick(tb(ATT,P.oa),tb(DEC,P.od),P.od>.997?1:0,rel(P.or))*s.oamt*(P.ovel?v.v:1):0;
    if(!v.env.s&&v.rel||v.kill){v.on=false}
    const gk=P.glide>.01?1-Math.exp(-n/SR/exp1(P.glide*.8,.008,1.1)):1;v.pn+=(v.n-v.pn)*gk;v.t+=n;
    const lf=L.lv,dly=clamp(v.t/SR/Math.max(.05,P.vdly??.7)*1.5-.5,0,1),vib=P.vsrc<0?0:sin(L.vp)*(s.vib*(P.vsrc===0?dly:P.vsrc===3?1:this.ss[P.vsrc===1?0:P.vsrc===4?1:2]))*.55;
    const pd=P.lfodst===1?lf*tb(LPT,s.lfoamt):0,nn=v.pn+vib+pd+this.bs*(P.bnd??2)+this.g.tune/100+(P.fine||0)/100+(P.semi||0)+(P.menvp||0)*M*24+(P.opit?Math.sign(OE)*tb(LPT,Math.abs(OE)):0);
    const f=Math.min(mtof(nn),SR*.45),q=f/SR,ct=clamp(s.ctrl+(P.lfodst===2?lf*s.lfoamt*.5:0)+(P.menvc?M*.8*P.menvc:0)+(P.opit?0:OE),0,1),un=P.uni|0,ph=v.ph;
    let st=false;const w=tl,z=tr;w.fill(0);
    if(P.osc===3){const y=v.z;if(!y){v.on=false;return}st=!!y.rr||un>0;if(st)z.fill(0);const inc=2**((nn-y.r)/12)*y.sr/SR,b=y.l,c=y.rr||y.l,nu=un?2:1;
      for(let k=0;k<nu;k++){const o=un?(k?1:-1):0,ic=inc*2**(o*UD[un]/12),gl=un?.75*(1-o*.3):1,gr=un?.75*(1+o*.3):1;let p=k?v.pos2??v.pos:v.pos;for(let i=0;i<n;i++){if(!y.le&&p>=b.length-4){v.on=false;break}if(y.le&&p>=y.le)p-=y.le-y.ls;w[i]+=herm(b,p,y.ls,y.le)*y.g*1.7*gl;if(st)z[i]+=herm(c,p,y.ls,y.le)*y.g*1.7*gr;p+=ic}if(k)v.pos2=p;else v.pos=p}
      if(P.sbr)for(let i=0;i<n;i++){v.lp1+=(w[i]-v.lp1)*.35;w[i]+=(w[i]-v.lp1)*1.1;if(st){v.lp2+=(z[i]-v.lp2)*.35;z[i]+=(z[i]-v.lp2)*1.1}}}
    else if(P.osc===0&&P.oc===6){st=true;z.fill(0);const D=(.02+.58*ct**1.7)*(1+.3*un),ta=mip([T.saw,T.sqr,T.org7,T.vif,T.vifc][P.ow]||T.saw,f*1.02);for(let k=0;k<7;k++){const o=[0,-1,1,-.63,.61,-.27,.25][k],u=Math.min(1,3*ct),g=k?.3+.19*u:1.3-.5*u,qq=q*2**(o*D/12),pl=k?.5+.42*(k&1?1:-1):.5;let p=ph[k];for(let i=0;i<n;i++){p+=qq;if(p>=1)p--;const x=p*TN,j=x|0,y=(ta[j]+(ta[j+1]-ta[j])*(x-j))*g;w[i]+=y*(1.1-pl);z[i]+=y*(.1+pl)}ph[k]=p}}
    else{const l=UNI[un],nu=l.length,gn=1/Math.sqrt(nu)*1.4;if(nu===1)this.gen(v,0,P,ct,q,nn,n,w);else{st=true;z.fill(0);for(let k=0;k<nu;k++){const o=l[k],pl=.5+o*.38;this.gen(v,k,P,ct,q*2**(o*UD[un]/12),nn,n,bf);for(let i=0;i<n;i++){const y=bf[i]*gn;w[i]+=y*(1-pl);z[i]+=y*pl}}}}
    // filtre
    const on=P.fon??1,mv=2**(s.fenv*M*7*(P.velf?v.v:1)+[0,.33,.67,1][P.ktrk|0]*(nn-60)/12+(P.lfodst===0?lf*s.lfoamt*3.5:0)),fc=clamp(frq(s.cut)*mv,14,20000),rs=s.res,ft=on?P.ft|0:-1,Q=.6+rs*rs*(ft===1?11:16),dr=1+(P.fdrv||0)*1.6;
    const F=v.f,ld=v.ld,double=ft===1||ft===3;let LG=0,LS=0,Lk=0;if(ft===6){const g=Math.tan(Math.PI*Math.min(fc,SR*.42)/SR);LG=g/(1+g);LS=1/(1+g);Lk=rs*4.15}
    else if(ft>=0){const q0=double?.62:ft===7?.71:Q,f1=ft===7?clamp(frq(rs)*mv,14,20000):fc,q1=ft===7?.71:Q;F[0].set(fc,q0);F[1].set(f1,q1);if(st){F[2].set(fc,q0);F[3].set(f1,q1)}}
    // échelle à quatre étages, façon filtre à transistors : la résonance garde le grave
    const ech=(x,o)=>{const S=(((ld[o]*LG+ld[o+1])*LG+ld[o+2])*LG+ld[o+3])*LS;let u=tanh((x*(1+Lk*.42)-Lk*S)/(1+Lk*LG**4)*.85)/.85;for(let k=o;k<o+4;k++){const q=(u-ld[k])*LG,y=q+ld[k];ld[k]=y+q;u=y}return u}
    const ve=[0,.5,.8,1][P.vela|0]??1,lev=v.g*(.82*(1-ve)+ve*(.25+.75*v.v**1.3))*(ft>5||ft<0?1:1-rs*.25),g0=v.amp,g1=v.on?E*lev*(1+(P.lfodst===3?lf*s.lfoamt*.5:0)):0;v.amp=g1;const l=L.L,r=L.R;
    const run=(x,A,B,o)=>{if(ft<0)return x;if(P.fdrv)x=tanh(x*dr*1.5)/Math.sqrt(dr);switch(ft){case 0:return A.run(x);case 1:return B.run(A.run(x));case 2:A.run(x);return A.hp;case 3:A.run(x);B.run(A.hp);return B.hp;case 4:A.run(x);return A.bp*1.4;case 6:return ech(x,o);case 7:A.run(x);B.run(x);return(A.lp+B.hp)*.8;/* LP+HP : passe-bas et passe-haut côte à côte, RESONANCE règle le passe-haut */default:A.run(x);return x-A.k*A.bp*1.0}};
    for(let i=0;i<n;i++){const g=(g0+(g1-g0)*i/n)*.52,x=run(w[i],F[0],F[1],0)*g,y=st?run(z[i],F[2],F[3],4)*g:x;l[a+i]+=x*v.pl;r[a+i]+=y*v.pr}}

  process(_,out){const o=out[0],OL=o[0],OR=o[1]||o[0],N=OL.length;for(let a=0;a<N;a+=BL)this.block(OL,OR,a,Math.min(BL,N-a));return this.run}
  block(OL,OR,at,n){const G=this.g;for(let j=0;j<3;j++)this.ss[j]+=(this.src[j]-this.ss[j])*.25;this.bs+=(this.bend-this.bs)*.35;const ml=this.mL??=new Float32Array(BL),mr=this.mR??=new Float32Array(BL);ml.fill(0);mr.fill(0);this.beat+=n/SR*G.bpm/60;let rot=G.rot;if(rot)for(let j=0;j<3;j++)if(G.rm[j]&&this.ss[j]>.5)rot=rot===2?1:2;
    for(const L of this.la){const P=L.p;if(!P)continue;L.smooth(this.ss);const s=L.s;this.arps(L,n);const l=L.L,r=L.R;let act=false;l.fill(0);r.fill(0);
      if(L.org){if(L.org.live()){act=true;L.org.run(l,r,n,P,s,2**((this.bs*2*(P.bnd?1:0)+G.tune/100)/12))}}
      else{L.lfr=P.lfosync?G.bpm/60*DIV[P.lfosync]:lfoh(s.lforate??.5);
        for(let a=0;a<n;a+=SUB){const m=Math.min(SUB,n-a);if(L.kind==='syn'){L.lfo+=L.lfr*m/SR;if(L.lfo>=1){L.lfo-=Math.floor(L.lfo);L.sh=rnd()}L.vp=((L.vp||0)+(2+6*(P.vrate??.6))*m/SR)%1;const p=L.lfo,t=[p<.5?4*p-1:3-4*p,1-2*p,2*p-1,p<.5?1:-1,L.sh][P.lfow|0];L.lv+=(t-L.lv)*(P.lfow===0?1:.55)}
          for(const v of this.v)if(v.on&&v.L===L){act=true;L.kind==='syn'?this.synth(v,L,a,m):this.piano(v,L,a,m)}}
        if(act&&L.kind==='pia'&&P.timb){const[b,t,md]=[[0,0,0],[2,-9,0],[-1,5,1],[-5,8,3],[-3,-3,5],[-8,10,6]][P.timb|0],B=L.tb,fm=P.timb===4?900:P.timb===5?1900:1500;for(let c=0;c<2;c++){B[c].set('l',180,b);B[c+2].set('h',2600,t);B[c+4].set('p',fm,md,.8)}for(let i=0;i<n;i++){l[i]=B[4].run(B[2].run(B[0].run(l[i])));r[i]=B[5].run(B[3].run(B[1].run(r[i])))}}}
      if(L.th>.002){act=true;for(let i=0;i<n;i++){const x=rnd();L.tn+=(x-L.tn)*.035;const y=L.tn*L.th*.16*(L.th<.9?1:.9);l[i]+=y;r[i]+=y;L.th*=.99965}}else L.th=0;
      if(P.arp&&P.arpm===2&&act)this.gate(L,l,r,n);
      if(act)L.tail=SR*(P.rv?RV[P.rty|0][1]*1.3+1:1)+(P.dl?SR*(2+8*(s.dfb||0)):0);else if(L.tail<=0){L.pk*=.9;continue}else L.tail-=n;
      if(L.rs&&P.reson)L.rs.run(l,r,n,s.reso,P.model<2||typeof P.model==='string'?this.sus:0);
      const fx=G.fx,cab=P.eq&&P.amp===5;if(P.m1&&fx)L.m1.run(l,r,n,P.m1,s.m1rate,s.m1amt,G.bpm,P.m1sync|0,P.m1v,this.ss[1]);if(P.m2&&fx)L.m2.run(l,r,n,P.m2,s.m2rate,s.m2amt,P.m2v);
      if(P.eq&&(fx||cab))L.amp.run(l,r,n,P.amp|0,s.drive,s.bass,s.mid,s.midf,s.treb,P.ampv);
      if(fx){if(P.cp)L.cp.run(l,r,n,s.comp,P.cpf);if(P.dl)L.dl.run(l,r,n,s.dtime,P.dsync|0,G.bpm,s.dfb,s.dmix,P.dpp,P.dana,P.dfl|0,P.dfx|0,P.dfv);if(P.rv)L.rv.run(l,r,n,P.rty|0,s.rmix,P.rtone|0,P.rvv)}
      if(cab)L.amp.rot.run(l,r,n,rot,s.drive,G.ang); // la cabine est au bout de la chaîne
      const g=P.on&&(G.solo<0||G.solo===L.i)?s.vol*s.vol*.992:0,g0=L.g0,pa=s.pan??.5,p0=L.pn;L.g0+=(g-g0)*.3;L.pn=pa;let pk=0;for(let i=0;i<n;i++){const h=g0+(L.g0-g0)*i/n,x=l[i]*h*Math.min(1,2-2*pa),y=r[i]*h*Math.min(1,2*pa);ml[i]+=x;mr[i]+=y;const q=Math.abs(x)+Math.abs(y);if(q>pk)pk=q}L.pk=Math.max(pk*.5,L.pk*.94);if(!(pk<50)){this.hush(L,true);for(const k of['m1','m2','amp','cp','dl','rv'])L[k]=new L[k].constructor;if(L.org)L.org=new Organ}}
    const M0=this.ma;this.ma+=(G.master-this.ma)*.2;let pk=0;for(let i=0;i<n;i++){const m=(M0+(this.ma-M0)*i/n)**2*1.5;let x=ml[i]*m,y=mr[i]*m;this.d0=(this.d0||0)+(x-(this.d0||0))*.0009;this.d1=(this.d1||0)+(y-(this.d1||0))*.0009;x-=this.d0;y-=this.d1;const a=Math.max(Math.abs(x),Math.abs(y));const w=a>.89?.89/a:1;this.lim+=(w-this.lim)*(w<this.lim?.08:.00008);x*=this.lim;y*=this.lim;x=Math.abs(x)>.9?Math.sign(x)*(.9+.1*tanh((Math.abs(x)-.9)*10)):x;y=Math.abs(y)>.9?Math.sign(y)*(.9+.1*tanh((Math.abs(y)-.9)*10)):y;OL[at+i]=x;OR[at+i]=y;if(a>pk)pk=a}
    this.pkL=Math.max(pk,this.pkL*.95);this.n+=n;if(this.n>SR*.05){this.n=0;let c=0;for(const v of this.v)if(v.on)c++;this.port.postMessage({t:'vu',m:this.pkL,l:this.la.map(L=>L.pk),v:c,ph:this.la[0].amp.rot.h})}}
}
/* modèles de piano : nom de banque enregistrée, ou numéro d'un modèle calculé */
const PIA={0:'grand',1:'droit',2:'tines',3:1,4:2,5:0,6:'marimba',7:'glock'};
registerProcessor('norrsken',Moteur);
/* enregistreur : rend le son de l'entrée, bloc par bloc, pour l'échantillonneur */
registerProcessor('capteur',class extends AudioWorkletProcessor{constructor(){super();this.a=[[],[]];this.n=0;this.go=true;this.port.onmessage=()=>this.go=false}
  process(i){const x=i[0];if(x&&x.length){for(let c=0;c<2;c++)this.a[c].push((x[c]||x[0]).slice());this.n+=x[0].length}else{for(let c=0;c<2;c++)this.a[c].push(new Float32Array(128));this.n+=128}
    if(this.n>=2048){const o=this.a.map(l=>{const b=new Float32Array(this.n);let p=0;for(const y of l){b.set(y,p);p+=y.length}return b});this.port.postMessage(o,o.map(b=>b.buffer));this.a=[[],[]];this.n=0}return this.go}});
