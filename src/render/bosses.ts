import { DUET_WINDOW, FP } from '../game/const.ts';
import { type Formed, hazards, type Hazard, heart, hitsOf, keyX, litLevel, openFor, phases, rise, rod, ROD, twinRect, weightAt } from '../game/bosses.ts';
import { covered, type Sim } from '../game/sim.ts';
import type { Monster, NoteKind } from '../game/types.ts';

/** Disegno dei mostri finali: la forma dello strumento, fatta di neve, onde e inchiostro. */
type G = CanvasRenderingContext2D;
interface Pose { open?: number; suck?: number; blow?: number; plug?: number; on?: number; h?: number; swell?: number; asks?: string[] | undefined; lit?: number; mute?: number; walk?: boolean; both?: boolean; f?: number; z?: number; a?: number; weak?: boolean; w?: number; L?: number; arm?: number; arm2?: number; look?: boolean; hit?: number }
export interface Brush { t: number; snow: readonly HTMLCanvasElement[]; colour(k: NoteKind): string; note(k: NoteKind, r: number, c: string): void; calm: boolean }
const INK='#232323',MID='#7d7d7d',PALE='#c9c9c9',WHITE='#f4f4f4',PI=Math.PI;
const C={b:'#f2b705',m:'#d63a3f',l:'#1fc7a5',s:'#5b3fd6'};
let snow: readonly HTMLCanvasElement[]=[], calm=false;
const cl=(v: number,a=0,b=1): number=>Math.max(a,Math.min(b,v));
const pat=(g: G,t: number): CanvasPattern=>g.createPattern(snow[Math.floor(t*(calm?4:14))%6]!,'repeat')!;
const noise=(g: G,t: number,path: ()=>void,lw=4): void=>{g.beginPath();path();g.fillStyle=pat(g,Math.abs(t));g.fill();if(lw){g.strokeStyle=INK;g.lineWidth=lw;g.lineJoin='round';g.stroke()}};
const wave=(g: G,t: number,x: number,y: number,w: number,a: number,col: string,lw=3,f=9): void=>{g.strokeStyle=col;g.lineWidth=lw;g.beginPath();for(let i=0;i<=20;i++){const q=i/20;g.lineTo(x+(q-.5)*w,y+Math.sin(q*f*PI+t*14)*a*Math.sin(q*PI)*(i%2?1:-.6))}g.stroke()};
const ell=(g: G,x: number,y: number,rx: number,ry=rx,r=0): void=>{g.beginPath();g.ellipse(x,y,rx,ry,r,0,7)};

