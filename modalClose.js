// Endrer kun utseendet på eksisterende Lukk-knapper.
// Vi erstatter ikke knappelementene, slik at alle eksisterende klikklyttere bevares.
(() => {
  const decorate = (root) => {
    const cards = [];
    if (root.nodeType === 1 && root.matches?.('.modal .modal-card')) cards.push(root);
    if (root.querySelectorAll) cards.push(...root.querySelectorAll('.modal .modal-card'));
    for (const card of cards) {
      for (const button of card.querySelectorAll('button')) {
        if (button.classList.contains('modal-close-icon')) continue;
        if (button.id === 'proveplanClose') continue; // Har allerede et kryss.
        const label = button.textContent.trim().replace(/\s+/g, ' ');
        if (label !== 'Lukk' && !['closeHomeworkViewer','closeTeacherHomeworkViewer'].includes(button.id)) continue;
        button.classList.add('modal-close-icon');
        button.setAttribute('aria-label', 'Lukk vinduet');
        button.setAttribute('title', 'Lukk');
        button.textContent = '✕';
      }
    }
  };
  const start = () => {
    decorate(document);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) if (node.nodeType === 1) decorate(node);
      }
    });
    observer.observe(document.body, {childList:true, subtree:true});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();

(() => {
const style=document.createElement('style');
style.textContent=`
html body .modal{background:rgba(15,23,42,.30);backdrop-filter:none;-webkit-backdrop-filter:none}
html body .modal :is(.modal-card,.homework-viewer-card){background:#f9fbff!important}
html body .modal :is(.modal-card,.homework-viewer-card) button.modal-close-icon,
html body .modal .modal-card #proveplanClose,
html body #closeHomeworkViewer,html body #closeTeacherHomeworkViewer,
html body #timeplanInfoModal .timeplan-info-card #timeplanInfoClose,
html body #blockExamPinViewer .block-pin-header button[aria-label="Lukk"],
html body #oneNoteEditor button[data-close]{
width:44px!important;min-width:44px!important;height:44px!important;min-height:44px!important;
border:1.5px solid #315b96!important;background:#eaf1ff!important;color:#1d4ed8!important;border-radius:10px!important;box-shadow:none!important;
font-size:0!important;padding:0!important;cursor:pointer;user-select:none;
}
html body #timeplanInfoModal .timeplan-info-card #timeplanInfoClose{position:relative!important;flex:none}
html body #vurderingstrykk button[data-close],html body button.unified-close.unified-close{position:relative;width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;background:#eaf1ff!important;border:1.5px solid #315b96!important;border-radius:10px!important;box-shadow:none!important;color:#1d4ed8!important;font-size:0!important;padding:0!important}
html body button.unified-corner.unified-close{position:absolute!important;top:8px!important;right:8px!important;margin:0!important;z-index:5}
.unified-close{position:relative}
/* HDS 1.1: ordinary modal close buttons only. */
html body button.unified-close.unified-close{background:#eaf1ff!important;color:#1d4ed8!important;border:1.5px solid #315b96!important;border-radius:10px!important;box-shadow:none!important;box-sizing:border-box}

.unified-close::before,.unified-close::after{content:"";position:absolute;left:50%;top:50%;width:22px;height:2px;border-radius:2px;background:currentColor;pointer-events:none}
.unified-close::before{transform:translate(-50%,-50%) rotate(45deg)}
.unified-close::after{transform:translate(-50%,-50%) rotate(-45deg)}
.unified-close svg{visibility:hidden}
.lesson,.lesson *{cursor:default!important}.lesson button,.lesson button *, .lesson [role="button"]{cursor:pointer!important} button{user-select:none;-webkit-user-select:none}
.unified-close:focus-visible{outline:2px solid #2563eb!important;outline-offset:2px}
`;
document.head.append(style);
const selector='#vurderingstrykk button[data-close],.modal-close-icon,#proveplanClose,#closeHomeworkViewer,#closeTeacherHomeworkViewer,#timeplanInfoClose,#blockExamPinViewer .block-pin-header button[aria-label="Lukk"],#oneNoteEditor button[data-close]';
function decorate(){for(const heading of document.querySelectorAll('h1,h2,h3,h4')){if(heading.textContent.trim()!=='Velg fag')continue;for(const b of heading.parentElement.querySelectorAll('button')){if(/^[×✕✖✗xX]$/.test(b.textContent.trim())||b.getAttribute('aria-label')==='Lukk'){b.classList.add('unified-close');}}}document.querySelectorAll(selector).forEach(b=>{if(b.classList.contains('unified-close'))return;b.classList.add('unified-close');b.setAttribute('aria-label','Lukk vinduet');b.setAttribute('title','Lukk');});}
let pending=false;function schedule(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;decorate()})}
function start(){decorate();new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();

(() => {
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 let running=false,psFinished=false;
 window.addEventListener("private-intro-finished",()=>{psFinished=true});
 async function check(){
  if(document.body.dataset.scheduleReady!=="true"||document.querySelector(".register-screen")?.getClientRects().length||running||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const teacher=localStorage.getItem("userType")==="teacher";
  const id=localStorage.getItem(teacher?"teacherId":"studentId");
  if(!id)return;
  const key="pencil-intro-v1:"+(teacher?"teacher:":"student:")+id;
  if(localStorage.getItem(key))return;
  const overlay=document.getElementById("loadingOverlay");
  if(overlay&&!overlay.hidden&&getComputedStyle(overlay).display!=="none"&&getComputedStyle(overlay).visibility!=="hidden"&&Number(getComputedStyle(overlay).opacity)>0)return;
  if(!teacher&&!psFinished&&!localStorage.getItem("private-intro-v1:"+id)&&!matchMedia("(orientation: landscape) and (pointer: coarse) and (max-height: 600px)").matches&&new URLSearchParams(location.search).get("privat")!=="0")return;
  const visible=()=>[...document.querySelectorAll(".lesson .homework-button[data-lesson]")].filter(b=>{const r=b.getBoundingClientRect();return !b.hidden&&getComputedStyle(b).visibility==="visible"&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth});
  if(!visible().length)return;
  running=true;
  await sleep(teacher?1000:500);
  if(document.body.dataset.scheduleReady!=="true"||document.querySelector(".register-screen")?.getClientRects().length||document.querySelector("body.private-dialog-open,body.quick-display-menu-open")||document.querySelector('iframe[title="Privat timeplan"]')?.style.visibility==="visible"){running=false;return}
  const buttons=visible();if(!buttons.length){running=false;return}
  try{for(let i=0;i<3;i++){buttons.forEach(b=>b.classList.add("pencil-intro-active"));await sleep(250);buttons.forEach(b=>b.classList.remove("pencil-intro-active"));await sleep(250)}localStorage.setItem(key,"1");}finally{buttons.forEach(b=>b.classList.remove("pencil-intro-active"));running=false}
 }
 setInterval(()=>{check().catch(()=>{})},500);
})();
