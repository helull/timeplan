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
border:0!important;background:transparent!important;color:#263a53!important;box-shadow:none!important;
font-size:0!important;padding:0!important;cursor:pointer;user-select:none;
}
html body #timeplanInfoModal .timeplan-info-card #timeplanInfoClose{position:relative!important;flex:none}
html body #vurderingstrykk button[data-close],html body button.unified-close.unified-close{position:relative;width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important;background:transparent!important;border:0!important;box-shadow:none!important;color:#263a53!important;font-size:0!important;padding:0!important}
html body button.unified-corner.unified-close{position:absolute!important;top:8px!important;right:8px!important;margin:0!important;z-index:5}
.unified-close{position:relative}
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