const FORMS: Record<Formed, (g: G, t: number, o: Pose) => void> = {
piano(g, t, o) {const op=o.open||0,j=Math.sin(t*9)*1.5;g.save();g.translate(0,j);g.strokeStyle=INK;g.lineCap='round';
 for(const[x,b]of[[-92,-10],[10,8],[98,14]] as const){g.lineWidth=17;g.strokeStyle=INK;g.beginPath();g.moveTo(x,-70);g.lineTo(x+b,-34);g.lineTo(x-b*.4,-4-j);g.stroke();g.lineWidth=9;g.strokeStyle=MID;g.stroke();g.fillStyle=INK;ell(g,x-b*.4,-5-j,9);g.fill()}
 // gola
 g.fillStyle=INK;g.beginPath();g.moveTo(-118,-96);g.lineTo(112,-96);g.lineTo(112,-118);g.lineTo(-118,-118-op*46);g.fill();
 if(op>.1){g.globalAlpha=op;for(let i=0;i<9;i++){g.strokeStyle=i%2?PALE:WHITE;g.lineWidth=2;g.beginPath();g.moveTo(-100+i*24,-98);g.lineTo(-92+i*24,-112-op*(44-i*5));g.stroke()}g.fillStyle=WHITE;g.strokeStyle=INK;g.lineWidth=3;ell(g,-40,-122-op*8,12*op+3);g.fill();g.stroke();g.globalAlpha=1}
 noise(g,t,()=>{g.moveTo(-126,-66);g.lineTo(122,-66);g.lineTo(126,-98);g.lineTo(-126,-98);g.closePath()});
 // coperchio: la mascella
 g.save();g.translate(112,-110);g.rotate(op*.42);noise(g,t+3,()=>{g.moveTo(8,8);g.lineTo(-242,8);g.quadraticCurveTo(-246,-22,-196,-26);g.quadraticCurveTo(-130,-32,-104,-62);g.quadraticCurveTo(-64,-104,-10,-70);g.quadraticCurveTo(16,-48,8,8)});wave(g,t,-120,-14,190,7,WHITE,3,11);
 for(let i=0;i<10;i++){g.fillStyle=INK;g.fillRect(-234+i*23,6,9,18+(i%3)*4)}g.restore();
 // tasti storti: i denti
 for(let i=0;i<11;i++){g.save();g.translate(-120+i*22.6,-92);g.rotate(Math.sin(i*5.3)*.16+Math.sin(t*12+i)*.03);g.fillStyle=WHITE;g.strokeStyle=INK;g.lineWidth=2.5;const h=30+Math.abs(Math.sin(i*3.1))*18;g.fillRect(0,0,20,h);g.strokeRect(0,0,20,h);g.restore()}
 g.restore()},
ottoni(g, t, o) {const suck=o.suck||0,blow=o.blow||0,pl=o.plug||0,s=1+blow*.06*Math.sin(t*40)-suck*.03;g.save();g.scale(s,s);
 const tube=(f: () => void, w: number): void =>{g.lineCap='round';g.beginPath();f();g.strokeStyle=INK;g.lineWidth=w+8;g.stroke();g.strokeStyle=pat(g,t);g.lineWidth=w;g.stroke()};
 for(const x of[-34,40]){g.strokeStyle=INK;g.lineWidth=14;g.beginPath();g.moveTo(x,-50);g.lineTo(x+(x<0?-10:12),-6);g.stroke();g.lineWidth=20;g.beginPath();g.moveTo(x+(x<0?-24:0),-6);g.lineTo(x+(x<0?0:26),-6);g.stroke()}
 tube(()=>{g.arc(10,-96,58,0,2*PI)},26);tube(()=>{g.arc(14,-104,28,.5,5.4)},18);
 tube(()=>{g.moveTo(40,-150);g.quadraticCurveTo(92,-170,84,-104);g.quadraticCurveTo(80,-50,30,-44)},20);
 for(let i=0;i<3;i++){g.fillStyle=PALE;g.strokeStyle=INK;g.lineWidth=3;const y=-150-(Math.sin(t*10+i*2)>0?6:0);g.fillRect(-14+i*20,y,12,30);g.strokeRect(-14+i*20,y,12,30);ell(g,-8+i*20,y,9,5);g.fill();g.stroke()}
 const bell=(x: number, y: number, r: number, L: number, W: number, i: number): void =>{g.save();g.translate(x,y);g.rotate(r);const w=W*(1+(i===o.on?suck*.22+blow*.12*Math.sin(t*50):0));noise(g,t+i,()=>{g.moveTo(0,-11);g.quadraticCurveTo(L*.62,-12,L,-w);g.lineTo(L,w);g.quadraticCurveTo(L*.62,12,0,11);g.closePath()});g.fillStyle=INK;ell(g,L,0,w*.32,w);g.fill();g.strokeStyle=INK;g.lineWidth=4;g.stroke();if(i<pl){g.fillStyle=[C.b,C.m,C.l][i]!;ell(g,L,0,w*.42,w*.86);g.fill();g.stroke()}else if(i===o.on&&suck>.1){g.strokeStyle=WHITE;g.lineWidth=2;for(let q=0;q<3;q++){const k=(q/3+t*1.4)%1;g.globalAlpha=suck*k;ell(g,L,0,w*.3*(1-k),w*(1-k));g.stroke()}g.globalAlpha=1}g.restore()};
 bell(6,-146,-1.65,84,38,2);bell(-44,-140,PI+.32,88,40,1);bell(-40,-62,PI-.04,98,46,0);
 g.restore()},
flauto(g, t, o) {const h=o.h??1,s=o.swell||0;if(h<=0)return;g.save();g.beginPath();g.rect(-300,-400,600,400);g.clip();g.translate(0,(1-h)*250);
 const P: [number, number][]=[[0,60],[4,-40],[46,-104],[30,-170],[-34,-196],[-96,-168]],at=(q: number): [number, number] =>{const n=P.length-1,i=Math.min(n-1,Math.floor(q*n)),u=q*n-i,p=(k: number)=>P[cl(k,0,n)]!,f=(c: 0 | 1)=>{const a=p(i-1)[c],b=p(i)[c],d=p(i+1)[c],e=p(i+2)[c];return .5*(2*b+(d-a)*u+(2*a-5*b+4*d-e)*u*u+(3*b-a-3*d+e)*u*u*u)};return[f(0)+Math.sin(t*3+q*6)*5*q,f(1)]};
 const w=44+s*16,line=(): void =>{g.beginPath();for(let i=0;i<=30;i++)g.lineTo(...at(i/30))};g.lineCap='butt';g.lineJoin='round';line();g.strokeStyle=INK;g.lineWidth=w+9;g.stroke();line();g.strokeStyle=pat(g,t);g.lineWidth=w;g.stroke();
 for(const q of[.18,.52,.8]){const[a,b]=at(q),[c,d]=at(q+.02),r=Math.atan2(d-b,c-a);g.save();g.translate(a,b);g.rotate(r);g.fillStyle=PALE;g.strokeStyle=INK;g.lineWidth=3;g.fillRect(-7,-w/2-6,14,w+12);g.strokeRect(-7,-w/2-6,14,w+12);g.restore()}
 [.28,.36,.44,.61,.69].forEach((q,i)=>{const[a,b]=at(q),op=s>.2;g.fillStyle=op?(o.asks?o.asks[i%2]!:WHITE):INK;g.strokeStyle=INK;g.lineWidth=3;ell(g,a,b,op?9+s*3:6);g.fill();g.stroke()});
 const[a,b]=at(1);g.save();g.translate(a,b);g.rotate(PI-.45);noise(g,t+2,()=>{g.moveTo(-6,-w/2-5);g.lineTo(38,-w/2+2);g.lineTo(62,-6);g.lineTo(62,4+s*12);g.lineTo(-6,w/2+5);g.closePath()});g.fillStyle=INK;g.beginPath();g.moveTo(16,-w/2+6);g.lineTo(34,-w/2+8);g.lineTo(26,-2);g.closePath();g.fill();g.restore();g.restore()},
organo(g, t, o) {const n=[70,104,138,166,138,104,70],lit=o.lit??-1,mute=o.mute||0,b=Math.sin(t*4)*3;g.save();
 for(let i=0;i<6;i++){const x=-78+i*31,up=Math.max(0,Math.sin(t*5+i*1.9))*(o.walk?14:3);g.strokeStyle=INK;g.lineWidth=15;g.lineCap='butt';g.beginPath();g.moveTo(x*.8,-58);g.lineTo(x*1.32,-30-up);g.lineTo(x*1.22,-2-up);g.stroke();g.strokeStyle=PALE;g.lineWidth=8;g.stroke()}
 g.translate(0,b);n.forEach((h,i)=>{const x=-93+i*27,on=i===lit||i===6-lit&&o.both,mu=i<mute;g.save();if(mu)g.globalAlpha=.55;const y=-74-h;noise(g,t+i,()=>{g.moveTo(x,-74);g.lineTo(x,y);g.lineTo(x+24,y);g.lineTo(x+24,-74);g.closePath()},3.5);g.fillStyle=on?C.m:mu?C.b:INK;g.strokeStyle=INK;g.lineWidth=2.5;g.beginPath();g.moveTo(x+3,-92);g.lineTo(x+12,-120);g.lineTo(x+21,-92);g.closePath();g.fill();g.stroke();g.fillStyle=INK;ell(g,x+12,y,12,4);g.fill();if(on){g.strokeStyle=INK;for(let q=0;q<3;q++)wave(g,t,x+12,y-12-q*11,26+q*9,4,INK,2.5,5)}g.restore()});
 noise(g,t+4,()=>{g.moveTo(-108,-84);g.lineTo(108,-84);g.lineTo(88,-42);g.lineTo(-88,-42);g.closePath()});for(let i=0;i<9;i++){g.fillStyle=i%2?INK:WHITE;g.strokeStyle=INK;g.lineWidth=2;g.fillRect(-74+i*16.5,-70,15,18+(i*7%3)*3);g.strokeRect(-74+i*16.5,-70,15,18+(i*7%3)*3)}
 g.restore()},
riflesso(g, t, o) {g.save();g.scale((o.f||-1)*(o.z||1.5),o.z||1.5);g.globalAlpha=o.a??1;for(let i=0;i<3;i++){g.save();g.translate(Math.sin(t*11+i*2)*(o.weak?7:2.5),0);g.beginPath();g.rect(-40,-62+i*21,80,21);g.clip();
 g.strokeStyle=INK;g.lineCap='round';g.lineWidth=6;g.beginPath();g.moveTo(-3,-13);g.lineTo(-7,-2);g.moveTo(3,-13);g.lineTo(7,-2);g.stroke();
 noise(g,t,()=>{g.moveTo(-2,-31);g.quadraticCurveTo(-18,-28,-24,-10);g.quadraticCurveTo(-10,-16,-4,-10)},2);noise(g,t+1,()=>g.roundRect(-9,-30,18,21,7),2.5);noise(g,t+2,()=>g.ellipse(1,-36,13,10.5,-.25,0,7),2.5);g.fillStyle=WHITE;g.fillRect(2,-39,3,6);g.fillRect(8,-39,3,6);g.fillStyle=INK;g.fillRect(9,-26,12,7);g.restore()}
 wave(g,t,0,-48,34,3,INK,1.6,5);g.restore()},
metronomo(g, t, o) {const a=o.a??Math.sin(t*2)*.8,op=o.open||0,w=o.w??.62;g.save();for(const[x,q]of[[-52,-14],[-18,6],[22,-6],[54,14]] as const){g.strokeStyle=INK;g.lineWidth=11;g.lineCap='round';g.beginPath();g.moveTo(x,-34);g.lineTo(x+q,-18);g.lineTo(x+q*.3,-3);g.stroke()}
 g.rotate(.07+Math.sin(t*3)*.02);noise(g,t,()=>{g.moveTo(-78,-30);g.lineTo(80,-30);g.lineTo(42,-210);g.quadraticCurveTo(4,-236,-34,-206);g.closePath()});
 g.fillStyle='rgba(244,244,244,.86)';g.strokeStyle=INK;g.lineWidth=3;g.beginPath();g.moveTo(-46,-74);g.lineTo(48,-74);g.lineTo(28,-192);g.lineTo(-22,-190);g.closePath();g.fill();g.stroke();for(let i=0;i<8;i++){g.beginPath();g.moveTo(-10+i%2*4,-90-i*12.5);g.lineTo(14,-90-i*12.5);g.stroke()}
 if(op>0){g.fillStyle=INK;g.fillRect(-26,-70,54,34);g.fillStyle=WHITE;ell(g,1,-53,13*op);g.fill();g.fillStyle=C.m;ell(g,1,-53,7*op);g.fill();g.fillStyle=PALE;g.fillRect(-26-40*op,-70,38*op+2,34);g.strokeRect(-26-40*op,-70,38*op+2,34)}else{g.fillStyle=PALE;g.fillRect(-26,-70,54,34);g.strokeRect(-26,-70,54,34)}
 g.translate(2,-84);g.rotate(a);const L=o.L??176;g.strokeStyle=INK;g.lineWidth=9;g.beginPath();g.moveTo(0,24);g.lineTo(0,-L);g.stroke();g.strokeStyle=PALE;g.lineWidth=3;g.stroke();g.translate(0,-L*w);noise(g,t+2,()=>{g.moveTo(-27,-19);g.lineTo(27,-19);g.lineTo(19,20);g.lineTo(-19,20);g.closePath()});g.restore()},
tacet(g, t, o) {const b=Math.sin(t*2)*5,arm=o.arm??.4;g.save();g.translate(0,b-10);const V='#0c0c0d';g.fillStyle=V;g.beginPath();g.moveTo(-26,-196);g.quadraticCurveTo(-66,-184,-70,-120);g.quadraticCurveTo(-74,-50,-96,4);for(let i=0;i<=8;i++){const x=-96+i*24;g.lineTo(x+12,(i%2?-26:6)+Math.sin(t*3+i)*6)}g.quadraticCurveTo(74,-60,70,-120);g.quadraticCurveTo(66,-184,26,-196);g.closePath();g.fill();
 g.fillStyle='#e6e6e6';g.beginPath();g.moveTo(-13,-190);g.lineTo(13,-190);g.lineTo(0,-120);g.closePath();g.fill();g.fillStyle=V;g.beginPath();g.moveTo(0,-178);g.lineTo(-13,-187);g.lineTo(-13,-169);g.closePath();g.moveTo(0,-178);g.lineTo(13,-187);g.lineTo(13,-169);g.closePath();g.fill();
 // testa: una pausa di semibreve
 g.fillRect(-58,-250,116,10);g.fillRect(-32,-242,64,36);g.fillStyle=WHITE;g.fillRect(-18,-227,11,o.look?3:9);g.fillRect(8,-227,11,o.look?3:9);
 const L=(s: number, a: number, st: number): void =>{g.strokeStyle=V;g.lineWidth=20;g.lineCap='round';g.beginPath();g.moveTo(s*54,-164);const ex=s*(98+a*8),ey=-126-a*92;g.quadraticCurveTo(s*92,-128,ex,ey);g.stroke();g.fillStyle='#e6e6e6';ell(g,ex,ey,10);g.fill();if(st){g.strokeStyle=INK;g.lineWidth=5;g.beginPath();g.moveTo(ex,ey);g.lineTo(ex+s*30-a*14,ey-54*a+16);g.stroke();g.strokeStyle=WHITE;g.lineWidth=2.5;g.stroke()}};L(-1,arm,1);L(1,o.arm2??.15,0);
 if(o.hit){g.globalAlpha=o.hit;[C.b,C.m,C.l,C.s].forEach((c,i)=>{g.strokeStyle=c;g.lineWidth=6;g.beginPath();g.moveTo(-44+i*28,-150);g.lineTo(-30+i*20,-20);g.stroke()});g.globalAlpha=1}g.restore()}
};

