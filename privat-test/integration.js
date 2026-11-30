import {resolveStudentId} from "../studentPairing.js";
const menu=document.querySelector("#menuButton");
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let studentId;try{studentId=await resolveStudentId()}catch{}
if(studentId&&menu){
 const p=document.createElement("button");p.type="button";p.textContent="P";p.setAttribute("aria-label","Bytt til Privat");p.className="menu-button";
 const frame=document.createElement("iframe");frame.title="Privat timeplan";frame.hidden=true;
 Object.assign(frame.style,{position:"fixed",inset:"0",width:"100%",height:"100%",border:"0",zIndex:"100000",background:"#e4ebf0"});
 document.body.append(p,frame);
 const place=()=>{const r=menu.getBoundingClientRect();Object.assign(p.style,{top:r.top+"px",left:(r.left-r.width-8)+"px",right:"auto",width:r.width+"px",height:r.height+"px",overflow:"hidden",whiteSpace:"nowrap",padding:"0",zIndex:"99999",transition:"width .3s, left .3s"});};
 place();window.addEventListener("resize",place);
 let busy=false,ready=false,active=false;
 function selectedIndex(){const weeks=[...document.querySelectorAll(".week")];const w=weeks.find(x=>x.classList.contains("active"))||weeks.find(x=>x.getBoundingClientRect().top>=-2&&x.getBoundingClientRect().top<innerHeight/2);const day=[...document.querySelectorAll(".dots .dot")].findIndex(x=>x.classList.contains("active"));const n=Number(w?.dataset.week);const now=new Date();const monday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-(now.getDay()+6)%7);const iso=new Date(Date.UTC(monday.getFullYear(),monday.getMonth(),monday.getDate()));const current=Math.round((iso-Date.UTC(2026,10,30))/86400000);const thursday=new Date(iso);thursday.setUTCDate(thursday.getUTCDate()+3);const yearStart=new Date(Date.UTC(thursday.getUTCFullYear(),0,1));const currentWeek=Math.ceil(((thursday-yearStart)/86400000+1)/7);let delta=n>0&&n<=53?n-currentWeek:0;if(delta>26)delta-=52;if(delta< -26)delta+=52;return current+delta*7+Math.max(0,day);}
 let pending=0;
 function send(){frame.contentWindow.postMessage({type:"private-open",index:pending},location.origin)}
 window.addEventListener("message",e=>{if(e.origin!==location.origin||e.source!==frame.contentWindow)return;if(e.data?.type==="private-ready"){ready=true;if(active)send()}if(e.data?.type==="private-close"){active=false;frame.hidden=true;p.hidden=false;menu.style.visibility="";p.textContent="P";place();busy=false;}});
 p.onclick=async()=>{if(busy||active)return;busy=true;pending=selectedIndex();const r=menu.getBoundingClientRect();p.textContent="Privat";p.style.width=(r.width*2+8)+"px";await wait(300);await wait(100);p.style.left=r.left+"px";p.style.width=r.width+"px";p.textContent="S";await wait(300);active=true;menu.style.visibility="hidden";p.hidden=true;frame.hidden=false;if(!frame.getAttribute("src"))frame.src="./privat-test/?embedded=1";else if(ready)send();busy=false;};
}
