import {auth,db} from "./firebase.js";
import {resolveStudentId} from "./studentPairing.js";
import {doc,getDocFromServer,setDoc,serverTimestamp,runTransaction} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";
const cookie="timeplan_install_transfer";
const standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const clear=()=>{document.cookie=cookie+"=; Max-Age=0; Path=/timeplan/; Secure; SameSite=Strict";};
export async function prepareInstallTransfer(){
  await auth.authStateReady();
  if(!auth.currentUser?.isAnonymous)return false;
  const uid=await resolveStudentId();
  if(!uid||!(await getDocFromServer(doc(db,"students",uid))).exists())return false;
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
  await setDoc(doc(db,"studentPairings",token),{studentId:uid,issuer:auth.currentUser.uid,createdAt:serverTimestamp(),claimedBy:null});
  document.cookie="timeplan_install_trial=1; Max-Age=600; Path=/timeplan/; Secure; SameSite=Strict";
  document.cookie=cookie+"="+token+"; Max-Age=30; Path=/timeplan/; Secure; SameSite=Strict";
  if(!document.cookie.split("; ").includes(cookie+"="+token))throw Error("Kunne ikke klargjøre overføring.");
  return true;
}
export async function redeemInstallTransfer(){
  if(!standalone())return;
  const token=document.cookie.split("; ").find(x=>x.startsWith(cookie+"="))?.slice(cookie.length+1);
  if(!token)throw Error("Installasjonsnøkkelen mangler eller har utløpt.");
  const user=auth.currentUser;
  if(!user?.isAnonymous||!/^[a-f0-9]{64}$/.test(token))throw Error("Ugyldig installasjonsøkt.");
  try{
    await runTransaction(db,async tx=>{
      const invite=doc(db,"studentPairings",token),link=doc(db,"studentDevices",user.uid);
      const [p,l,own]=await Promise.all([tx.get(invite),tx.get(link),tx.get(doc(db,"students",user.uid))]);
      if(l.exists()||own.exists())throw Error("Enheten har allerede en profil.");
      if(!p.exists()||p.data().claimedBy||Date.now()>=p.data().createdAt.toMillis()+30000)throw Error("Utløpt");
      tx.update(invite,{claimedBy:user.uid});
      tx.set(link,{studentId:p.data().studentId,token});
    });
    clear();
    document.cookie="timeplan_install_trial=; Max-Age=0; Path=/timeplan/; Secure; SameSite=Strict";
    return true;
  }catch(e){throw e;}
}