function pose(sim: Sim, m: Monster): Pose {
  const b = m.boss, hits = b ? hitsOf(m) : 0, t = sim.beat / 60;
  if (!b) return { walk: true, lit: -1, mute: sim.escortHits };
  const down = m.stun > 0 || m.born > 0, last = phases(m)[b.ph]!, left = last - b.k, ramp = Math.min(1, b.k / 14, left / 14);
  switch (b.form) {
    case 'piano': return { open: b.ph === 3 && !down ? ramp : 0 };
    case 'ottoni': return { suck: b.ph === 1 && !down ? ramp : 0, blow: b.ph === 3 && !down ? 1 : b.ph === 2 && !down ? 0.5 : 0, plug: hits, on: hits < 3 ? hits : b.n % 3 };
    case 'flauto': { const ask = sim.askOf(m); return { h: m.stun > 0 ? Math.max(0, m.stun / 50 - 1) : down ? 0 : rise(b), swell: b.ph === 3 && !down ? ramp : 0, asks: ask?.map((k) => (k === 'semicroma' ? C.b : C.m)) }; }
    case 'organo': return { lit: b.ph === 2 && !down ? [1, 0, 3][litLevel(m)]! : -1, mute: hits, walk: false };
    case 'riflesso': return { f: m.face, z: 1.18, weak: openFor(sim, m) === 0 };
    case 'metronomo': { const d = rod(m); return { a: Math.atan2(d.x, -d.y), L: ROD, w: weightAt(m), open: b.ph === 1 && !down ? ramp : 0 }; }
    case 'tacet': return { arm: b.ph === 1 || b.ph === 2 ? 0.5 + 0.5 * Math.sin(t * 12) : 0.3, arm2: b.ph === 2 ? 0.8 : 0.15, hit: openFor(sim, m) > 0 ? 1 : 0, look: down };
  }
}

