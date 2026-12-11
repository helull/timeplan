// Kompakt hurtigmeny. Bevarer app.js og alle eksisterende modalfunksjoner.
import { isTeacher } from './teacher.js';
import { openAdminPanel, openToolsPanel } from './teacherPanel.js';
import { openProveplan } from './proveplan.js';

import { loadClasses } from './classService.js';
import { reloadScheduleForClass, showScheduleView, currentScheduleView, navigateWeekFromPanel, getDisplayedWeekNumber } from './app.js';
import {openTeacherLinkDialog, getTeacherLink} from './teacherScheduleLink.js';
import {db} from './firebase.js';
import {doc,updateDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js';

const trigger = document.getElementById('menuButton');
if (trigger) {
    trigger.setAttribute('aria-label', 'Åpne hurtigmeny');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'quickMenuActions');

    const menu = document.createElement('div');
    menu.id = 'quickMenuActions';
    menu.className = 'quick-menu-actions';
    menu.setAttribute('aria-label', 'Hurtigmeny');
    menu.innerHTML = `
      <button type="button" class="quick-menu-action quick-refresh-action" id="quickRefresh" aria-label="Oppdater timeplanen" title="Oppdater timeplanen"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4v6h-6M20 10a8 8 0 1 0 .1 5"/></svg></button>
      <button type="button" class="quick-menu-action" id="quickExamPlan">▦ <span>Plan</span></button>

      <button type="button" class="quick-menu-action quick-display-action" id="quickDisplay" title="Endre visning av lærer og rom" aria-label="Endre visning"><span class="quick-display-icon" aria-hidden="true">◉</span><span class="quick-display-label">Begge</span></button>
      <button type="button" class="quick-menu-action" id="quickMore" aria-label="Lærer og innstillinger" title="Lærer og innstillinger"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h18M3 12h18M3 19h18M8 2v6M16 9v6M9 16v6"/></svg></button>`;
    trigger.insertAdjacentElement('afterend', menu);
    const refreshButton = menu.querySelector('#quickRefresh');
    refreshButton.addEventListener('click', () => {
        refreshButton.disabled = true;
        refreshButton.classList.add('is-refreshing');
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) location.reload();
        else setTimeout(() => location.reload(), 180);
    });

    // Bare PC med presis peker, ikke telefon i landskap.
    function isDesktopTimeplanDevice() {
  // En PC med berøringsskjerm kan rapportere både pointer:none og hover:none.
  // Derfor kan disse egenskapene ikke brukes som absolutte PC-krav.
  const ua = navigator.userAgent || '';
  const mobile = /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return !mobile && window.innerWidth >= 1100;
}
    const desktopMode = () => isDesktopTimeplanDevice();
    const navPanel = document.createElement('aside');
    navPanel.id = 'quickDesktopWeekNav';
    navPanel.className = 'quick-desktop-week-nav';
    navPanel.hidden = true;
    navPanel.setAttribute('aria-label', 'Ukenavigasjon');
    navPanel.innerHTML = `
      <button type="button" class="quick-week-arrow" data-direction="-1" aria-label="Forrige uke" title="Forrige uke">▲</button>
      <div class="quick-week-counter" aria-live="polite"><span>UKE</span><strong id="quickDesktopWeekNumber">–</strong></div>
      <button type="button" class="quick-week-arrow" data-direction="1" aria-label="Neste uke" title="Neste uke">▼</button>`;
    document.body.appendChild(navPanel);
    const weekNumber = navPanel.querySelector('#quickDesktopWeekNumber');
    let weekPulseTimer;const syncWeekNumber = () => { const value=String(getDisplayedWeekNumber() || '–');if(weekNumber.textContent===value)return;const previous=weekNumber.textContent;weekNumber.textContent=value;if(previous==='–'||navPanel.hidden)return;const counter=weekNumber.parentElement;counter.classList.remove('flash');void counter.offsetWidth;counter.classList.add('flash');clearTimeout(weekPulseTimer);weekPulseTimer=setTimeout(()=>counter.classList.remove('flash'),450); };
    const syncNavPanel = () => {
        const visible = menu.classList.contains('is-open') && desktopMode();
        navPanel.hidden = !visible;
        if (visible) syncWeekNumber();
    };
    navPanel.addEventListener('click', event => {
        const button = event.target.closest('[data-direction]');
        if (!button) return;
        navigateWeekFromPanel(Number(button.dataset.direction));
        syncWeekNumber();
    });
    document.addEventListener('schedule:week-changed', syncWeekNumber);
    // Tastatur, sveip og klassebytte kan også endre aktiv uke.
    const weekObserver = new MutationObserver(() => {
        if (!navPanel.hidden) syncWeekNumber();
    });
    const weekRoot = document.querySelector('.weeks');
    if (weekRoot) weekObserver.observe(weekRoot, {subtree:true, attributes:true, attributeFilter:['class']});
    window.addEventListener('resize', syncNavPanel);


    // Bruk de SAMME lagringsnøklene som timeplanen og «Mer»-menyen.
    if (localStorage.getItem('showTeacherNames') === null) localStorage.setItem('showTeacherNames', 'true');
    if (localStorage.getItem('showRooms') === null) localStorage.setItem('showRooms', 'true');
    const modes = [
        { name: 'Ingen', teacher: false, room: false, icon: '◌' },
        { name: 'Lærer', teacher: true, room: false, icon: '♙' },
        { name: 'Rom', teacher: false, room: true, icon: '⌖' },
        { name: 'Begge', teacher: true, room: true, icon: '◉' }
    ];
    const displayButton = menu.querySelector('#quickDisplay');
    const planButton = menu.querySelector('#quickExamPlan');
    const planLabel = planButton.querySelector('span');
    let linkedTeacherId = null;
    let linkedTeacherName = '';
    let linkLoad = null;
    let linkVersion = 0;

    function teacherInitials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        return parts.length ? (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toLocaleUpperCase('nb-NO') : 'Lærer';
    }
    function updatePlanButton() {
        const teacherView = currentScheduleView() === 'teacher';
        const label = 'Plan';
        planLabel.textContent = label;
        planButton.firstChild.textContent = '▦ ';
        planButton.title = teacherView ? 'Min prøveplan' : 'Prøveplan for valgt klasse';
        planButton.setAttribute('aria-label', planButton.title);
    }
    async function refreshLinkedTeacherName(force = false) {
        const id = isTeacher() ? localStorage.getItem('teacherId') : null;
        if (!id) {
            ++linkVersion;
            linkedTeacherId = null;
            linkedTeacherName = '';
            linkLoad = null;
            updatePlanButton();
            return;
        }
        if (id !== linkedTeacherId || force) {
            linkedTeacherId = id;
            linkedTeacherName = '';
            linkLoad = null;
        }
        updatePlanButton();
        if (currentScheduleView() !== 'teacher') return;
        if (linkLoad) return linkLoad;
        const version = ++linkVersion;
        linkLoad = getTeacherLink(id).then(record => {
            if (version !== linkVersion || id !== linkedTeacherId) return;
            linkedTeacherName = record?.link?.status === 'bekreftet' ? (record.link.navn || '') : '';
            updatePlanButton(); updateClassLabel();
        }).catch(error => {
            console.error('Kunne ikke hente bekreftet lærernavn:', error);
        }).finally(() => { if (version === linkVersion) linkLoad = null; });
        return linkLoad;
    }


    function currentModeIndex() {
        // Uten lagrede valg: vis begge.
        const teacher = localStorage.getItem('showTeacherNames') !== 'false';
        const room = localStorage.getItem('showRooms') !== 'false';
        return modes.findIndex(mode => mode.teacher === teacher && mode.room === room);
    }

    function applyDisplayMode() {
        const mode = modes[currentModeIndex()] || modes[3];
        document.querySelectorAll('.room').forEach(el => {
            el.classList.toggle('roomInvisible', !mode.room);
        });
        document.querySelectorAll('.teacher').forEach(el => {
            // Begge klassenavn brukes i ulike versjoner av render.js.
            el.classList.toggle('teacherInvisible', !mode.teacher);
            el.classList.toggle('teacherNameInvisible', !mode.teacher);
            el.classList.toggle('roomInvisible', !mode.teacher);
        });
        displayButton.querySelector('.quick-display-icon').textContent = mode.icon;
        displayButton.querySelector('.quick-display-label').textContent = mode.name;
        displayButton.setAttribute('aria-label', 'Visning: ' + mode.name + '. Trykk for neste');
        displayButton.title = 'Visning: ' + mode.name + ' – trykk for neste';
    }

    // Timekort tegnes på nytt ved dag-/ukebytte. Bruk samme valg da også.
    const weeks = document.querySelector('.weeks');
    if (weeks) {
        let pending = false;
        new MutationObserver(() => {
            if (pending) return;
            pending = true;
            requestAnimationFrame(() => {
                pending = false;
                applyDisplayMode();
            });
        }).observe(weeks, { childList: true, subtree: true });
    }
    displayButton.addEventListener('click', () => {
        const next = modes[(currentModeIndex() + 1) % modes.length];
        localStorage.setItem('showTeacherNames', String(next.teacher));
        localStorage.setItem('showRooms', String(next.room));
        applyDisplayMode();
        // Ikke lukk menyen: brukeren skal kunne se endringen bak den.
    });
    applyDisplayMode();

    // Klassevelgeren er en integrert, utvidbar del av hurtigmenyen.
    const classButton = document.createElement('button');
    classButton.type = 'button'; classButton.id = 'quickClass'; classButton.className = 'menu-button teacher-schedule-selector';
    classButton.hidden = true; classButton.setAttribute('aria-expanded','false'); classButton.setAttribute('aria-controls','quickClassPanel');
    classButton.innerHTML = '<span class="quick-class-label"></span>';
    document.body.appendChild(classButton);
    function placeClassButton(){
        const r=trigger.getBoundingClientRect();
        classButton.style.top=Math.round(r.top+(r.height-(matchMedia("(orientation:landscape) and (max-height:550px)").matches?28:32))/2)+'px';
        classButton.style.right=Math.round(document.documentElement.clientWidth-r.left+4)+'px';
        document.body.style.setProperty('--class-fade-extra',Math.max(0,classButton.offsetWidth-32)+'px');
    }
    window.addEventListener('resize',placeClassButton);
    new ResizeObserver(placeClassButton).observe(trigger);
    placeClassButton();
    const classPanel = document.createElement('div');
    classPanel.id = 'quickClassPanel';
    classPanel.className = 'quick-class-panel';
    classPanel.hidden = true;
    classPanel.innerHTML = `
      <div class="quick-class-heading"><div class="quick-own-choice"></div><button type="button" class="quick-class-collapse" aria-label="Lukk klassevalg">⌃</button></div>
      <div id="quickClassChoices" class="quick-class-choices" role="group" aria-label="Tilgjengelige timeplaner"></div>
      <span class="quick-class-status" aria-live="polite"></span>`;
    document.body.appendChild(classPanel);
    const classChoices = classPanel.querySelector('#quickClassChoices');
    const classStatus = classPanel.querySelector('.quick-class-status');
    let classesLoaded = false;
    let classItems = [];
    let changingClass = false;

    function hideClassPanel() {
        classPanel.hidden = true;
        classButton.setAttribute('aria-expanded', 'false');
    }
    function updateClassLabel() {
        const own = currentScheduleView() === 'teacher';
        const classId = own ? (teacherInitials(linkedTeacherName)||'Lærer') : (localStorage.getItem('classId') || '1STA');
        classButton.querySelector('.quick-class-label').textContent = classId;
        classButton.title = 'Bytt klasse (nå: ' + classId + ')';
        classButton.setAttribute('aria-label', 'Bytt klasse. Nåværende klasse: ' + classId);
    }
    function refreshTeacherControls() {
        classButton.hidden = !isTeacher();
        document.body.classList.toggle('teacher-schedule-selector-active',isTeacher());
        placeClassButton();
        menu.querySelector('#quickMore').classList.toggle('teacher-active',isTeacher());
        updateClassLabel();
        if (!isTeacher()) hideClassPanel();
    }
    function classCategory(id) {
        const key = String(id || '').toUpperCase();
        if (key.startsWith('1B')) return 'BA1';
        if (['2B', '2R', '2T'].some(prefix => key.startsWith(prefix))) return 'BA2';
        if (key.startsWith('1')) return 'ST1';
        if (key.startsWith('2')) return 'ST2';
        if (key.startsWith('3')) return 'ST3';
        return 'Andre';
    }
    function renderClassChoices() {
        const active = currentScheduleView() === 'teacher' ? '__teacher_view__' : localStorage.getItem('classId');
        classChoices.replaceChildren();
        function addChoice(item, parent, teacher = false) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'quick-class-choice' + (teacher ? ' is-teacher-choice' : '');
            button.textContent = teacher ? item.name : item.id;
            button.dataset.classId = item.id;
            button.title = item.id;
            if (item.id === active) {
                button.classList.add('is-selected');
                button.setAttribute('aria-current', 'true');
            }
            button.disabled = changingClass;
            parent.appendChild(button);
        }
        const ownChoice=classPanel.querySelector('.quick-own-choice'); ownChoice.replaceChildren();
        addChoice({id: '__teacher_view__', name: 'Som lærer'}, ownChoice, true);
        for (const category of ['ST1', 'ST2', 'ST3', 'BA1', 'BA2']) {
            const items = classItems.filter(item => classCategory(item.id) === category)
                .sort((a, b) => a.id.localeCompare(b.id, 'en', {numeric: true}));
            if (!items.length) continue;
            const section = document.createElement('section');
            section.className = 'quick-class-section';
            const heading = document.createElement('div');
            heading.className = 'quick-class-section-title';
            heading.textContent = category;
            const grid = document.createElement('div');
            grid.className = 'quick-class-section-grid';
            items.forEach(item => addChoice(item, grid));
            section.append(heading, grid);
            classChoices.appendChild(section);
        }
        if (classesLoaded && !changingClass && classItems.length) classStatus.textContent = '';
    }
    // Plasser klassepanelet under HOVEDmenyknappen på telefon i portrett.
    // På PC beholder panelet den vanlige forankringen i hurtigmenyen.
    function positionClassPanel() {
        const anchor = classButton.getBoundingClientRect();
        const viewportWidth = document.documentElement.clientWidth;
        const panelWidth = Math.min(matchMedia('(min-width: 651px)').matches ? 360 : 296, viewportWidth-12);
        const mobileLandscape = matchMedia('(orientation: landscape) and (max-height: 550px)').matches && !desktopMode();
        if (mobileLandscape) {
            const width = Math.min(360, Math.max(180, anchor.left-14));
            classPanel.style.width=width+'px';
            classPanel.style.left=Math.round(Math.max(6,anchor.left-width-8))+'px';
            classPanel.style.top='6px';
            classPanel.style.maxHeight=Math.max(80,innerHeight-12)+'px';
            return;
        }
        classPanel.style.width=panelWidth+'px';
        classPanel.style.left=Math.round(Math.max(6,Math.min(viewportWidth-panelWidth-6,anchor.right-panelWidth)))+'px';
        classPanel.style.top=Math.round(anchor.bottom+7)+'px';
        classPanel.style.maxHeight=Math.max(80,innerHeight-anchor.bottom-13)+'px';
    }
    window.addEventListener('resize', () => { if (!classPanel.hidden) positionClassPanel(); });
    classButton.addEventListener('click', async () => {
        if (!isTeacher()) return;
        if (!classPanel.hidden) { hideClassPanel(); return; }
        close();
        positionClassPanel();
        classPanel.hidden = false;
        classButton.setAttribute('aria-expanded', 'true');
        classStatus.textContent = '';
        renderClassChoices();
        if (!classesLoaded) {
            classStatus.textContent = 'Henter klasser …';
            try {
                const classes = await loadClasses();
                classItems = classes.filter(item => item.id && !String(item.id).startsWith('__')).map(item => ({id: item.id, name: item.name || item.id}));
                classesLoaded = true;
                if (!classItems.length) classStatus.textContent = 'Ingen klasser funnet';
            } catch (error) {
                console.error('Kunne ikke hente klasser:', error);
                classStatus.textContent = 'Kunne ikke hente klasser';
            }
            renderClassChoices();
        }
    });
    classPanel.querySelector('.quick-class-collapse').addEventListener('click', hideClassPanel);
    classPanel.addEventListener('click', async event => {
        const button = event.target.closest('button[data-class-id]');
        if (!button || changingClass || !isTeacher()) return;
        const newClassId = button.dataset.classId;
        if ((newClassId === '__teacher_view__' && currentScheduleView() === 'teacher') ||
            (newClassId === localStorage.getItem('classId') && currentScheduleView() === 'class')) {
            close();
            return;
        }
        changingClass = true;
        close();
        classStatus.textContent = 'Bytter timeplan …';
        try {
            if (newClassId === '__teacher_view__') {
                const data=await showScheduleView('teacher');
                // Ikke stol på at data.lessons alltid finnes: manglende kobling
                // kan sende brukeren tilbake til klassevisningen uten feil.
                const enteredTeacherView = currentScheduleView() === 'teacher';
                const empty = enteredTeacherView && (!Array.isArray(data?.lessons) || data.lessons.length === 0);
                const noLink = !enteredTeacherView;
                if (empty || noLink) {
                    const old = document.getElementById('emptyTeacherScheduleInfo');
                    if (old) old.remove();
                    const message = document.createElement('div');
                    message.id = 'emptyTeacherScheduleInfo';
                    message.style.cssText = 'position:fixed;inset:0;z-index:2700;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.4);padding:16px;box-sizing:border-box';
                    const box = document.createElement('div');
                    box.style.cssText = 'max-width:380px;width:100%;padding:20px;border-radius:14px;background:white;color:#172033;box-shadow:0 12px 36px #0003';
                    const h = document.createElement('h2');
                    h.textContent = noLink ? 'Knytt til lærernavn' : 'Ingen undervisning funnet';
                    h.style.margin = '0 0 10px';
                    const desc = document.createElement('p');
                    desc.textContent = noLink
                        ? 'For å se din egen timeplan må lærernavnet ditt først være registrert. Du kan bruke navnet du logget inn med dersom du ikke finnes i de importerte timeplanene.'
                        : 'Vi finner foreløpig ingen undervisning knyttet til deg. Velg en klasse og opprett blokkfag, eller kontroller lærernavnet ditt.';
                    const buttons = document.createElement('div');
                    buttons.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap';
                    const ok = document.createElement('button');
                    ok.textContent = 'Forstått'; ok.type = 'button';
                    ok.style.cssText = 'padding:8px 15px;border-radius:8px;cursor:pointer';
                    ok.onclick = () => message.remove();
                    buttons.append(ok);
                    if (noLink) {
                        const edit = document.createElement('button');
                        edit.type = 'button'; edit.textContent = 'Velg lærernavn';
                        edit.style.cssText = 'padding:8px 15px;border-radius:8px;cursor:pointer';
                        edit.onclick = async () => {
                            message.remove();
                            try {
                                await openTeacherLinkDialog({force: true, onSaved: async status => {
                                    await refreshLinkedTeacherName(true);
                                    if (status === 'bekreftet') await showScheduleView('teacher');
                                }});
                            } catch (error) {
                                console.error('Kunne ikke åpne lærertilknytning', error);
                            }
                        };
                        buttons.prepend(edit);
                    }
                    box.append(h,desc,buttons); message.append(box); document.body.append(message);
                }
            }
            else {
                await reloadScheduleForClass(newClassId);

            }
            updatePlanButton();
            await refreshLinkedTeacherName();
            updateClassLabel();
            close();
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                const label = classButton.querySelector('.quick-class-label');
                if(label) label.style.display='inline-block';
                label?.animate?.([
                    {transform:'scale(1.18)',color:'#ffdc88',textShadow:'0 0 12px #ffdc8870'},
                    {transform:'scale(1)',color:'',textShadow:'none'}
                ], {duration:650,easing:'ease-out'});
                document.querySelectorAll('.week.active .lesson').forEach(card => {
                    const day = Number(card.closest('.day')?.dataset.day || 1);
                    // The precise layout forces opacity:1!important.
                    // Animate an independent composited filter instead, preserving that rule.
                    const base = getComputedStyle(card).filter;
                    const prefix = base === 'none' ? '' : base + ' ';
                    card.animate?.([{filter:prefix+'opacity(0.3)'},{filter:prefix+'opacity(1)'}], {
                        duration:450,delay:Math.max(0,Math.min(4,day-1))*45,
                        easing:'ease-out',fill:'backwards'
                    });
                });
            }
        } catch (error) {
            console.error('Kunne ikke bytte klasse:', error);
            classStatus.textContent = 'Kunne ikke bytte timeplan';
            if (classPanel.hidden) alert('Kunne ikke bytte timeplan. Prøv igjen.');
        } finally {
            changingClass = false;
            if (!classPanel.hidden) renderClassChoices();
        }
    });
    window.addEventListener('schedule-ready', refreshTeacherControls);
    window.addEventListener('schedule-view-changed', () => { refreshTeacherControls(); updatePlanButton(); refreshLinkedTeacherName(); });
    refreshTeacherControls();
    updatePlanButton();
    refreshLinkedTeacherName();

    const close = () => {
        hideClassPanel();
        document.body.classList.remove('quick-display-menu-open');
        menu.classList.remove('is-open');
        syncNavPanel();
        trigger.classList.remove('is-open');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-label', 'Åpne hurtigmeny');
        trigger.textContent = '';
    };
    const toggle = () => {
        const opening = !menu.classList.contains('is-open');
        refreshTeacherControls();
        refreshLinkedTeacherName();
        hideClassPanel();
        document.body.classList.toggle('quick-display-menu-open', opening);
        menu.classList.toggle('is-open', opening);
        syncNavPanel();
        trigger.classList.toggle('is-open', opening);
        trigger.setAttribute('aria-expanded', String(opening));
        trigger.setAttribute('aria-label', opening ? 'Lukk hurtigmeny' : 'Åpne hurtigmeny');
        trigger.textContent = '';
    };

    // Velkomstinformasjon ved første menyåpning, lagret på lærerprofilen.
    let welcomeBusy=false;
    let welcomeDoneThisPage=false;
    async function firstMenuWelcome() {
        if(!isTeacher()||welcomeBusy||welcomeDoneThisPage)return;
        const id=localStorage.getItem('teacherId');
        if(!id)return;
        welcomeBusy=true;
        try {
            const record=await getTeacherLink(id);
            if(!record)return;
            if(record.profile?.menyVelkomstVist===true){
                welcomeDoneThisPage=true;
                if(sessionStorage.getItem('teacherLinkChoicePending:'+id)==='1') {
                    sessionStorage.removeItem('teacherLinkChoicePending:'+id);
                    await openTeacherLinkDialog({onSaved:async()=>{await refreshLinkedTeacherName(true);}});
                }
                return;
            }
            if(document.getElementById('teacherMenuWelcome'))return;
            const backdrop=document.createElement('div');
            backdrop.id='teacherMenuWelcome';backdrop.className='modal';
            backdrop.style.cssText='position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.42);padding:14px;box-sizing:border-box';
            const panel=document.createElement('div');
            panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','teacherMenuWelcomeTitle');
            panel.style.cssText='background:#fff;color:#172033;border-radius:15px;padding:20px;width:100%;max-width:390px;box-sizing:border-box;box-shadow:0 15px 40px #0003;font:inherit';
            panel.innerHTML=`<h2 id="teacherMenuWelcomeTitle" style="margin:0 0 10px;font-size:19px">Visste du dette?</h2>
              <p style="margin:0 0 12px">Som lærer kan du:</p>
              <ul style="margin:0 0 14px;padding-left:21px;line-height:1.55">
                <li>Se din egen timeplan under <strong>«Som lærer»</strong>.</li>
                <li><strong>Opprette blokkfag</strong> ved å velge klasse og blokkøkt.</li>
                <li><strong>Registrere prøver</strong> for klassene.</li>
                <li><strong>Gi lekser</strong> som elevene kan se.</li>
<li><strong>Importere fremdriftsplaner</strong> for fagene dine, slik at elevene kan se planlagt faglig arbeid i timeplanen.</li>
              </ul><p style="font-size:12px;color:#64748b;margin:0 0 14px">Du finner funksjonene i menyen.</p>`;
            const footer=document.createElement('div');footer.style.cssText='display:flex;justify-content:flex-end';
            const ok=document.createElement('button');ok.type='button';ok.textContent='Forstått';
            ok.style.cssText='border:0;border-radius:9px;background:#1d4ed8;color:white;padding:9px 16px;font:inherit;cursor:pointer';
            footer.append(ok);panel.append(footer);backdrop.append(panel);document.body.append(backdrop);ok.focus();
            const dismiss=async()=>{
                if(ok.disabled)return;
                ok.disabled=true;
                try {
                    await updateDoc(doc(db,'teachers',id),{menyVelkomstVist:true,menyVelkomstVistDato:serverTimestamp()});
                    welcomeDoneThisPage=true;
                    backdrop.remove();
                    // Menyen er fortsatt åpen. Eventuelt navnevalg kommer etterpå.
                    if(sessionStorage.getItem('teacherLinkChoicePending:'+id)==='1') {
                        sessionStorage.removeItem('teacherLinkChoicePending:'+id);
                        await openTeacherLinkDialog({onSaved:async()=>{await refreshLinkedTeacherName(true);}});
                    }
                } catch(error) {
                    console.error('Kunne ikke lagre velkomstbekreftelse',error);
                    ok.disabled=false;
                    let err=panel.querySelector('.welcome-error');
                    if(!err){err=document.createElement('p');err.className='welcome-error';err.style.color='#b91c1c';footer.before(err);}
                    err.textContent='Kunne ikke lagre bekreftelsen. Prøv igjen.';
                }
            };
            ok.addEventListener('click',dismiss);
        } catch(error) {console.error('Kunne ikke vise lærerintroduksjon',error);}
        finally {welcomeBusy=false;}
    }
    // Capture hindrer app.js sin gamle klikklytter i å åpne modal direkte.
    trigger.addEventListener('click', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        toggle();
        if(menu.classList.contains('is-open'))void firstMenuWelcome();
    }, true);

    planButton.addEventListener('click', () => { close(); openProveplan(); });
    menu.querySelector('#quickMore').addEventListener('click', () => {
        close();
        if (isTeacher()) openAdminPanel();
        else openToolsPanel();
    });
    document.addEventListener('pointerdown', event => {
        if (!trigger.contains(event.target) && !classButton.contains(event.target) && !menu.contains(event.target) && !classPanel.contains(event.target) && !navPanel.contains(event.target)) close();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            if (!classPanel.hidden) hideClassPanel();
            else close();
        }
    });
}

