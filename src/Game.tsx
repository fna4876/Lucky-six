"use client";
import {useState,useEffect,useRef,useCallback} from "react";
import {Ticket,Wallet,Trophy,History,Coins,Clock,Shuffle,Check,Settings,RotateCcw,Menu,GlassWater,Volume2,VolumeX,Plus,Minus,ShieldCheck,Layers,Star,Sparkles,RefreshCw,UserRound,LogOut,UserPlus,ChevronDown} from "lucide-react";
import {SCRATCH,fmt,ballColor,START} from "../lib/game";

type BallNum={n:number[],q:number};
type LottoOrder={id:string,round:number,qty:number,cost:number,created:number,settled:number,prize:number,wins:number[],tickets:BallNum[]};
type ScratchOrder={id:string,type:number,qty:number,cost:number,created:number,claimed:boolean,total:number|null,prizes:number[]};
type Round={id:number,numbers:number[],bonus:number,prizes:number[],winners:number[],sales:number,rollover:number};
type State={me:{nickname:string,balance:number,earned:number,spent:number,best:number,resets:number,rank:number},board:{rank:number,me:boolean,nickname:string,balance:number,best:number}[],last:Round[],orders:LottoOrder[],scratch:ScratchOrder[],pools:{type:number,series:number,remaining:number,topRemaining:number}[],round:number,endsAt:number,intervalMs?:number,serverTime:number,sales:number,plays:number,jackpot:number,currentQty:number};
const COLORS:Record<string,string>={gold:"#efb844",blue:"#519ae3",coral:"#ec7465",gray:"#a2b0c2",green:"#58c68d"};
const nav=[{id:"lotto",name:"로또 6/45",icon:Ticket},{id:"scratch",name:"스크래치",icon:Coins},{id:"rank",name:"순위",icon:Trophy},{id:"history",name:"내 복권",icon:History},{id:"settings",name:"설정",icon:Settings}] as const;
type Tab=typeof nav[number]["id"];
function Ball({n,size="normal",chosen=false}:{n:number,size?:string,chosen?:boolean}){return <span className={"ball "+ballColor(n)+" "+size+(chosen?" chosen":"")}>{n}</span>}
function BallRow({nums,bonus,size="small"}:{nums:number[],bonus?:number,size?:string}){return <div className="ballrow">{nums.map((n,i)=><Ball key={i} n={n} size={size}/>)}{bonus!==undefined&&<><span className="bonusplus">+</span><Ball n={bonus} size={size}/></>}</div>}
// The spotlight never chooses a number: it only displays the current server result.
function DrawSpotlight({reveal,live}:{reveal:number[],live:boolean}){
 const n=reveal.at(-1),bonus=reveal.length===7;
 return <div className="draw-spotlight" role="status" aria-live="polite" aria-atomic="true">
  <span className="spotlight-kicker"><span className="live-dot"/>{live?"실시간 추첨":"추첨 다시보기"}</span>
  {n===undefined?<div className="spotlight-wait" aria-label="당첨 공 추첨 중"><span className="spotlight-loader"/><strong>공을 섞는 중...</strong></div>:
   <><span className={"spotlight-label "+(bonus?"is-bonus":"")}>{bonus?"보너스 번호":`당첨번호 ${reveal.length} / 6`}</span><div className={"spotlight-ball "+ballColor(n)} key={n} aria-label={`${n}번 공`}><span>{n}</span></div></>}
 </div>
}
function ClockText({ends,offset}:{ends:number,offset:number}){const [now,setNow]=useState(Date.now());useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(t)},[]);let s=Math.max(0,Math.ceil((ends-now-offset)/1000));return <>{String(Math.floor(s/60)).padStart(2,"0")}<span>:</span>{String(s%60).padStart(2,"0")}</>}
function localDate(n:number){return new Date(n).toLocaleString("ko-KR",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});}