export function drawBoss(g: G, sim: Sim, m: Monster, q: Brush): void {
  snow = q.snow; calm = q.calm;
  const x = m.x / FP, y = m.y / FP, form = m.form as Formed, t = q.t / 60, b = m.boss, o = pose(sim, m);
  g.save(); g.lineCap = 'round';
  if (form === 'flauto') { g.beginPath(); g.rect(x - 400, y - 600, 800, 608); g.clip(); }
  g.translate(x, y);
  if (m.born > 0) { const k = 1 - Math.min(1, m.born / 88); g.globalAlpha = 0.25 + 0.75 * k; g.scale(1, Math.max(0.05, k)); }
  if (m.escort) g.globalAlpha = m.stun > 0 ? 0.3 : 0.55;
  if (m.clang > 8) g.translate((m.clang % 4) - 2, 0);
  if (m.hurt > 0) g.translate(((m.hurt * 7) % 9) - 4, 0);
  if (m.stun > 0) g.scale(1.04, 0.93);
  FORMS[form](g, t, o);
  g.restore();
  if (b) for (const w of b.twins) if (w.gone < 40) { const r = twinRect(w); g.save(); g.translate((r.l + r.r) / 2, r.b); FORMS.riflesso(g, t + 1, { f: m.face * (w.fake ? -1 : 1), z: 1.18, a: 1 - w.gone / 40, weak: o.weak ?? false }); g.restore(); }
  // le due note da suonare, accese da quelle arrivate
  if (m.stun > 0 || m.born > 0) return;
  const ask = sim.askOf(m), open = !b || openFor(sim, m) > 0;
  const list: (NoteKind | null)[] = ask ?? [null, null], got = ask ? covered(m.voices.filter((v) => sim.tick - v.t <= DUET_WINDOW), ask) : m.voices.filter((v) => sim.tick - v.t <= DUET_WINDOW).length;
  // dove il fumetto non copre il mostro né i comandi in alto: scarto da (x, y)
  const [ox, oy] = ({ piano: [-150, -170], ottoni: [-178, -206], flauto: [100, -180], organo: b ? [-170, 0] : [0, -150], riflesso: [0, -94], metronomo: [112, -196], tacet: [m.face * 150, -196] } as const)[form];
  const cx = x + ox, cy = form === 'organo' && b ? heart(m).y - 26 : y + oy;
  list.forEach((k, i) => {
    const X = cx + (i - 0.5) * 52; g.save(); g.globalAlpha = open || !b ? 1 : 0.45; g.translate(X, Math.max(cy, (b?.arena.area.t ?? -9999) + 30));
    g.fillStyle = i < got ? (k ? q.colour(k) : C.l) : WHITE; g.strokeStyle = INK; g.lineWidth = 3; ell(g, 0, 0, 22); g.fill(); g.stroke();
    if (k && i >= got) { g.translate(-3, 8); q.note(k, 8, q.colour(k)); } g.restore();
  });
}