// Litt tydeligere timeplan bak åpen hurtigmeny, uten å endre andre modaler.
const quickDisplayStyle = document.createElement('style');
quickDisplayStyle.textContent = `
  .quick-desktop-week-nav[hidden] { display:none!important; }
  .quick-desktop-week-nav {
    position:fixed; right:8px; top:50%; transform:translateY(-50%);
    z-index:325; width:48px; box-sizing:border-box;
    display:flex; flex-direction:column; align-items:center; gap:7px;
    padding:9px 5px; border-radius:15px;
    background:rgba(235,242,251,.78); border:1px solid rgba(120,145,175,.35);
    box-shadow:0 5px 18px rgba(30,55,85,.11); backdrop-filter:blur(6px);
  }
  .quick-week-arrow {
    width:36px; height:43px; margin:0; padding:0; border-radius:10px;
    border:1px solid #cad7e8; background:rgba(255,255,255,.82);
    color:#365577; font-size:21px; cursor:pointer;
  }
  .quick-week-arrow:hover { background:#fff; color:#153e75; }
  .quick-week-arrow:focus-visible { outline:2px solid #2563eb; outline-offset:2px; }
  .quick-week-counter { display:flex; flex-direction:column; align-items:center; gap:1px; color:#334155; }
  .quick-week-counter span { font-size:9px; font-weight:750; letter-spacing:.8px; }
  .quick-week-counter strong { font-size:25px; line-height:28px; font-variant-numeric:tabular-nums; }
.quick-desktop-week-nav .quick-week-arrow{width:36px!important;height:43px!important;min-width:0!important;min-height:0!important;padding:0!important;border-radius:10px!important;border:1px solid #cad7e8!important;background:#fafcfe!important;color:#25486c!important;font-size:21px!important;box-shadow:none!important;transform:none!important}
.quick-desktop-week-nav .quick-week-arrow:hover{background:#fff!important;color:#153e75!important}
.quick-desktop-week-nav .quick-week-counter{opacity:1!important}
.quick-desktop-week-nav .quick-week-counter.flash{animation:weekCounterPulse .45s ease}
@keyframes weekCounterPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:1;transform:scale(1.1)}}
@media(prefers-reduced-motion:reduce){.quick-desktop-week-nav .quick-week-counter.flash{animation:none}}
  /* Lærermodus: diskret ramme, ikke rød bakgrunn. */
  #menuButton.teacher-mode.menu-button,
  #menuButton.teacher-mode.menu-button.is-open {
    background:transparent!important;color:#253858!important;border:0!important;
  }
  .quick-menu-actions .quick-class-action[hidden] { display:none !important; }
  .quick-class-panel[hidden] { display:none !important; }
  .quick-menu-actions { box-sizing:border-box; }
  .quick-menu-actions .quick-refresh-action {
    flex:0 0 34px; min-width:34px!important; padding:0!important;
    min-height:34px; display:inline-flex; align-items:center; justify-content:center;
    background:transparent!important; border-color:transparent!important; color:#64748b!important;
  }
  .quick-refresh-action svg { flex:none; pointer-events:none; }
  .quick-menu-actions .quick-refresh-action:hover, .quick-menu-actions .quick-refresh-action.is-refreshing { color:#175c40!important; }
  .quick-refresh-action.is-refreshing svg { animation:quickRefreshSpin .18s linear; }
  @keyframes quickRefreshSpin { to { transform:rotate(360deg); } }
  @media(prefers-reduced-motion:reduce) { .quick-refresh-action.is-refreshing svg { animation:none; } }
  .quick-class-panel {
    position:absolute; right:0; top:calc(100% + 7px);
    width:min(296px, calc(100vw - 12px)); box-sizing:border-box;
    padding:3px; border:1px solid #cbd9e9; border-radius:14px;
    background:#f2f6fc; box-shadow:0 12px 32px rgba(15,23,42,.18);
    display:flex; flex-direction:column; gap:2px; color:#334155;
    transform-origin:top right; animation:quickClassSlide .22s cubic-bezier(.22,1,.36,1);
  }
  /* PC: litt romsligere valg. Telefon portrett: panel under hovedmenyknappen. */
  @media (min-width: 651px) and (hover: hover) and (pointer: fine) {
    .quick-class-panel { width:min(360px, calc(100vw - 20px)); }
    .quick-class-section-grid > .quick-class-choice { font-size:10px!important; }
  }
  @media (max-width: 650px) and (orientation: portrait) {
    .quick-class-panel {
      position:fixed!important; right:auto!important;
      width:min(296px, calc(100vw - 12px))!important;
      max-width:calc(100vw - 12px)!important;
      z-index:10000;
    }
  }
  @keyframes quickClassSlide { from { opacity:0; transform:translateY(-8px) scale(.985); } to { opacity:1; transform:translateY(0) scale(1); } }
  .quick-class-heading { display:flex; align-items:center; justify-content:space-between; font-size:13px; }
  .quick-class-collapse { border:0; background:transparent; color:#475569; cursor:pointer; font-size:20px; padding:0 7px; }
  .quick-class-choices { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); grid-auto-rows:min-content; align-content:start; align-items:start; column-gap:2px; row-gap:2px; overflow:visible; padding:0; }
  .quick-class-section { display:flex; flex-direction:column; justify-content:flex-start; align-self:start; gap:2px; min-width:0; }
  .quick-class-section-title { font-size:10px; line-height:12px; font-weight:750; letter-spacing:0; color:#64748b; text-align:center; }
  .quick-class-section-grid { display:flex; flex-direction:column; align-items:stretch; justify-content:flex-start; gap:2px; min-width:0; }
  .quick-class-section-grid > .quick-class-choice {
    box-sizing:border-box!important; display:block!important; width:100%!important;
    height:20px!important; min-height:20px!important; max-height:20px!important;
    margin:0!important; padding:0 1px!important; flex:0 0 20px!important;
    border:1px solid #dbe3ef; border-radius:5px; background:white; color:#334155;
    font-family:inherit; font-size:9px!important; line-height:18px!important;
    letter-spacing:-.15px; white-space:nowrap; font-weight:650;
    text-align:center; cursor:pointer; overflow:hidden; text-overflow:clip;
  }
  .quick-class-choice { min-width:0; }

  .quick-class-choices > .quick-class-choice.is-teacher-choice { grid-column:1 / -1; flex-shrink:0; align-self:stretch; min-height:21px; background:#e6f2ed; border-color:#bad9cb; color:#245b45; font-size:11px; }
  .quick-class-choice:hover { background:#e5efff; }
  .quick-class-choice.is-selected { background:#dceaff; border-color:#6296e4; color:#1d4ed8; }
  .quick-class-choice.is-teacher-choice.is-selected { background:#cbe7d9; border-color:#65ab8a; color:#18583c; }
  .quick-class-choice:focus-visible { outline:2px solid #2563eb; outline-offset:1px; }
  .quick-class-status { font-size:11px; color:#64748b; }
  @media(prefers-reduced-motion:reduce) { .quick-class-panel { animation:none; } }

  .quick-menu-actions {gap:3px!important;padding:4px!important}
  .quick-menu-actions #quickExamPlan,.quick-menu-actions .quick-display-action {padding:6px 7px!important;gap:4px!important;min-height:36px!important;font-size:12px!important;border-radius:10px!important}
  .quick-menu-actions #quickExamPlan{width:64px!important;min-width:64px!important;justify-content:center;background:#eaf1ff!important;color:#1d4ed8!important}
  .quick-menu-actions .quick-display-action {
    background:#eaf1ff!important; color:#1d4ed8!important;
    min-width:75px; justify-content:center;
  }
  .quick-menu-actions #quickClass {background:#eaf1ff!important;color:#1d4ed8!important;border-radius:10px!important;min-height:36px!important;justify-content:center;gap:4px!important;padding:6px 7px!important;}
  .quick-display-icon { font-size:17px; line-height:1; }
  .quick-display-label { font-size:12px; }
  body.quick-display-menu-open::before {
    content:""; position:fixed; inset:0; z-index:317;
    background:rgba(238,244,252,.12); pointer-events:none;
  }
  body.quick-display-menu-open .weeks { filter:none!important; opacity:1!important; }
  @media(max-width:440px) {
    .quick-menu-actions { gap:2px!important; padding:3px!important; }
    .quick-menu-actions .quick-menu-action { padding:6px 5px!important; gap:3px!important; font-size:11px!important; }
    .quick-menu-actions .quick-display-action { min-width:61px; }
    .quick-display-label { font-size:11px; }
  }
`;
document.head.appendChild(quickDisplayStyle);
const iconStyle=document.createElement('style');
iconStyle.textContent=`
html body #menuButton.menu-button{width:44px!important;height:44px!important;background:#f2f2fa!important;border-radius:9px!important;border:0!important;box-shadow:none!important;color:#253858!important;font-size:0!important;user-select:none}
#menuButton::before,#menuButton::after{content:"";position:absolute;left:50%;top:50%;width:22px;height:2px;border-radius:2px;background:currentColor;transition:transform .45s cubic-bezier(.65,0,.25,1);pointer-events:none}
#menuButton::before{transform:translate(-50%,-5px)}#menuButton::after{transform:translate(-50%,3px)}
#menuButton.is-open::before{transform:translate(-50%,-50%) rotate(45deg)}#menuButton.is-open::after{transform:translate(-50%,-50%) rotate(-45deg)}
#quickMore{color:#253858!important;background:transparent!important;box-shadow:none!important;min-width:44px!important;min-height:44px!important;padding:0!important;justify-content:center}
#quickMore.teacher-active{color:#176b59!important}
@media(prefers-reduced-motion:reduce){#menuButton::before,#menuButton::after{transition:none}}
`;document.head.append(iconStyle);

