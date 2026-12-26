export const DAY=86400000; // 00:00 UTC = 09:00 in Seoul.
export const dayAt=(t=Date.now())=>Math.floor(t/DAY);
export const closed=(t=Date.now())=>{const pos=t-dayAt(t)*DAY;return pos<300000||pos>=DAY-60000};
export const kinds=["product","facility","brand"] as const;
export type Kind=typeof kinds[number];
export const kindName:Record<Kind,string>={product:"상품",facility:"시설",brand:"브랜드"};
export const industryName:Record<string,string>={cafe:"카페",store:"편의점"};
export const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export const performance=(q:number,f:number,l:number)=>q===0?0:clamp(Math.round(.8*q+.2*f)+2*l,0,100);
export const reputation=(r:number,p:number)=>clamp(r+(p>=70?3:p>=50?1:-2),0,100);
export const marketBp=(avg:number)=>clamp(Math.round(2*(avg-60)),-80,80);
export const quote=(price:number,p:number,r:number,m:number)=>{
 const bp=clamp(Math.round(8*(p-60)+2*(r-50)+m),-500,500);
 return {bp,price:clamp(Math.round(price*(10000+bp)/10000),20,2000)}
};
export const fee=(amount:number)=>Math.max(1,Math.ceil(amount/100));
export const IPO_PRICE=100, IC_START=10000, LOTTO_PRICE=300, LOTTO_LIMIT=5, SCRATCH_PRICE=500, SCRATCH_LIMIT=3;
export const lotteryPrizes=[0,30000000,5000000,1000000,50000,5000];
export const lotteryCounts=[7950930,1,6,228,11115,182780];
export const scratchTiers=[{symbol:"★",weight:200,prize:500},{symbol:"♣",weight:80,prize:1000},{symbol:"♛",weight:20,prize:5000},{symbol:"◆",weight:2,prize:20000},{symbol:"",weight:698,prize:0}];
export const seasonAt=(day:number,first:number)=>Math.floor((day-first)/28)+1;
export const seasonStart=(season:number,first:number)=>first+(season-1)*28;
export type Question={text:string;options:string[]};
export type PrivateQuestion=Question&{answer:number};