const drop = (g: G, t: number, z: Hazard): void => {
  const x = (z.r.l + z.r.r) / 2, b = z.r.b - 8, w = z.r.r - z.r.l;
  // il bersaglio si scurisce per intero, con un segno che batte sempre più fitto
  const blink = calm || Math.sin(z.q * z.q * 60) > -0.2;
  g.fillStyle = `rgba(35,35,35,${z.on ? 0.75 : 0.25 + 0.45 * z.q})`; g.fillRect(z.r.l, b, w, 64);
  if (!z.on && blink) { g.fillStyle = C.m; g.strokeStyle = WHITE; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 13, b - 34); g.lineTo(x + 13, b - 34); g.lineTo(x, b - 10); g.closePath(); g.stroke(); g.fill(); }
  // appeso dove si vede anche sul telefono: scende piano, trema, poi cade
  const hang = b - 196 + z.q * 34, y = z.on ? b : z.q > 0.84 ? hang + ((z.q - 0.84) / 0.16) ** 2 * (b - hang) : hang;
  if (!z.on && !calm && z.q > 0.55) g.translate(Math.sin(t * 60) * 2, 0);
  if (z.look === 'pezzo') { noise(g, t, () => { for (let i = 0; i < 9; i++) { const a = (i / 9) * 2 * PI, r = i % 2 ? 14 : 22; g.lineTo(x + Math.cos(a) * r, y - 20 + Math.sin(a) * r); } g.closePath(); }, 3); return; }
  g.fillStyle = PALE; g.strokeStyle = INK; g.lineWidth = 3; g.fillRect(x - 5, y - 330, 10, 300); g.strokeRect(x - 5, y - 330, 10, 300);
  noise(g, t, () => { g.moveTo(x - 25, y - 42); g.lineTo(x + 25, y - 42); g.lineTo(x + 21, y - 4); g.quadraticCurveTo(x, y + 4, x - 21, y - 4); g.closePath(); }, 3.5);
};