const selectorStyle=document.createElement('style');selectorStyle.textContent=`
#quickClass.teacher-schedule-selector{position:fixed!important;left:auto!important;bottom:auto!important;z-index:310!important;display:flex!important;align-items:center;justify-content:center;gap:4px;width:auto!important;min-width:44px;height:32px!important;padding:0 9px!important;margin:0!important;border:1px solid #cdd2dc!important;border-radius:999px!important;background:linear-gradient(to bottom,#edf0f5 0%,#e1e4ec 12%,#e1e4ec 85%,#d5d9e3 100%)!important;color:#253858!important;font-size:16px!important;font-weight:600;box-shadow:0 3px 0 #aeb5c2,0 5px 5px rgba(37,56,88,.22)!important;white-space:nowrap;cursor:pointer;transition:transform .08s,box-shadow .08s!important}
#quickClass[hidden],body:not([data-schedule-ready="true"]) #quickClass,body.quick-display-menu-open #quickClass,body:has(.register-screen:not([hidden])) #quickClass,body.teacher-schedule-selector-active #privateModeButton{display:none!important}
#quickClassPanel.quick-class-panel{position:fixed!important;right:auto!important;z-index:10000;overflow:auto}
#quickClassPanel .quick-own-choice{flex:1;min-width:0}
#quickClassPanel .quick-own-choice button{width:100%;margin:0!important;background:#e6f2ed!important;color:#245b45!important;border:1px solid #bad9cb!important;padding:4px 8px!important;min-height:22px!important;font-size:12px!important}
#quickClassPanel .quick-own-choice button.is-selected{background:#cbe7d9!important}
#quickClassPanel .quick-class-heading{gap:5px}
@media(orientation:landscape) and (max-height:550px){#quickClass.teacher-schedule-selector{font-size:14px!important;padding:0 7px!important;height:28px!important}}
@media(hover:hover) and (pointer:fine){#quickClass.teacher-schedule-selector:hover:not(:active):not([aria-expanded="true"]){transform:translateY(1.5px)!important;box-shadow:0 1.5px 0 #aeb5c2,0 3px 3px #25385830!important}}
#quickClass.teacher-schedule-selector:active,#quickClass.teacher-schedule-selector[aria-expanded="true"]{transform:translateY(3px)!important;box-shadow:0 1px 1px rgba(37,56,88,.2)!important}
#quickClass.teacher-schedule-selector:focus-visible{outline:2px solid #315b96;outline-offset:3px}
@media(prefers-reduced-motion:reduce){#quickClass.teacher-schedule-selector{transition:none!important}}
`;document.head.append(selectorStyle);
