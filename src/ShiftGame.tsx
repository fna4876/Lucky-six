import {useEffect,useRef,useState} from "react";
import {ArrowRight,Check,Clock3,Coffee,Flame,Play,RotateCcw,ShoppingBasket,Store,X} from "lucide-react";
import {makePlan,replay,validMoves,SHIFT_MS,TAP_INTERVAL,MAX_EVENTS,supplies,type Industry,type ShiftPlan,type Move,type ShiftResult} from "../lib/shift";
import "./shift.css";
export type Preview={p:number;rep:number;gp:number;q:number;f:number;active:number;members:number};
export type Finished=ShiftResult&{best?:number;reward?:number;completed?:boolean;before?:Preview;after?:Preview};
export type ShiftSession={token:string;plan:ShiftPlan;started:number;serverTime:number;kind?:string};
type RecordState={xp:number;best:number;served:number;games:number};
const defaultRecord:RecordState={xp:0,best:0,served:0,games:0};
const RECORD_KEY="lucky-six-demo-v2";
export function demoRecord():RecordState {try{const r=JSON.parse(localStorage.getItem(RECORD_KEY)||"null");if(r&&["xp","best","served","games"].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0))return r}catch{}return defaultRecord}
export function demoSession(industry:Industry):ShiftSession {const now=Date.now();return {token:crypto.randomUUID(),plan:makePlan(industry,n=>Math.floor(Math.random()*n)),started:now,serverTime:now}}
const customerFaces=["👩🏻","👨🏽","👩🏾‍🦱","👨🏻‍🦱","👩🏼","👨🏿","👩🏽","👨🏼"];
function storeRecord(r:Finished){const old=demoRecord(),next={xp:old.xp+r.served,served:old.served+r.served,best:Math.max(old.best,r.score),games:old.games+1};try{localStorage.setItem(RECORD_KEY,JSON.stringify(next))}catch{}return next}
const storeMoves=(token:string,moves:Move[])=>{try{sessionStorage.setItem("ls-shift-"+token,JSON.stringify(moves))}catch{}};
const readMoves=(token:string):Move[]=>{try{const v=JSON.parse(sessionStorage.getItem("ls-shift-"+token)||"[]");return validMoves(v)?v:[]}catch{return []}};
export function DemoProgress(){const r=demoRecord(),lv=1+Math.floor(r.xp/12);return <div className="shift-demo-progress"><div className="shift-demo-icon"><Store size={25}/></div><div><strong>체험 매장 Lv.{lv}</strong><small>최고 {r.best}점 · 주문 {r.served}건 완료</small><div className="shift-progress"><i style={{width:(r.xp%12)/12*100+"%"}}/></div><small>다음 레벨까지 {12-r.xp%12}건</small></div></div>}
export function ShiftResults({result,practice,record,onAgain,onExit,companyName}:{result:Finished;practice:boolean;record?:RecordState;onAgain?:()=>void;onExit:()=>void;companyName?:string}){
 const r=result;return <section className="shift-surface shift-finish">
 <div className="shift-result-head"><div className="shift-award">{r.score>=70?<Check size={34}/>:<Coffee size={32}/>}</div><p>교대 종료</p><h2>{r.score>=90?"훌륭한 운영!":r.score>=70?"오늘의 업무 성공!":"오늘의 운영 결과"}</h2><strong className="shift-score">{r.score}<small> / 100</small></strong><span>{r.served}/8건 처리 · 만족도 {r.satisfaction}%</span></div>
 <div className="shift-result-grid"><div><small>매출 점수</small><b>{r.revenue.toLocaleString()}</b></div><div><small>최고 콤보</small><b>{r.bestCombo}×</b></div><div><small>실수</small><b>{r.mistakes}건</b></div><div><small>미처리</small><b>{r.missed}건</b></div></div>
 {practice?<><DemoProgress/><p className="shift-note">체험 매장의 레벨과 기록만 이 브라우저에 저장돼요. 실제 회사·개인 VC·시즌 계정으로 이전되지 않아요.</p></>:<div className="shift-company-impact"><h3>{companyName??"회사"}에 기여한 결과</h3><p>{r.completed?"업무 완료 · 오늘의 최고 기록 "+r.best+"점":"70점부터 회사 실적에 반영돼요."}</p><div className="shift-impact-row"><span>개인 보상</span><b>+{(r.reward??0).toLocaleString()} VC</b></div>{r.before&&r.after&&<><div className="shift-impact-row"><span>오늘 예상 실적</span><b>{r.before.p} → {r.after.p}점</b></div><div className="shift-impact-row"><span>예상 평판</span><b>{r.before.rep} → {r.after.rep}</b></div><div className="shift-impact-row"><span>예상 성장점 지급</span><b>{r.before.gp} → {r.after.gp} GP</b></div><p className="shift-note">팀 전체의 현재 기록 기준 예상치입니다. 오전 9시 정산 때 확정돼요. 매출 점수는 조작 성과 표시용이며 개인머니가 아닙니다.</p></>}</div>}
 <div className="shift-result-actions">{onAgain&&<button className="shift-primary" onClick={onAgain}><RotateCcw size={18}/> 한 판 더</button>}<button className={onAgain?"shift-secondary":"shift-primary"} onClick={onExit}>{practice?"돌아가기":"회사 성장 확인"} <ArrowRight size={18}/></button></div>
 </section>
}
export default function ShiftGame({session,practice,submit,onExit,onAgain,companyName}:{session:ShiftSession;practice:boolean;submit?:(moves:Move[])=>Promise<Finished>;onExit:()=>void;onAgain?:()=>void;companyName?:string}){
 const [moves,setMoves]=useState<Move[]>(()=>practice?[]:readMoves(session.token)),movesRef=useRef(moves);
 const clock=useRef({base:Math.max(0,session.serverTime-session.started),at:performance.now()});
 const elapsed=()=>Math.max(0,Math.floor(clock.current.base+performance.now()-clock.current.at));
 const [time,setTime]=useState(()=>elapsed()),[result,setResult]=useState<Finished|null>(null),[record,setRecord]=useState<RecordState>(),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const savingRef=useRef(false),completeRef=useRef(false),attempted=useRef(false),mounted=useRef(true);
 const v=replay(session.plan,moves,time),supply=supplies[session.plan.industry];
 useEffect(()=>{mounted.current=true;const t=setInterval(()=>setTime(elapsed()),75);return()=>{clearInterval(t);mounted.current=false}},[]);
 async function finish(){
  if(savingRef.current||completeRef.current)return;
  savingRef.current=true;setSaving(true);setError("");
  try{
   const result=practice?replay(session.plan,movesRef.current):await submit!(movesRef.current);
   if(practice)setRecord(storeRecord(result));else{try{sessionStorage.removeItem("ls-shift-"+session.token)}catch{}}
   completeRef.current=true;if(mounted.current)setResult(result);
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"결과를 저장하지 못했어요.")}
  finally{savingRef.current=false;if(mounted.current)setSaving(false)}
 }
 useEffect(()=>{if(time>=SHIFT_MS+300&&!attempted.current){attempted.current=true;void finish()}},[time]);
 function move(op:Move["op"],item?:number){
  const list=movesRef.current,last=list.at(-1)?.t??-TAP_INTERVAL,t=Math.max(elapsed(),last+TAP_INTERVAL);
  if(t>=SHIFT_MS||list.length>=MAX_EVENTS)return;
  const st=replay(session.plan,list,t);if(!st.active||op==="add"&&st.tray.length>=6||op!=="add"&&!st.tray.length)return;
  const next=[...list,{t,op,...(op==="add"?{item}: {})}];movesRef.current=next;setMoves(next);setTime(t);if(!practice)storeMoves(session.token,next);
 }
 if(result)return <ShiftResults result={result} practice={practice} record={record} onAgain={onAgain} onExit={onExit} companyName={companyName}/>;
 const remain=Math.max(0,Math.ceil((SHIFT_MS-time)/1000)),o=v.active,patience=o?Math.max(0,(o.until-time)/(o.until-o.at)*100):0;
 return <section className="shift-surface shift-live" aria-label="매장 운영 게임">
 <div className="shift-top"><button className="shift-exit" aria-label="게임 나가기" onClick={()=>{if(confirm(practice?"체험을 종료할까요?":"나가도 교대 시간은 계속 흐릅니다. 다시 들어와 결과를 제출할 수 있어요."))onExit()}}><X size={22}/></button><div><b>{session.plan.industry==="cafe"?"카페 운영":"편의점 운영"}</b><small>{practice?"무료 체험":"회사 교대"}</small></div><div className={"shift-clock "+(remain<=10?"urgent":"")}><Clock3 size={19}/>{remain}<small>초</small></div></div>
 <div className="shift-duration"><i style={{width:Math.max(0,100-time/SHIFT_MS*100)+"%"}}/></div>
 <div className="shift-hud"><div><small>매출 점수</small><strong>{v.revenue}</strong></div><div><small>주문</small><strong>{v.served}<small>/8</small></strong></div><div className="shift-combo"><small><Flame size={14}/> 콤보</small><strong>{v.combo}×</strong></div><div><small>만족도</small><strong>{v.satisfaction}%</strong></div></div>
 <div className={"shift-order "+(!o?"waiting":"")}>
 <div className="shift-order-visual"><span className="shift-customer" aria-hidden>{o?customerFaces[o.id]:"🛎️"}</span><div><small>{o?"손님 "+(o.id+1)+(v.waiting?" · 대기 "+v.waiting+"명":""):remain?"다음 손님":"영업 종료"}</small><h2>{o?o.name:remain?"주문을 기다려요":"결과를 정리하고 있어요"}</h2></div></div>
 {o?<><div className="shift-patience"><i style={{width:patience+"%",background:patience<35?"#f29b7c":undefined}}/></div><div className="shift-recipe" aria-label="주문 목록">{o.items.map((i,j)=><div key={j}><span>{supply[i].icon}</span><small>{supply[i].name}</small></div>)}</div></>:<div className="shift-wait">{remain&&v.nextAt!==null?Math.max(0,Math.ceil((v.nextAt-time)/1000))+"초 후 도착":remain?"모든 손님 응대 완료":"45초 운영 종료"}</div>}
 </div>
 <div className="shift-feedback" aria-live="polite">{time-v.feedbackAt<1900?v.feedback:o?"주문과 같은 재료를 담아주세요.":remain?"잠시 후 다음 주문이 들어와요.":"수고했어요!"}</div>
 <div className="shift-tray"><div className="shift-label"><ShoppingBasket size={18}/> 준비 트레이 <span>{v.tray.length}/6</span></div><div className="shift-tray-slots">{Array.from({length:6},(_,i)=><div key={i} className={v.tray[i]===undefined?"empty":"filled"}>{v.tray[i]===undefined?"+":<span title={supply[v.tray[i]].name}>{supply[v.tray[i]].icon}</span>}</div>)}</div></div>
 <div className="shift-supply-grid">{supply.map((ingredient,i)=><button key={i} disabled={!o||remain===0||v.tray.length>=6} onClick={()=>move("add",i)} aria-label={ingredient.name+" 담기"}><span>{ingredient.icon}</span><b>{ingredient.name}</b></button>)}</div>
 <div className="shift-controls"><button className="shift-secondary" disabled={!v.tray.length||!o} onClick={()=>move("clear")}><RotateCcw size={19}/> 비우기</button><button className="shift-primary" disabled={!v.tray.length||!o} onClick={()=>move("serve")}>상품 제공 <Check size={22}/></button></div>
 {remain===0&&<div className="shift-save" role="status">{saving?"결과 저장 중…":error?<><p>{error}</p><button className="shift-primary" onClick={()=>void finish()}>결과 다시 저장</button></>:"결과 계산 중…"}</div>}
 </section>
}
export function ShiftLaunch({onStart,industry,practice,busy=false}:{onStart:()=>void;industry:Industry;practice:boolean;busy?:boolean}){
 return <section className="shift-surface shift-launch"><div className="shift-shop-art" aria-hidden><div className="shop-awning"/><div className="shop-sign">{industry==="cafe"?"LUCKY CAFE":"LUCKY MART"}</div><div className="shop-window"><span>{industry==="cafe"?"☕":"🛒"}</span><span>{industry==="cafe"?"🥐":"🥛"}</span><span>{industry==="cafe"?"🥛":"🍎"}</span></div><div className="shop-counter"/><div className="shop-potted">🪴</div></div><div className="shift-launch-content"><span className="shift-tag"><Clock3 size={15}/> 45초 운영</span><h2>{industry==="cafe"?"오늘은 내가 바리스타!":"우리 편의점 오픈!"}</h2><p>손님이 원하는 상품을 직접 담고 빠르게 제공하세요. 정확한 주문으로 콤보를 쌓아 매장을 키워요.</p><div className="shift-how"><span>1. 주문 확인</span><ArrowRight size={15}/><span>2. 재료 담기</span><ArrowRight size={15}/><span>3. 제공</span></div><button className="shift-primary shift-start" disabled={busy} onClick={onStart}><Play fill="currentColor" size={19}/> {practice?"한 판 시작 · 무료":busy?"연결 중…":"교대 시작"}</button></div></section>
}