export function drawHazards(g: G, m: Monster, q: Brush): void {
  snow = q.snow; calm = q.calm; const t = q.t / 60;
  for (const z of hazards(m)) {
    const { l, r, t: top, b } = z.r, w = r - l, x = (l + r) / 2;
    g.save();
    switch (z.look) {
      case 'martello': case 'pezzo': drop(g, t, z); break;
      case 'soffio':
        if (!z.on) { g.globalAlpha = 0.2 + 0.4 * z.q; for (let i = 0; i < 4; i++) wave(g, t, x, top + ((i + 0.5) * (b - top)) / 4, w, 4, INK, 1.5, 20); break; }
        g.globalAlpha = 0.85; noise(g, t, () => g.rect(l, top, w, b - top), 0); g.globalAlpha = 1; for (let i = 0; i < 5; i++) wave(g, t + i, x, top + ((i + 0.5) * (b - top)) / 5, w, 7, i % 2 ? WHITE : INK, 3, 22); break;
      case 'fischio': g.globalAlpha = z.on ? 1 : 0.25; for (let i = 0; i < (z.on ? 3 : 1); i++) wave(g, t + i, x, (top + b) / 2 + (i - (z.on ? 1 : 0)) * 7, w, z.on ? 6 : 2, i % 2 ? WHITE : INK, z.on ? 3 : 1.5, 26); break;
      case 'polvere': for (let i = 0; i < 16; i++) { const k = (i / 16 + t * 1.5) % 1; g.globalAlpha = (0.4 + 0.6 * z.q) * (1 - k); g.fillStyle = i % 2 ? INK : MID; ell(g, x + Math.sin(i * 5) * 40, b - 8 - k * 74, 3 + (i % 3)); g.fill(); } break;
      case 'coda': g.beginPath(); g.rect(l - 20, top - 60, w + 40, b - top + 60); g.clip(); noise(g, t, () => { g.moveTo(x - 22, b + 20); g.lineTo(x - 20, top + 40); g.lineTo(x - 9, top); g.lineTo(x + 9, top); g.lineTo(x + 20, top + 40); g.lineTo(x + 22, b + 20); g.closePath(); }); g.fillStyle = INK; for (const k of [60, 90]) { ell(g, x, top + k, 7); g.fill(); } break;
      case 'colonna':
        if (!z.on) { g.fillStyle = INK; g.globalAlpha = 0.25 + 0.6 * z.q; g.fillRect(l, b - 8, w, 12); g.globalAlpha = 0.12; g.fillRect(l, top, w, b - top); break; }
        { const k = Math.min(1, z.q * 5, (1 - z.q) * 5 + 0.3); g.globalAlpha = 0.95; noise(g, t, () => g.rect(x - (w / 2) * k, top, w * k, b - top), 3); for (let i = 0; i < 6; i++) wave(g, t + i, x, top + 30 + i * 58, w * k, 7, WHITE, 3, 5); } break;
      case 'onda': noise(g, t, () => { g.moveTo(l - 10, b); g.quadraticCurveTo(x - 4, top - 14, x + 4, top - 6); g.quadraticCurveTo(r, top + 10, r + 10, b); g.closePath(); }, 3); break;
      case 'asta': break; // è già parte del mostro
    }
    g.restore();
  }
}

/** tasti dello Scordato: quello da pestare è acceso */
export const litKey = (sim: Sim, arena: number, x: number): 'acceso' | 'aspetta' | null => {
  const m = sim.monsters.find((q) => q.arena === arena && q.boss?.form === 'piano' && q.hp > 0 && q.stun === 0 && q.born === 0), b = m?.boss;
  return b && Math.abs(keyX(b, b.lit) - x) < 4 ? (b.ph >= 2 ? 'acceso' : 'aspetta') : null;
};
