import {db} from "../firebase.js";
import {resolveStudentId} from "../studentPairing.js";
import {collection,query,where,getDocsFromServer,doc,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

const prefix = id => id+"_private_";
const validId = id => typeof id==="string" && /^[a-zA-Z0-9-]+$/.test(id);
const date = n => new Date(Date.UTC(2026,10,30+n)).toISOString().slice(0,10);
const index = s => (Date.parse(s+"T00:00:00Z")-Date.UTC(2026,10,30))/86400000;
const clock = n => String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const minutes = s => typeof s==="string" && /^\d\d:\d\d$/.test(s) ? Number(s.slice(0,2))*60+Number(s.slice(3)) : NaN;
function valid(r) {
 return validId(r.id)&&typeof r.name==="string"&&r.name.trim()&&r.name.length<=2000&&Number.isInteger(r.s)&&Number.isInteger(r.e)&&r.s>=360&&r.e<=1440&&r.e>r.s&&Number.isInteger(r.date)&&["none","daily","weekly","weekdays"].includes(r.repeat)&&Array.isArray(r.skip)&&r.skip.every(Number.isInteger);
}
export async function loadPrivate() {
 const studentId=await resolveStudentId();
 if(!studentId) throw Error("Logg inn som elev i hovedprogrammet først.");
 const snapshot=await getDocsFromServer(query(collection(db,"homework"),where("studentId","==",studentId)));
 const records=[];
 for(const d of snapshot.docs){
  const x=d.data();
  if(x.lessonId!==""||!d.id.startsWith(prefix(studentId)))continue;
  const r={id:d.id.slice(prefix(studentId).length),name:x.text,s:minutes(x.startTime),e:minutes(x.endTime),date:index(x.date),repeat:x.repeat,skip:Array.isArray(x.excludedDates)?x.excludedDates.map(index):null};
  if(!valid(r))throw Error("Ugyldig privat aktivitet. Ingen endringer er gjort.");
  records.push(r);
 }
 return {studentId,records};
}
export async function savePrivate(studentId,before,after){
 if(await resolveStudentId()!==studentId)throw Error("Elevøkten er endret.");
 if(!after.every(valid)||!before.every(valid))throw Error("Ugyldige aktivitetsdata.");
 const old=new Map(before.map(r=>[r.id,r])),next=new Map(after.map(r=>[r.id,r]));
 const changes=[...new Set([...old.keys(),...next.keys()])].filter(id=>JSON.stringify(old.get(id))!==JSON.stringify(next.get(id)));
 if(!changes.length)return;
 await runTransaction(db,async tx=>{
  const refs=changes.map(id=>doc(db,"homework",prefix(studentId)+id));
  const snaps=await Promise.all(refs.map(ref=>tx.get(ref)));
  for(let i=0;i<changes.length;i++){
   const id=changes[i],snap=snaps[i],prior=old.get(id),r=next.get(id);
   if(snap.exists()){
    const x=snap.data();
    if(x.studentId!==studentId||x.lessonId!==""||!prior||x.text!==prior.name||x.startTime!==clock(prior.s)||x.endTime!==clock(prior.e)||x.date!==date(prior.date)||x.repeat!==prior.repeat||JSON.stringify(x.excludedDates)!==JSON.stringify(prior.skip.map(date)))throw Error("Aktiviteten er endret på en annen enhet. Last siden på nytt.");
   }else if(prior)throw Error("Aktiviteten er slettet på en annen enhet. Last siden på nytt.");
   if(r)tx.set(refs[i],{studentId,lessonId:"",text:r.name,date:date(r.date),startTime:clock(r.s),endTime:clock(r.e),repeat:r.repeat,excludedDates:r.skip.map(date),exam:false,updatedAt:serverTimestamp()});
   else tx.delete(refs[i]);
  }
 });
}