// A perspective renderer for a contained 3D particle system. Outcomes come from the shared server, not this visual.
export function Machine({spinning,reveal}:{spinning:boolean,reveal:number[]}){
 const c=useRef<HTMLCanvasElement>(null);const spin=useRef(spinning);spin.current=spinning;
 const removed=useRef(reveal);removed.current=reveal;
 useEffect(()=>{
  const canvas=c.current;if(!canvas)return;const ctx=canvas.getContext("2d");if(!ctx)return;
  let id=0,last=0;
  const balls=Array.from({length:45},(_,i)=>{const phi=Math.random()*Math.PI*2,z=Math.random()*1.5-.75,rr=Math.sqrt(1-z*z)*Math.sqrt(Math.random())*.84;return {n:i+1,x:rr*Math.cos(phi),y:rr*Math.sin(phi),z,vx:(Math.random()-.5)*1.1,vy:(Math.random()-.5)*1.1,vz:(Math.random()-.5)*1.1}});
  function render(t:number){
   if(!ctx||!canvas)return;const dpr=Math.min(2,devicePixelRatio||1),rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(!w||!h){id=requestAnimationFrame(render);return}
   if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
   ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);const dt=Math.min(.035,(t-last)/1000||.016);last=t;
   const cx=w/2,cy=h*.48,R=Math.min(w*.32,h*.39);
   const vlim=spin.current?2.5:.85;const speed=spin.current?1.4:.65;
   for(const b of balls){const vx=b.vx,vy=b.vy; b.vx+=(-b.y*.7+Math.sin(t/800+b.n)*.15)*dt*speed;b.vy+=(b.x*.7-Math.cos(t/900+b.n)*.15)*dt*speed;b.vz+=Math.sin(t/700+b.n*2)*dt*.35;const v=Math.hypot(b.vx,b.vy,b.vz);if(v>vlim){b.vx*=vlim/v;b.vy*=vlim/v;b.vz*=vlim/v;}b.x+=b.vx*dt*speed;b.y+=b.vy*dt*speed;b.z+=b.vz*dt*speed;const l=Math.hypot(b.x,b.y,b.z);if(l>.88){const nx=b.x/l,ny=b.y/l,nz=b.z/l;const dv=b.vx*nx+b.vy*ny+b.vz*nz;b.x=nx*.88;b.y=ny*.88;b.z=nz*.88;if(dv>0){b.vx-=1.85*dv*nx;b.vy-=1.85*dv*ny;b.vz-=1.85*dv*nz}}}
   for(let i=0;i<45;i++)for(let j=i+1;j<45;j++){let a=balls[i],b=balls[j],x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,d=Math.hypot(x,y,z);if(d<.20&&d>.0001){x/=d;y/=d;z/=d;const m=(.20-d)*.5;a.x-=x*m;a.y-=y*m;a.z-=z*m;b.x+=x*m;b.y+=y*m;b.z+=z*m;const f=(b.vx-a.vx)*x+(b.vy-a.vy)*y+(b.vz-a.vz)*z;if(f<0){a.vx+=f*x;a.vy+=f*y;a.vz+=f*z;b.vx-=f*x;b.vy-=f*y;b.vz-=f*z}}}
   // Stage shadow, glass chamber and metal plinth.
   let glow=ctx.createRadialGradient(cx,cy,0,cx,cy,R*1.8);glow.addColorStop(0,"#36536a45");glow.addColorStop(1,"#0a102000");ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
   ctx.fillStyle="#0006";ctx.beginPath();ctx.ellipse(cx,cy+R+40,R*.95,15,0,0,2*Math.PI);ctx.fill();
   const base=ctx.createLinearGradient(cx-R*.74,0,cx+R*.74,0);base.addColorStop(0,"#1e293d");base.addColorStop(.35,"#52647a");base.addColorStop(.65,"#26354b");base.addColorStop(1,"#101928");ctx.fillStyle=base;ctx.beginPath();ctx.roundRect(cx-R*.68,cy+R*.72,R*1.36,44,12);ctx.fill();ctx.fillStyle="#81a1b4";ctx.fillRect(cx-R*.68,cy+R*.77,R*1.36,2);
   ctx.fillStyle="#f4c86d";ctx.beginPath();ctx.arc(cx,cy+R*.72+24,3,0,Math.PI*2);ctx.fill();
   ctx.save();ctx.beginPath();ctx.arc(cx,cy,R,0,2*Math.PI);ctx.clip();
   let bg=ctx.createRadialGradient(cx-R*.28,cy-R*.5,3,cx,cy,R);bg.addColorStop(0,"#203b53e0");bg.addColorStop(.65,"#122437c0");bg.addColorStop(1,"#081423");ctx.fillStyle=bg;ctx.fillRect(cx-R,cy-R,R*2,R*2);
   [...balls].sort((a,b)=>a.z-b.z).forEach(b=>{if(removed.current.includes(b.n))return;const p=1/(1-b.z*.22),r=R*.093*p,x=cx+b.x*R*.91*p,y=cy+b.y*R*.91*p;
    const color=COLORS[ballColor(b.n)];const g=ctx.createRadialGradient(x-r*.37,y-r*.47,r*.03,x,y,r);g.addColorStop(0,"#ffffff");g.addColorStop(.19,color);g.addColorStop(.76,color);g.addColorStop(1,"#253143");ctx.fillStyle=g;ctx.globalAlpha=.73+.27*(b.z+1)/2;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.fillStyle="#17213a";ctx.globalAlpha=.92;ctx.font=`700 ${Math.max(9,r*.88)}px system-ui`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(b.n),x,y+1);ctx.globalAlpha=1;
   });
   ctx.restore();ctx.strokeStyle="#a9d0e269";ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,R,0,Math.PI*2);ctx.stroke();ctx.strokeStyle="#c3eaff45";ctx.lineWidth=6;ctx.beginPath();ctx.arc(cx,cy,R*.97,-2.85,-1.24);ctx.stroke();ctx.strokeStyle="#4b7694";ctx.lineWidth=5;ctx.beginPath();ctx.arc(cx,cy,R*.99,.27,1.47);ctx.stroke();
   const shine=ctx.createLinearGradient(cx-R,cy-R,cx+R,cy+R);shine.addColorStop(0,"#ffffff22");shine.addColorStop(.3,"#ffffff00");shine.addColorStop(1,"#ffffff05");ctx.fillStyle=shine;ctx.beginPath();ctx.arc(cx,cy,R,0,2*Math.PI);ctx.fill();
   const ring=ctx.createLinearGradient(cx-18,cy-R-10,cx+18,cy-R+10);ring.addColorStop(0,"#536b82");ring.addColorStop(.5,"#b4c5d2");ring.addColorStop(1,"#34465b");ctx.fillStyle=ring;ctx.beginPath();ctx.roundRect(cx-24,cy-R-9,48,16,5);ctx.fill();
   id=requestAnimationFrame(render);
  }
  id=requestAnimationFrame(render);return()=>cancelAnimationFrame(id);
 },[]);
 return <canvas className="machine-canvas" ref={c} aria-label="회전하는 45개의 공을 표현한 3D 추첨기 애니메이션"/>;
}

function ScratchFoil({onReveal,disabled}:{onReveal:()=>void,disabled:boolean}){
 const ref=useRef<HTMLCanvasElement>(null),drag=useRef(false),moves=useRef(0),done=useRef(false);const [progress,setProgress]=useState(0);
 useEffect(()=>{const c=ref.current;if(!c)return;const ctx=c.getContext("2d");if(!ctx)return;ctx.globalCompositeOperation="source-over";const gradient=ctx.createLinearGradient(0,0,600,220);gradient.addColorStop(0,"#7c899c");gradient.addColorStop(.3,"#d6dce5");gradient.addColorStop(.55,"#818da0");gradient.addColorStop(.8,"#b8c0cb");gradient.addColorStop(1,"#69758b");ctx.fillStyle=gradient;ctx.fillRect(0,0,600,220);ctx.fillStyle="#29344985";ctx.font="bold 28px system-ui";ctx.textAlign="center";ctx.fillText("SCRATCH HERE",300,106);ctx.font="20px system-ui";ctx.fillText("손가락으로 긁어주세요",300,143);moves.current=0;done.current=false;setProgress(0);},[]);
 function scrape(e:React.PointerEvent<HTMLCanvasElement>){
  if(disabled||done.current)return;const c=ref.current;if(!c)return;let rect=c.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*600,y=(e.clientY-rect.top)/rect.height*220;let ctx=c.getContext("2d");if(!ctx)return;ctx.globalCompositeOperation="destination-out";ctx.beginPath();ctx.arc(x,y,27,0,Math.PI*2);ctx.fill();moves.current++;
  if(moves.current%6===0){let data=ctx.getImageData(0,0,600,220).data,clear=0,total=0;for(let i=3;i<data.length;i+=256){if(data[i]<10)clear++;total++;}const p=Math.round(clear/total*100);setProgress(p);if(p>=42){done.current=true;onReveal();}}
 }
 return <div className="foil" aria-label="스크래치 긁기"><div className="foil-under"><Sparkles size={31}/><strong>당첨 결과</strong><span>긁어서 공개하세요</span></div><canvas width={600} height={220} ref={ref} onPointerDown={e=>{drag.current=true;e.currentTarget.setPointerCapture(e.pointerId);scrape(e)}} onPointerMove={e=>{if(drag.current)scrape(e)}} onPointerUp={()=>drag.current=false} onPointerCancel={()=>drag.current=false}/><div className="foil-progress"><i style={{width:Math.min(100,progress*2.4)+"%"}}/></div></div>;
}
export default function Game(){
 const [data,setData]=useState<State|null>(null),[tab,setTab]=useState<Tab>("lotto"),[err,setErr]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[auth,setAuth]=useState(false),[authReady,setAuthReady]=useState(false),[googleEnabled,setGoogleEnabled]=useState(false),[provider,setProvider]=useState<"google"|"guest"|null>(null),[loginError,setLoginError]=useState(""),[loginBusy,setLoginBusy]=useState(false),[selected,setSelected]=useState<number[]>([]),[mode,setMode]=useState<"manual"|"auto">("auto"),[qty,setQty]=useState(5),[scratchType,setScratchType]=useState(1000),[scratchQty,setScratchQty]=useState(1),[activeScratch,setActiveScratch]=useState<string|null>(null),[scratchResult,setScratchResult]=useState<{prizes:number[],total:number}|null>(null),[nick,setNick]=useState<string|null>(null),[profileError,setProfileError]=useState(""),[spinning,setSpinning]=useState(false),[drawLive,setDrawLive]=useState(false),[reveal,setReveal]=useState<number[]>([]),[offset,setOffset]=useState(0),[sound,setSound]=useState(false),[history,setHistory]=useState<"lotto"|"scratch">("lotto");
 const lastRound=useRef<number|null>(null),interval=useRef<ReturnType<typeof setInterval>|null>(null),refreshing=useRef(false),abortPurchase=useRef(false),soundRef=useRef(false);soundRef.current=sound;
 function beep(){if(!soundRef.current)return;try{let Audio=window.AudioContext;let ac=new Audio(),o=ac.createOscillator(),g=ac.createGain();o.type="sine";o.frequency.value=680;g.gain.value=.035;o.connect(g);g.connect(ac.destination);o.start();g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.14);o.stop(ac.currentTime+.16);setTimeout(()=>ac.close(),200);}catch{}}
 const animate=useCallback((r:Round,live=false)=>{
  if(interval.current)clearInterval(interval.current);
  setDrawLive(live);setReveal([]);setSpinning(true);let i=0;const nums=[...r.numbers,r.bonus];
  interval.current=setInterval(()=>{
   if(i<nums.length){i++;setReveal(nums.slice(0,i));beep();}
   else{if(interval.current)clearInterval(interval.current);interval.current=null;setSpinning(false);setReveal([]);}
  },1250);
 },[]);
 const refresh=useCallback(async()=>{if(refreshing.current)return;refreshing.current=true;try{const res=await fetch("/api/game",{cache:"no-store"});const json=await res.json() as State & {error?:string};if(res.status===401){setData(null);setAuth(true);setAuthReady(true);return}if(!res.ok)throw Error(json.error);setAuth(false);setAuthReady(true);setData(json);setOffset(json.serverTime-Date.now());setErr("");const r=json.last?.[0];if(r){if(lastRound.current!==null&&lastRound.current!==r.id)animate(r,true);lastRound.current=r.id;}}catch(e){setErr(e instanceof Error?e.message:"연결을 확인하세요.");}finally{refreshing.current=false;}},[animate]);
 useEffect(()=>{
  void refresh();
  const visible=()=>{if(document.visibilityState==="visible")void refresh()};
  const t=setInterval(visible,8000);
  document.addEventListener("visibilitychange",visible);
  return()=>{clearInterval(t);document.removeEventListener("visibilitychange",visible);if(interval.current)clearInterval(interval.current)};
 },[refresh]);
 // Fetch at the server's draw boundary rather than waiting up to eight seconds
 // for the regular state poll. The normal poll remains as a network fallback.
 useEffect(()=>{
  if(!data?.endsAt)return;
  const delay=Math.max(300,data.endsAt-(Date.now()+offset)+150);
  const timer=setTimeout(()=>{if(document.visibilityState==="visible")void refresh()},delay);
  return()=>clearTimeout(timer);
 },[data?.endsAt,offset,refresh]);
 useEffect(()=>{fetch("/api/auth/status",{cache:"no-store"}).then(r=>r.json()).then(j=>{setGoogleEnabled(!!j.googleEnabled);setProvider(j.provider??null)}).catch(()=>{});const code=new URLSearchParams(location.search).get("auth_error");if(code){setLoginError(code==="google_unconfigured"?"Google 로그인을 아직 설정하지 않았습니다.":code==="google_cancelled"?"로그인이 취소되었습니다.":"Google 로그인에 실패했습니다. 다시 시도해 주세요.");window.history.replaceState(null,"",location.pathname);}},[]);
 async function enterGuest(){if(loginBusy)return;setLoginBusy(true);setLoginError("");try{const r=await fetch("/api/auth/guest",{method:"POST"});if(!r.ok)throw Error("게스트 입장에 실패했습니다.");const j=await r.json();setProvider(j.provider);location.assign("/");}catch(e){setLoginError(e instanceof Error?e.message:"입장 실패");setLoginBusy(false)}}
 async function signOut(){if(provider==="guest"&&!confirm("게스트에서 로그아웃하면 이 게스트의 자산과 기록에 다시 접근하지 못할 수 있어요. 로그아웃할까요?"))return;try{const r=await fetch("/api/auth/logout",{method:"POST"});if(!r.ok)throw Error("로그아웃에 실패했습니다.");location.assign("/");}catch(e){setProfileError(e instanceof Error?e.message:"로그아웃 실패")}}

 useEffect(()=>{if(!message)return;const t=setTimeout(()=>setMessage(""),3500);return()=>clearTimeout(t)},[message]);
 async function action(payload:Record<string,unknown>){const r=await fetch("/api/game",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});const json=await r.json() as {error?:string,ok?:boolean,order:string,qty:number,prizes:number[],total:number};if(!r.ok)throw Error(json.error||"처리 실패");return json;}
 function toggle(n:number){setMode("manual");setSelected(prev=>prev.includes(n)?prev.filter(v=>v!==n):prev.length<6?[...prev,n]:prev);}
 function autoPreview(){const a=Array.from({length:45},(_,i)=>i+1);for(let i=0;i<6;i++){const j=i+Math.floor(Math.random()*(45-i));[a[i],a[j]]=[a[j],a[i]];}setSelected(a.slice(0,6));setMode("manual");}
 async function buy(){if(!data||busy)return;setBusy(true);setErr("");abortPurchase.current=false;let done=0;try{let remain=qty;while(remain>0&&!abortPurchase.current){const n=Math.min(remain,1000);await action({action:"buy",round:data.round,mode,qty:n,nums:selected});done+=n;remain-=n;setMessage(fmt(done)+"게임 구매 완료");}setQty(Math.min(5,Math.max(1,Math.floor((data.me.balance-done*1000)/1000))));await refresh();}catch(e){setMessage(done?fmt(done)+"게임 구매 완료":"");setErr(e instanceof Error?e.message:"구매 실패");await refresh();}finally{setBusy(false)}}
 async function buyScratch(){if(!data||busy)return;setBusy(true);setErr("");abortPurchase.current=false;let done=0,first:string|null=null;try{let remain=scratchQty;while(remain>0&&!abortPurchase.current){const n=Math.min(remain,1000);const r=await action({action:"scratch",type:scratchType,qty:n});first??=r.order;done+=n;remain-=n;}setActiveScratch(first);setScratchResult(null);setMessage(fmt(done)+"장 구매 완료");await refresh()}catch(e){setErr(e instanceof Error?e.message:"구매 실패");if(first)setActiveScratch(first);await refresh()}finally{setBusy(false)}}
 async function revealScratch(){if(!activeScratch||busy||scratchResult)return;setBusy(true);try{const r=await action({action:"reveal",order:activeScratch});setScratchResult({prizes:r.prizes,total:r.total});await refresh();}catch(e){setErr(e instanceof Error?e.message:"결과 확인 실패")}finally{setBusy(false)}}
 function selectTab(next:Tab){if(next==="settings"&&tab!=="settings"){setNick(null);setProfileError("");}setTab(next);}
 async function rename(){const value=(nick??data?.me.nickname??"").trim();if(!data||busy||value.length<2||value.length>18||value===data.me.nickname)return;setBusy(true);setProfileError("");try{await action({action:"nickname",nickname:value});setData(prev=>prev?{...prev,me:{...prev.me,nickname:value},board:prev.board.map(p=>p.me?{...p,nickname:value}:p)}:prev);setNick(null);setMessage("닉네임이 변경되었습니다.");await refresh();}catch(e){setProfileError(e instanceof Error?e.message:"닉네임 변경 실패")}finally{setBusy(false)}}
 function choosePending(o:ScratchOrder){setActiveScratch(o.id);setScratchType(o.type);setScratchResult(null);setTab("scratch")}
 const d=data,lottoMax=Math.floor((d?.me.balance||0)/1000),scratch=SCRATCH.find(x=>x.id===scratchType)!,scratchMax=Math.floor((d?.me.balance||0)/scratch.price),latest=d?.last[0],pools=d?.pools.find(x=>x.type===scratchType),active=d?.scratch.find(o=>o.id===activeScratch);
 function setValidQty(v:number,max:number,setter:(v:number)=>void){setter(Math.max(1,Math.min(max||1,Math.floor(v)||1)))}
 const playable=!!d&&!auth;
 if(!authReady&&!err)return <div className="auth-screen"><div className="auth-panel panel"><div className="brand-mark auth-logo">6<i/></div><h1>LUCKY <span>SIX</span></h1><p>게임 연결 중…</p></div></div>;
 if(auth)return <div className="auth-screen">
  <section className="auth-panel panel"><div className="brand-mark auth-logo">6<i/></div><h1>LUCKY <span>SIX</span></h1><p>나만의 가상머니로 시작하는 복권 게임</p>
    <div className="auth-actions">
     {googleEnabled?<a className="google-login" href="/auth/google"><span className="google-g">G</span>Google 계정으로 시작</a>:<button className="google-login" disabled><span className="google-g">G</span>Google 로그인 준비 중</button>}
     <button className="secondary guest-login" disabled={loginBusy} onClick={enterGuest}><UserPlus size={19}/>{loginBusy?"입장 중…":"게스트로 시작"}</button>
    </div>
    {loginError&&<p className="profile-error" role="alert">{loginError}</p>}
    <p className="auth-note">게스트 기록은 같은 브라우저에서만 유지돼요. 쿠키를 삭제하거나 로그아웃하면 복구할 수 없습니다.</p><p className="auth-disclaimer"><ShieldCheck size={16}/> 실제 현금 결제 및 환전이 없는 무료 게임</p>
  </section>
 </div>;
 return <div className="game">
  <header className="topbar"><a className="brand" onClick={()=>setTab("lotto")}><div className="brand-mark"><span>6</span><i/></div><div><b>LUCKY<span> SIX</span></b><small>가상 복권 게임</small></div></a>
   <nav className="desktop-nav">{nav.map(x=><button key={x.id} className={tab===x.id?"active":""} onClick={()=>selectTab(x.id)}><x.icon size={18}/>{x.name}</button>)}</nav>
   <div className="wallettop"><button className="iconbtn sound" aria-label={sound?"소리 끄기":"소리 켜기"} onClick={()=>setSound(!sound)}>{sound?<Volume2 size={19}/>:<VolumeX size={19}/>}</button><button className="wallet-chip" onClick={()=>selectTab("settings")} aria-label="내 프로필 설정"><Wallet size={20}/><span><small>보유 가상머니</small><b>{d?fmt(d.me.balance):"—"}<em> 원</em></b></span><Settings className="wallet-settings" size={15}/></button></div>
  </header>
  <main className="main">
   <div className="disclaimer"><ShieldCheck size={16}/> 모든 금액은 게임 전용 가상머니이며 현금 결제 · 환전이 불가능합니다.</div>

   {err&&<div className="alert" role="alert">{err}<button onClick={()=>{setErr("");refresh()}}><RefreshCw size={16}/> 재시도</button></div>}
   {message&&<div className="toast" role="status"><Check size={17}/>{message}</div>}
   {tab==="lotto"&&<>
     <div className="heading"><div><div className="eyebrow"><span className="live-dot"/> 판매 중</div><h1>로또 <span>6/45</span></h1></div><div className="heading-info"><Clock size={16}/><span>공통 추첨 · {d?.intervalMs===180000?"10분 간격 전환 예정":"10분 간격"}</span></div></div>
     <div className="lotto-layout">
      <div className="lotto-left">
       <section className="stage panel">
        <div className="stage-top"><div><small>현재 예상 1등 상금</small><div className="jackpot">{fmt(d?.jackpot??2000000000)}<em> 원</em></div></div><div className="time-box"><small>{spinning&&drawLive?"추첨 진행 중":"다음 추첨까지"}</small><strong>{spinning&&drawLive?"추첨 중":d?<ClockText ends={d.endsAt} offset={offset}/>:"--:--"}</strong></div></div>
        <div className="machine-wrap"><div className="machine-back grid-lines"/><div className="machine-label"><span className="live-dot"/> {spinning?(drawLive?"실시간 추첨 중":"추첨 재연 중"):"45 BALLS"}</div><Machine spinning={spinning} reveal={reveal}/>{spinning&&<DrawSpotlight reveal={reveal} live={drawLive}/>}<div className="machine-caption">3D 물리 애니메이션 · 서버 공통 난수 추첨</div></div>
        <div className="resultbar"><div><small>{spinning?"당첨번호":"직전 당첨번호"}</small>{!latest&&<strong>추첨 대기</strong>}</div><div className="draw-balls">{spinning? <>{Array.from({length:6},(_,i)=>reveal[i]!==undefined?<Ball key={i} n={reveal[i]} size="small"/>:<span className="ball blank small" key={i}>·</span>)}<span className="bonusplus">+</span>{reveal[6]!==undefined?<Ball n={reveal[6]} size="small"/>:<span className="ball blank small">·</span>}</>:latest?<BallRow nums={latest.numbers} bonus={latest.bonus}/>:<div className="ballrow">{Array.from({length:7},(_,i)=><span className="ball blank small" key={i}>·</span>)}</div>}</div><button className="quiet" disabled={!latest||spinning} onClick={()=>latest&&animate(latest)}><RotateCcw size={16}/> 추첨 보기</button></div>
        <details className="recent-draws">
         <summary><span>최근 당첨번호 10개</span><ChevronDown size={18} aria-hidden="true"/></summary>
         <ol className="recent-draw-list" aria-label="최신 당첨번호 순서">
          {Array.from({length:10},(_,i)=>{const draw=d?.last[i+(spinning&&drawLive?1:0)];return <li key={i} className="recent-draw-row"><span className="recent-position">{i+1}</span>{draw?<BallRow nums={draw.numbers} bonus={draw.bonus} size="small"/>:<span className="recent-missing">추첨 기록 없음</span>}</li>})}
         </ol>
        </details>
       </section>
       <div className="statbar"><div><Ticket size={20}/><span>현재 판매량<button tabIndex={-1}>{fmt(d?.plays||0)} 게임</button></span></div><div><Wallet size={20}/><span>내 구매 수<button tabIndex={-1}>{fmt(d?.currentQty||0)} 게임</button></span></div><div><Trophy size={20}/><span>내 자산 순위<button tabIndex={-1}>{d?d.me.rank+"위":"—"}</button></span></div></div>
      </div>
      <section className="panel purchase">
       <div className="section-top"><div><h2>복권 구매</h2><p>1게임당 1,000 가상 원</p></div><span className="tag">{selected.length}/6</span></div>
       <div className="mode-buttons"><button className={mode==="auto"?"on":""} onClick={()=>{setMode("auto");setSelected([])}}><Shuffle size={17}/> 자동 선택</button><button className={mode==="manual"?"on":""} onClick={()=>setMode("manual")}><Ticket size={17}/> 번호 선택</button></div>
       <div className="selected-box">{mode==="auto"?<><Shuffle size={26}/><div><b>자동 번호</b><small>각 게임마다 고르게 무작위 선택</small></div></>:<div className="ballrow">{[...selected].sort((a,b)=>a-b).map(n=><Ball key={n} n={n} size="small"/>)}{Array.from({length:6-selected.length},(_,i)=><span key={i} className="ball blank small">+</span>)}</div>}</div>
       <div className="num-grid">{Array.from({length:45},(_,i)=>i+1).map(n=><button key={n} className={"num "+ballColor(n)+(selected.includes(n)?" picked":"")} onClick={()=>toggle(n)} aria-pressed={selected.includes(n)}>{n}</button>)}</div>
       <div className="number-actions"><button onClick={autoPreview}><Shuffle size={15}/> 무작위 6개</button><button onClick={()=>setSelected([])}><RotateCcw size={15}/> 초기화</button></div>
       <div className="quantity-row"><label htmlFor="lottoqty">구매 게임 수</label><div className="stepper"><button onClick={()=>setValidQty(qty-1,lottoMax,setQty)} aria-label="수량 감소"><Minus size={17}/></button><input id="lottoqty" inputMode="numeric" type="number" min={1} max={Math.max(1,lottoMax)} value={qty} onChange={e=>setValidQty(Number(e.target.value),lottoMax,setQty)}/><button onClick={()=>setValidQty(qty+1,lottoMax,setQty)} aria-label="수량 증가"><Plus size={17}/></button></div></div>
       <div className="quickqty">{[1,5,10,100].map(q=><button key={q} onClick={()=>setValidQty(q,lottoMax,setQty)}>{q}게임</button>)}<button onClick={()=>setValidQty(lottoMax,lottoMax,setQty)}>최대</button></div>
       <div className="cost"><span>총 구매 금액</span><b>{fmt(qty*1000)} 원</b></div>
       <button className="primary purchase-btn" disabled={!playable||busy||qty>lottoMax||(mode==="manual"&&selected.length!==6)} onClick={buy}><Ticket size={20}/>{busy?"구매 처리 중…":fmt(qty)+"게임 구매"}</button>
       {busy&&<button className="stop" onClick={()=>abortPurchase.current=true}>남은 요청 중단</button>}
       <p className="smallnote">1등 확률 1 / 8,145,060 · 모든 번호 조합은 동일한 확률</p>
      </section>
     </div>
     <section className="panel odds-panel"><div className="section-top"><h2>당첨 구조</h2><span className="tag subtle">실제 로또 확률</span></div><div className="odds-grid">{[["1등","6개 일치","1/8,145,060"],["2등","5개 + 보너스","1/1,357,510"],["3등","5개 일치","1/35,724"],["4등","4개 일치","50,000원"],["5등","3개 일치","5,000원"]].map((x,i)=><div key={i}><strong>{x[0]}</strong><span>{x[1]}</span><b>{x[2]}</b></div>)}</div><p className="smallnote">1~3등 상금은 게임 내 판매액과 당첨자 수에 따라 배분됩니다. 최초 가상 이월금은 20억 원입니다.</p></section>
   </>}
   {tab==="scratch"&&<>
    <div className="heading"><div><div className="eyebrow">즉석 복권</div><h1>스크래치 <span>복권</span></h1></div><div className="heading-info"><Coins size={17}/> 구매 후 즉시 결과 공개</div></div>
    <div className="scratch-grid">{SCRATCH.map(s=><button key={s.id} className={"scratch-card "+(s.id===scratchType?"selected":"")} style={{"--card-a":s.colors[0],"--card-b":s.colors[1]} as React.CSSProperties} onClick={()=>{setScratchType(s.id);setActiveScratch(null);setScratchResult(null)}}><div className="scratch-art"><div className="scratch-name">{s.name}</div><div className="ticket-art">{s.id===500?"✳":s.id===1000?"✦":"◆"}</div><small>최고 당첨금</small><b>{s.top>=100000000?s.top/100000000+"억":fmt(s.top)} 원</b><span className="tiny-foil">SCRATCH</span></div><div className="scratch-card-bottom"><span>{fmt(s.price)}원 / 장</span><strong>{s.id===scratchType?"선택됨":"선택"}</strong></div></button>)}</div>
    <div className="scratch-layout">
     <section className="panel scratch-play"><div className="section-top"><div><h2>{scratch.name}</h2><p>구매 후 은색 영역을 직접 긁어주세요.</p></div></div>
      {activeScratch?(scratchResult?<div className={"scratch-revealed "+(scratchResult.total>0?"winner":"")}><Sparkles size={32}/><small>{scratchResult.total?"총 당첨금":"낙첨"}</small><strong>{fmt(scratchResult.total)} 원</strong><p>{scratchResult.prizes.length}장 결과 · 당첨 {scratchResult.prizes.filter(p=>p>0).length}장</p><div className="scratch-prizelist">{scratchResult.prizes.slice(0,50).map((p,i)=><span key={i} className={p>0?"win":"lose"}>{p?fmt(p)+"원":"꽝"}</span>)}{scratchResult.prizes.length>50&&<span>외 {scratchResult.prizes.length-50}장</span>}</div><button className="secondary" onClick={()=>{setActiveScratch(null);setScratchResult(null)}}>닫기</button></div>:<><div className="scratch-paper"><div className="paper-head"><b>LUCKY SIX / {scratch.name}</b><span>{active?.qty??scratchQty}장</span></div><ScratchFoil key={activeScratch} onReveal={revealScratch} disabled={busy}/></div><button className="secondary full" disabled={busy} onClick={revealScratch}>전체 결과 공개</button></>):
      <div className="scratch-paper empty"><div className="paper-head"><b>LUCKY SIX</b><span>VIRTUAL TICKET</span></div><div className="paper-empty"><Coins size={42}/><strong>복권을 구매해 주세요</strong><p>구매가 완료되면 이곳에서 긁을 수 있어요.</p></div></div>}
      <div className="quantity-row"><label htmlFor="scratchqty">구매 수량</label><div className="stepper"><button onClick={()=>setValidQty(scratchQty-1,scratchMax,setScratchQty)} aria-label="수량 감소"><Minus size={17}/></button><input id="scratchqty" type="number" inputMode="numeric" min={1} value={scratchQty} onChange={e=>setValidQty(Number(e.target.value),scratchMax,setScratchQty)}/><button onClick={()=>setValidQty(scratchQty+1,scratchMax,setScratchQty)} aria-label="수량 증가"><Plus size={17}/></button></div></div>
      <div className="quickqty">{[1,5,10,100].map(q=><button key={q} onClick={()=>setValidQty(q,scratchMax,setScratchQty)}>{q}장</button>)}<button onClick={()=>setValidQty(scratchMax,scratchMax,setScratchQty)}>최대</button></div>
      <div className="cost"><span>총 구매 금액</span><b>{fmt(scratchQty*scratch.price)} 원</b></div>
      <button className="primary purchase-btn" disabled={!playable||busy||scratchQty>scratchMax||(!!activeScratch&&!scratchResult)} onClick={buyScratch}><Coins size={20}/>{busy?"처리 중…":fmt(scratchQty)+"장 구매"}</button>
      {busy&&<button className="stop" onClick={()=>abortPurchase.current=true}>남은 요청 중단</button>}
      {(d?.scratch.some(o=>!o.claimed))&&<div className="pending-scratch"><h3>아직 긁지 않은 복권</h3>{d.scratch.filter(o=>!o.claimed).map(o=><button className="pending-row" key={o.id} onClick={()=>choosePending(o)}><span>{SCRATCH.find(s=>s.id===o.type)?.name} · {fmt(o.qty)}장</span><span>긁기</span></button>)}</div>}
     </section>
     <section className="panel scratch-odds"><div className="section-top"><h2>발행 정보</h2><span className="tag subtle">유한 발행</span></div><div className="pool-stats"><div><span>남은 복권</span><b>{fmt(pools?.remaining??scratch.total)}장</b></div><div><span>남은 1등 복권</span><b>{pools?.topRemaining??1}장</b></div><div><span>공식 전체 당첨률</span><b>{scratch.overall}</b></div><div><span>공식 환급률</span><b>{scratch.rtp}</b></div></div><table className="prize-table"><thead><tr><th>등수</th><th>당첨금</th><th>최초 확률</th></tr></thead><tbody>{scratch.prizes.slice(0,-1).map((p,i)=><tr key={i}><td>{i+1}등</td><td>{fmt(p)}원</td><td>1/{fmt(scratch.total/scratch.counts[i])}</td></tr>)}</tbody></table><p className="smallnote">실제 즉석복권의 기본 발행량 및 당첨매수 기준을 사용합니다. 복권을 구매할 때마다 남은 발행 수량이 감소합니다. 모두 판매되면 새 복권이 발행됩니다.</p><a className="source-link" href={scratchType===500?"https://www.dhlottery.co.kr/st/st5Intro":scratchType===1000?"https://www.dhlottery.co.kr/st/st10Intro":"https://www.dhlottery.co.kr/st/st20Intro"} target="_blank" rel="noreferrer">확률 기준 출처: 동행복권</a></section>
    </div>
   </>}
   {tab==="rank"&&<>
    <div className="heading"><div><div className="eyebrow"><span className="live-dot"/> 서버 순위</div><h1>자산 <span>랭킹</span></h1></div><div className="heading-info">현재 가상머니 기준 · 8초마다 갱신</div></div>
    <div className="rank-banner panel"><div><Trophy size={37}/><span>내 순위</span><h2>{d?d.me.rank+"위":"—"}</h2></div><div><span>내 보유 가상머니</span><strong>{fmt(d?.me.balance||0)} 원</strong></div><div><span>최고 자산</span><strong>{fmt(d?.me.best||0)} 원</strong></div></div>
    <section className="panel ranking"><div className="section-top"><h2>전체 플레이어</h2><button className="quiet" onClick={refresh}><RefreshCw size={16}/> 새로고침</button></div><div className="rank-table"><div className="rank-table-head"><span>순위</span><span>플레이어</span><span>보유 가상머니</span></div>{(d?.board||[]).map(p=><div key={p.rank} className={"rank-row "+(p.me?"me":"")}><strong className={"medal rank-"+p.rank}>{p.rank<=3?["🥇","🥈","🥉"][p.rank-1]:p.rank}</strong><span>{p.nickname}{p.me&&<small> 나</small>}</span><b>{fmt(p.balance)} 원</b></div>)}</div>{!d?.board.length&&<p className="empty-msg">아직 등록된 플레이어가 없습니다.</p>}</section>
   </>}
   {tab==="history"&&<>
     <div className="heading"><div><div className="eyebrow">구매 및 당첨 내역</div><h1>내 <span>복권</span></h1></div><div className="heading-info">최근 구매 기록</div></div><div className="rank-banner panel account-summary"><div><span>현재 자산</span><strong>{fmt(d?.me.balance||0)} 원</strong></div><div><span>총 구매 금액</span><strong>{fmt(d?.me.spent||0)} 원</strong></div><div><span>총 당첨금</span><strong>{fmt(d?.me.earned||0)} 원</strong></div></div>
     <section className="panel history"><div className="mode-buttons history-tabs"><button className={history==="lotto"?"on":""} onClick={()=>setHistory("lotto")}>로또</button><button className={history==="scratch"?"on":""} onClick={()=>setHistory("scratch")}>스크래치</button></div>
      {history==="lotto"?((d?.orders||[]).length?(d?.orders||[]).map(o=><div className="history-row" key={o.id}><div><b>{fmt(o.qty)}게임 · {fmt(o.cost)}원</b><small>{localDate(o.created)}</small><BallRow nums={o.tickets[0]?.n||[]} size="tiny"/>{o.qty>1&&<small>대표 번호 표시 · 총 {o.qty}게임</small>}</div><div className="history-right"><span className={"history-status "+(!o.settled?"waiting":o.prize?"win":"")}>{!o.settled?"추첨 대기":o.prize?"당첨":"낙첨"}</span><strong>{o.settled?fmt(o.prize)+"원":"—"}</strong>{o.settled&&o.wins.slice(1).some(Boolean)&&<small>{o.wins.slice(1).map((n,i)=>n?(i+1)+"등 "+n+"개":"").filter(Boolean).join(" · ")}</small>}</div></div>):<div className="empty-msg"><Ticket size={32}/><p>구매한 로또가 없습니다.</p><button className="secondary" onClick={()=>setTab("lotto")}>로또 구매</button></div>):
      ((d?.scratch||[]).length?(d?.scratch||[]).map(o=><div key={o.id} className="history-row"><div><b>{SCRATCH.find(s=>s.id===o.type)?.name} · {fmt(o.qty)}장</b><small>{fmt(o.cost)}원 · {localDate(o.created)}</small></div><div className="history-right">{o.claimed?<><span className={"history-status "+(o.total?"win":"")}>{o.total?"당첨":"낙첨"}</span><strong>{fmt(o.total||0)}원</strong></>:<button className="secondary" onClick={()=>choosePending(o)}>복권 긁기</button>}</div></div>):<div className="empty-msg"><Coins size={32}/><p>구매한 스크래치 복권이 없습니다.</p><button className="secondary" onClick={()=>setTab("scratch")}>스크래치 구매</button></div>)}
     </section>
   </>}
   {tab==="settings"&&<>
     <div className="heading"><div><h1>내 <span>설정</span></h1></div></div>
     <section className="panel profile-panel">
      <div className="profile-overview"><div className="profile-avatar"><UserRound size={32}/></div><div><small>{provider==="guest"?"게스트 프로필":provider==="google"?"Google 프로필":"내 프로필"}</small><h2>{d?.me.nickname??"로그인 필요"}</h2>{d&&<p>자산 순위 {fmt(d.me.rank)}위</p>}</div></div>
      {playable?<form className="profile-form" onSubmit={e=>{e.preventDefault();void rename()}}>
       <label htmlFor="profile-name">닉네임</label>
       <div className="profile-input-row"><input id="profile-name" value={nick??d?.me.nickname??""} maxLength={18} minLength={2} autoComplete="off" onChange={e=>{setNick(e.target.value);setProfileError("")}} aria-describedby="profile-name-help"/><button className="primary" type="submit" disabled={busy||!(nick??"").trim()||(nick??"").trim().length<2||(nick??"").trim()===d?.me.nickname}>저장</button></div>
       <div className="profile-help" id="profile-name-help"><span>2~18자 · 순위표에 표시되는 이름입니다.</span><small>{(nick??d?.me.nickname??"").length}/18</small></div>
       {profileError&&<p className="profile-error" role="alert">{profileError}</p>}
       <p className="profile-note"><ShieldCheck size={17}/> 처음에는 자동으로 랜덤 닉네임이 지급되며, 같은 계정의 게임 자산과 기록은 이름을 변경해도 유지됩니다.</p>
       <button className="secondary profile-signout" type="button" onClick={signOut}><LogOut size={17}/> 로그아웃</button>
      </form>:<p className="profile-note">로그인 후 닉네임을 변경할 수 있습니다.</p>}
     </section>
   </>}
   {d&&d.me.balance<500&&<div className="panel reset-card"><div><h3>무료 재시작</h3><p>미정산 복권이 없을 때 가상머니 100만 원으로 다시 시작할 수 있습니다.</p></div><button className="secondary" disabled={busy} onClick={async()=>{try{await action({action:"reset"});await refresh();setMessage("가상머니로 재시작했어요.");}catch(e){setErr(e instanceof Error?e.message:"재시작 실패")}}}>재시작</button></div>}
   <footer><span>LUCKY SIX · 독립 가상 복권 게임</span><span>당첨 확률은 게임 내 모든 이용자에게 동일합니다.</span></footer>
  </main>
  <nav className="mobile-nav">{nav.map(x=><button key={x.id} className={tab===x.id?"active":""} onClick={()=>selectTab(x.id)}><x.icon size={21}/><span>{x.name}</span></button>)}</nav>

 </div>
}
