import {resolveStudentId,redeemStudentPairing} from "./studentPairing.js";
import { waitForTeacherApproval } from "./pendingTeacher.js";
import { verifiedIdentity, signInStudent, signOutSecurely } from "./secureAuth.js";
import { refreshPlanIcons } from "./progressPlanViewer.js?v=20261209-depth";
import {getTeacherLink,openTeacherLinkDialog} from "./teacherScheduleLink.js";
import {loadTeacherSchedule, invalidateTeacherScheduleCache} from "./teacherSchedule.js";
import {
    loadStudentsBlockCourseMap
}
from "./studentBlockCourseService.js";




import { db }
from "./firebase.js";

import {
    loadAllTeacherHomework
}
from "./teacherHomeworkService.js";

import {
    loadTentamens
}
from "./tentamenService.js";

import {
    doc,
    getDoc,
    setDoc,
    serverTimestamp
}
from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

import {
    loadAllHomework,
    loadAllExamFlags,
    loadAllBlockExams
}
from "./homeworkService.js";

/*
import {
    renderTeacherButton
}
from "./teacherPanel.js";
*/

import {
    isTeacher,
    removeTeacherMode,
    initializeTeacherMode,
    applyTeacherMode
}
from "./teacher.js";

import {
    openToolsPanel,
    openAdminPanel
}
from "./teacherPanel.js";

import {
    generateWeeks
}
from "./weekBuilder.js";

import {
    getCurrentSchoolPosition
}
from "./calendar.js";


import {
    hasStudent
}
from "./student.js";

import { studentExists } from "./studentService.js";

import {
    showRegister
}
from "./register.js?v=20261211-login3";

import {
    loadSchedule
}
from "./scheduleService.js";

import {
    initializeRenderHolidays,
    renderSchedule,
    renderHomework,
    updateHomeworkCard
}
from "./render.js";

// Observational startup telemetry; never required for application logic.
// Local startup measurements, no profile data.
const startupRun={started:Date.now(),steps:[],version:new URLSearchParams(location.search).get("longpoll")==="1"?"20261212-F-longpoll":"20261212-single-module-diag4"};
function saveStartupRun(){try{let h=JSON.parse(localStorage.getItem("timeplanStartupRunsV2")||"[]");if(!Array.isArray(h))h=[];h=h.filter(x=>x.started!==startupRun.started);h.push(startupRun);localStorage.setItem("timeplanStartupRunsV2",JSON.stringify(h.slice(-20)));}catch(_){}}
// Best-effort anonymous diagnostics, isolated from timeplan data.
const diagnosticEndpoint="https://th60-f50e3-default-rtdb.europe-west1.firebasedatabase.app/timeplanStartupDiagnostics/v1/";
const diagnosticPlatform=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)?"iOS":/Android/.test(navigator.userAgent)?"Android":"PC/annet";
startupRun.platform=diagnosticPlatform;
startupRun.mode=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true?"app":"nettleser";
startupRun.id=crypto.randomUUID();
let startupDiagnosticQueue=Promise.resolve();
function sendStartupDiagnostic(run){
    if(!run.id||!run.platform)return;
    const steps=run.steps.map(({name,start,state,ms})=>({name,start,state,...(Number.isFinite(ms)?{ms}:{})}));
    const payload={started:run.started,platform:run.platform,mode:run.mode,version:run.version||"legacy",steps,readyMs:run.readyMs??null,completed:run.readyMs!=null};
    const send=()=>fetch(diagnosticEndpoint+run.id+".json",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),credentials:"omit",keepalive:true}).catch(()=>{});
    if(run.id===startupRun.id){startupDiagnosticQueue=startupDiagnosticQueue.then(send,send);}else{send();}
}
function sendPreviousStartupDiagnostics(){try{const runs=JSON.parse(localStorage.getItem("timeplanStartupRunsV2")||"[]");for(const run of runs.slice(-5)){if(run.id!==startupRun.id&&run.version===startupRun.version&&(run.readyMs==null||run.readyMs>=5000))sendStartupDiagnostic(run);}}catch(_){}}
setTimeout(sendPreviousStartupDiagnostics,0);
setTimeout(()=>{if(startupRun.readyMs==null)sendStartupDiagnostic(startupRun);},5000);
setTimeout(()=>{if(startupRun.readyMs==null)sendStartupDiagnostic(startupRun);},15000);
async function measureStartup(name,fn){if(startupRun.readyMs!=null)return fn();const step={name,start:Math.round(performance.now()),state:"venter"};startupRun.steps.push(step);saveStartupRun();try{const result=await fn();step.state="ok";return result;}catch(e){step.state="feil";step.code=String(e.code||"error");throw e;}finally{step.ms=Math.round(performance.now()-step.start);if(startupRun.readyMs==null)saveStartupRun();}}
function startupMark(name){try{window.timeplanStartupMark?.(name)}catch(_){}}
let currentWeek = 0;
let currentDay = 0;

let startX = 0;
let startY = 0;

let overviewMode = false;
let sharedMaps = null;
let viewRequest = 0;

// Lagrede lekser oppdaterer bare berørte timekort, uten ny Firestore-lesing.
window.addEventListener("schedule:homework-saved", event => {
    if (!sharedMaps) return;
    const change = event.detail || {};
    if (change.kind === "student") {
        sharedMaps[0][`${change.lessonId}_${change.week}`] = {
            text: change.text || "", exam: !!change.exam
        };
    } else if (change.kind === "teacher") {
        const key = change.blockCourseId
            ? `block_${change.blockCourseId}_${change.week}_${change.weekday}_${change.startTime}`
            : `${change.classId}_${change.lessonId}_${change.week}`;
        sharedMaps[1][key] = {text:change.text || ""};
    } else return;
    updateHomeworkCard(change, sharedMaps[2]);
});


// Oppdater prøvemarkeringene etter vellykket lagring, uten å hente prøvene på nytt.
// Bevarer den eksisterende elevkontrollen og resten av oppstartslogikken.
let examRedrawPending = false;
window.addEventListener("schedule:exam-data-changed", (event) => {
    if (!sharedMaps) return;
    const change = event.detail || {};

    if (change.type === "exam") {
        const key = `${change.className}_${change.lessonId}_${change.week}`;
        if (change.exam) {
            sharedMaps[2][key] = {
                exam: true,
                teacher: !!change.teacher,
                subject: change.subject || ""
            };
        } else {
            delete sharedMaps[2][key];
        }
    } else if (change.type === "block-added" && change.exam) {
        if (!sharedMaps[3].some(item => item.id === change.exam.id)) {
            sharedMaps[3].push(change.exam);
        }
    } else if (change.type === "block-deleted") {
        const index = sharedMaps[3].findIndex(item => item.id === change.id);
        if (index !== -1) sharedMaps[3].splice(index, 1);
    } else {
        return;
    }

    if (examRedrawPending) return;
    examRedrawPending = true;
    queueMicrotask(async () => {
        examRedrawPending = false;
        try {
            await showScheduleView(currentScheduleView());
            render();
        } catch (error) {
            console.error("Kunne ikke oppdatere prøvemarkeringene", error);
        }
    });
});

export function currentScheduleView(){return isTeacher() ? (localStorage.getItem("scheduleView") || "class") : "class";}
function signalScheduleReady(){if(startupRun.readyMs==null){startupRun.readyMs=Math.round(performance.now());saveStartupRun();const snapshot=JSON.parse(JSON.stringify(startupRun));setTimeout(()=>sendStartupDiagnostic(snapshot),0);}startupMark('ready');document.body.dataset.scheduleReady="true";window.dispatchEvent(new Event("schedule-ready"));}
export async function showScheduleView(view,force=false){
 const request=++viewRequest;
 if (!isTeacher()) view="class";
 if(view==="teacher") {
   const id=localStorage.getItem("teacherId");
   if (!id) {view="class";}
   else {
     if(force) invalidateTeacherScheduleCache();
     const record=await getTeacherLink(id);
     if(record?.link?.status!=="bekreftet") {view="class";}
     else {
     const data=await loadTeacherSchedule(id,force);
     startupMark('schedule');
     if(request!==viewRequest)return;
     localStorage.setItem("scheduleView","teacher");
     renderSchedule({className:"",lessons:data.lessons},...sharedMaps,{teacherView:true});
     applyTeacherMode();
     signalScheduleReady();window.dispatchEvent(new Event("schedule-view-changed"));
     return data;
     }
   }
 }
 const classId=localStorage.getItem("classId")||"1STA";
 const schedule=await measureStartup('loadSchedule',()=>loadSchedule(classId));
 startupMark('schedule');
 if(request!==viewRequest)return;
 schedule.className=classId;
 localStorage.setItem("scheduleView","class");
 renderSchedule(schedule,...sharedMaps);
 if(isTeacher())applyTeacherMode();
 signalScheduleReady();window.dispatchEvent(new Event("schedule-view-changed"));
}


// Restore identity before any Firestore reads or privileged UI.
startupMark('modules');
let identity = await verifiedIdentity();
if (identity?.role === "unassigned") {
    localStorage.removeItem("teacherId");
    localStorage.removeItem("userType");
    identity = await waitForTeacherApproval(identity.uid);
}
if (identity && !["student", "teacher", "admin"].includes(identity.role)) {
    await signOutSecurely();
    identity = null;
}
if (identity && ["teacher", "admin"].includes(identity.role) && !identity.teacherId) {
    await signOutSecurely();
    identity = null;
}
if (!identity) identity = await signInStudent();
startupMark('identity');
if (identity.role === "student") {
    if ((matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) && document.cookie.split("; ").includes("timeplan_install_trial=1")) {
        try {
            await (await import("./installTransfer.js?v=trial1")).redeemInstallTransfer();
        } catch(error) {
            console.error("Installasjonsoverføring mislyktes",error);
            const overlay=document.getElementById("loadingOverlay");
            if(overlay){overlay.hidden=true;overlay.style.display="none";}
            const dialog=document.createElement("dialog");
            dialog.innerHTML="<h2>Elevprofilen ble ikke overført</h2><p>Ikke registrer deg på nytt. Fjern den nye appen fra Hjem-skjermen og prøv igjen fra Safari.</p>";
            document.body.append(dialog);dialog.addEventListener("cancel",e=>e.preventDefault());dialog.showModal();
            throw error;
        }
    }
    await redeemStudentPairing();
    const profileId = await resolveStudentId();
    startupMark('device');
    localStorage.removeItem("teacherId");
    localStorage.setItem("userType", "student");
    if (localStorage.getItem("studentId") !== profileId) {
        localStorage.removeItem("studentId");
        localStorage.removeItem("studentName");
        localStorage.removeItem("classId");
        localStorage.removeItem("lessonIds");
    }
    const profile = await getDoc(doc(db, "students", profileId));
    startupMark('profile');
    if (profile.exists()) {
        localStorage.setItem("studentId", profileId);
        localStorage.setItem("studentName", profile.data().name);
        localStorage.setItem("classId", profile.data().classId);
        localStorage.setItem("lessonIds", JSON.stringify(profile.data().selectedBlockCourses || []));
    }
} else {
    localStorage.setItem("userType", "teacher");
    localStorage.setItem("teacherId", identity.teacherId);
    localStorage.removeItem("studentId");
    localStorage.removeItem("studentName");
    localStorage.removeItem("lessonIds");
}
startupMark('profileDone');
initializeTeacherMode();
await measureStartup("initializeRenderHolidays",()=>initializeRenderHolidays());
startupMark('holidays');

const [tentamens, blockExams] = await Promise.all([
    measureStartup("loadTentamens",()=>loadTentamens()),
    measureStartup("loadAllBlockExams",()=>loadAllBlockExams())
]);

startupMark('assessments');
console.log("Block exams fra Firestore:", blockExams);

const todayPosition =
    getCurrentSchoolPosition();

console.log(
    "School position",
    todayPosition
);

generateWeeks(
    todayPosition.week
);

startupMark('weeks');
currentWeek =
    todayPosition.week - 1;

console.log(
    "Genererte uker:",
    document.querySelectorAll(".week").length
);

const weeks =
    document.querySelectorAll(".week");

const dots =
    document.querySelectorAll(".dot");

currentDay =
    todayPosition.day;

function updateDots(){

    dots.forEach(
        x=>x.classList.remove(
            "active"
        )
    );

    dots[currentDay]
        ?.classList.add(
            "active"
        );
}

    console.log("før render");


function render(){
    weeks.forEach(
        (week,index)=>{

        week.classList.remove(
            "active",
            "overview",
            "preview-next",
            "preview-prev"
        );

        if(
            index===currentWeek
        ){
            week.classList.add(
                "active"
            );
        }

        const days =
            week.querySelector(
                ".days"
            );

        if(
            window.innerWidth >
            window.innerHeight
        ){

            days.style.transform =
                "none";

        }else{

            days.style.transform =
                `translateX(-${currentDay * 100}vw)`;
        }
    });

    updateDots();
    refreshPlanIcons();

}

function nextDay(){
    if(currentDay < 4){
        currentDay++;
        render();
    }
}

function previousDay(){
    if(currentDay > 0){
        currentDay--;
        render();
    }
}

// Uke- og dagsnavigasjon med responsiv draeffekt.
let weekTransitionBusy = false;
let swipeAllowed = false;
let swipeAxis = null;
let swipeOffset = 0;
let startTime = 0;
const WEEK_DURATION = 300;

function canNavigateFrom(target) {
    return target instanceof Element && !target.closest('.modal, .proveplan-overlay, .register-screen, button, input, textarea, select, [contenteditable="true"]');
}

function landscape() {
    return window.matchMedia('(orientation: landscape)').matches;
}

function activeDays() {
    return weeks[currentWeek]?.querySelector('.days');
}

function baseDayTransform() {
    return landscape() ? 'none' : `translateX(-${currentDay * 100}vw)`;
}

function dragDayTransform(dx) {
    return landscape()
        ? `translate3d(${dx}px,0,0)`
        : `translate3d(calc(-${currentDay * 100}vw + ${dx}px),0,0)`;
}

function clearSwipePreview() {
    const active = weeks[currentWeek];
    if (active) {
        active.style.transform = '';
        active.style.transition = '';
    }
    const days = activeDays();
    if (days) {
        days.style.transition = '';
        days.style.removeProperty('transform');
        days.style.transform = baseDayTransform();
    }
    swipeOffset = 0;
    swipeAxis = null;
}

function weekBadge(week) {
    const badge = document.createElement('div');
    badge.className = 'week-transition-number';
    badge.textContent = week.dataset.week || '';
    badge.setAttribute('aria-hidden', 'true');
    week.appendChild(badge);
    return badge;
}

function changeWeek(direction, initialOffset = 0) {
    if (weekTransitionBusy || !weeks.length) return;
    const previousIndex = currentWeek;
    const nextIndex = (currentWeek + direction + weeks.length) % weeks.length;
    if (nextIndex === previousIndex) { clearSwipePreview(); return; }
    const oldWeek = weeks[previousIndex];
    const newWeek = weeks[nextIndex];
    weekTransitionBusy = true;

    // Behold draposisjonen frem til animasjonen starter, så det ikke oppstår et rykk.
    const from = initialOffset || 0;
    oldWeek.style.transition = 'none';
    oldWeek.style.transform = `translate3d(0,${from}px,0)`;
    currentWeek = nextIndex;
    render();
    newWeek.classList.add('week-card-entering');
    oldWeek.classList.add('week-card-exiting');
    const oldNumber = weekBadge(oldWeek);
    const newNumber = weekBadge(newWeek);

    const cleanup = () => {
        oldWeek.style.transform = '';
        oldWeek.style.transition = '';
        oldWeek.classList.remove('week-card-exiting');
        newWeek.classList.remove('week-card-entering');
        oldNumber.remove();
        newNumber.remove();
        weekTransitionBusy = false;
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !newWeek.animate) {
        cleanup();
        return;
    }
    const up = direction > 0;
    const distance = Math.max(110, window.innerHeight * .23);
    const oldEnd = up ? -distance : distance;
    const newStart = up ? distance : -distance;
    const duration = Math.max(230, WEEK_DURATION - Math.min(90, Math.abs(from) * .5));
    const timing = {duration, easing:'cubic-bezier(.22,1,.36,1)', fill:'forwards'};
    const oldAnimation = oldWeek.animate([
        {transform:`translate3d(0,${from}px,0)`, opacity:1},
        {transform:`translate3d(0,${oldEnd}px,0) scale(.985)`, opacity:.15}
    ], timing);
    const newAnimation = newWeek.animate([
        {transform:`translate3d(0,${newStart}px,0) scale(.985)`, opacity:.65},
        {transform:'translate3d(0,0,0) scale(1)', opacity:1}
    ], timing);
    const numberOldAnimation = oldNumber.animate([{opacity:0.8, transform:'translate(-50%,-42%) scale(.85)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}], {duration:duration*.4,fill:'forwards'});

    const numberNewAnimation = newNumber.animate([
    {
        opacity: 1,
        transform: 'translate(-50%,-42%) scale(1.12)',
        offset: 0
    },
    {
        opacity: 1,
        transform: 'translate(-50%,-50%) scale(1)',
        offset: 0.75
    },
    {
        opacity: 0,
        transform: 'translate(-50%,-55%) scale(.95)',
        offset: 1
    }
], timing);
    
    newAnimation.finished.then(() => {
        oldAnimation.cancel(); newAnimation.cancel();
        numberOldAnimation.cancel(); numberNewAnimation.cancel();
        cleanup();
    }).catch(cleanup);
}

// Museklikk fra PC-panelet: bytt uke uten overgangskort eller flytende ukenummer.
export function navigateWeekFromPanel(direction) {
    if (weekTransitionBusy || !weeks.length || !Number.isFinite(direction)) return false;
    const nextIndex = (currentWeek + (direction > 0 ? 1 : -1) + weeks.length) % weeks.length;
    if (nextIndex === currentWeek) return false;
    clearSwipePreview();
    currentWeek = nextIndex;
    render();
    document.dispatchEvent(new CustomEvent('schedule:week-changed', {
        detail: { week: weeks[currentWeek]?.dataset.week || '' }
    }));
    return true;
}

export function getPrivateSchoolPosition(){return {week:Number(weeks[currentWeek]?.dataset.week),day:currentDay};}

export function selectPrivateReturn(weekNumber, dayIndex) {
    const index = Array.from(weeks).findIndex(w => Number(w.dataset.week) === Number(weekNumber));
    if(index < 0 || !Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 4) return false;
    clearSwipePreview();
    swipeAllowed=false;
    currentWeek=index;currentDay=dayIndex;
    if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
    for(const week of weeks){
        const days=week.querySelector('.days');
        if(!days)continue;
        days.style.removeProperty('transform');
        days.style.transition='none';
        days.getAnimations().forEach(animation=>animation.cancel());
    }
    render();
    for(const week of weeks){const days=week.querySelector('.days');if(days){void days.offsetWidth;days.style.removeProperty('transition');}}
    for(const el of [document.scrollingElement,document.body,document.querySelector('.weeks'),...weeks,...Array.from(weeks,w=>w.querySelector('.days'))])if(el)el.scrollLeft=0;
    document.dispatchEvent(new CustomEvent('schedule:week-changed',{detail:{week:weeks[currentWeek]?.dataset.week||''}}));
    return true;
}

export function getDisplayedWeekNumber() {
    return weeks[currentWeek]?.dataset.week || '';
}

function nextWeek() { changeWeek(1); }
function previousWeek() { changeWeek(-1); }
function showWeekOverview() {}
function hideWeekOverview() { clearSwipePreview(); }

function snapBack(axis, offset) {
    const active = weeks[currentWeek];
    const days = activeDays();
    if (axis === 'y' && active) {
        active.style.transition = 'transform 180ms cubic-bezier(.22,1,.36,1)';
        active.style.transform = 'translate3d(0,0,0)';
        setTimeout(() => { if (!weekTransitionBusy) { active.style.transition=''; active.style.transform=''; } }, 190);
    } else if (axis === 'x' && days) {
        days.style.transition = 'transform 180ms cubic-bezier(.22,1,.36,1)';
        days.style.removeProperty('transform');
        days.style.setProperty('transform', baseDayTransform(), 'important');
        setTimeout(() => { days.style.transition=''; }, 190);
    }
}

document.addEventListener('touchstart', e => {
    if (!e.touches.length) return;
    swipeAllowed = !weekTransitionBusy && canNavigateFrom(e.target);
    swipeAxis = null;
    swipeOffset = 0;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    startTime = performance.now();
}, {passive:true});

document.addEventListener('touchmove', e => {
    if (!swipeAllowed || !e.touches.length) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (!swipeAxis && Math.max(Math.abs(dx),Math.abs(dy)) > 10) {
        swipeAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : Math.abs(dy) > Math.abs(dx) * 1.15 ? 'y' : null;
    }
    if (swipeAxis === 'y') {
        const active = weeks[currentWeek];
        if (!active) return;
        swipeOffset = Math.max(-80, Math.min(80, dy * .23));
        active.style.transition = 'none';
        active.style.transform = `translate3d(0,${swipeOffset}px,0)`;
    } else if (swipeAxis === 'x') {
        const days = activeDays();
        if (!days) return;
        swipeOffset = Math.max(-70, Math.min(70, dx * .23));
        days.style.transition = 'none';
        days.style.setProperty('transform', dragDayTransform(swipeOffset), 'important');
    }
}, {passive:true});

document.addEventListener('touchend', e => {
    if (!swipeAllowed || !e.changedTouches.length) return;
    swipeAllowed = false;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    const elapsed = Math.max(1, performance.now() - startTime);
    if (swipeAxis === 'x') {
        const offset = swipeOffset;
        const shouldSwitch = Math.abs(dx) > 50 || (Math.abs(dx) > 28 && elapsed < 230);
        if (shouldSwitch && ((dx < 0 && currentDay < 4) || (dx > 0 && currentDay > 0))) {
            const days = activeDays();
            if (days) { days.style.transition = 'transform 240ms cubic-bezier(.22,1,.36,1)'; }
            if (dx < 0) nextDay(); else previousDay();
            setTimeout(() => { if (days) days.style.transition = ''; }, 260);
        } else snapBack('x',offset);
    } else if (swipeAxis === 'y') {
        const offset = swipeOffset;
        const shouldSwitch = Math.abs(dy) > 110 || (Math.abs(dy) > 65 && elapsed < 260);
        if (shouldSwitch) changeWeek(dy < 0 ? 1 : -1, offset);
        else snapBack('y',offset);
    } else {
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
            if (dx < 0) nextDay(); else previousDay();
        } else if (Math.abs(dy) > 110) changeWeek(dy < 0 ? 1 : -1);
    }
    swipeAxis = null;
    swipeOffset = 0;
}, {passive:true});

document.addEventListener('touchcancel', () => {
    swipeAllowed = false;
    snapBack(swipeAxis, swipeOffset);
    swipeAxis = null;
    swipeOffset = 0;
}, {passive:true});

document.addEventListener(

    "keydown",

    e => {

        if (!canNavigateFrom(e.target)) return;

        if (e.key === "ArrowDown") {

            e.preventDefault();
            nextWeek();

        }

        else if (
            e.key === "ArrowUp"
        ) {

            e.preventDefault();
            previousWeek();

        }

    }

);

window.addEventListener(
    "resize",
    render
);

async function init(){

    const userType = localStorage.getItem("userType");
    const studentId = localStorage.getItem("studentId");
   
    if (userType === "teacher") {
        // Kontroller lagret lærer ved oppstart. En slettet lærerprofil skal
        // ikke kunne gi en aktiv lærermodus med manglende lærernavn.
        const teacherId = String(localStorage.getItem("teacherId") || '').trim().toLowerCase();
        if (teacherId) localStorage.setItem("teacherId", teacherId);
        let teacherRecord = null;
        try {
            if (teacherId) teacherRecord = await getTeacherLink(teacherId);
        } catch (error) {
            // Nettverks-/rettighetsfeil er ikke bevis for at læreren er slettet.
            console.error("Kunne ikke kontrollere lærerregistreringen", error);
            alert("Kunne ikke kontrollere lærerregistreringen. Sjekk internettforbindelsen og prøv igjen.");
            return;
        }
        if (!teacherRecord) {
            localStorage.removeItem("teacherId");
            localStorage.removeItem("userType");
            localStorage.removeItem("scheduleView");
            if (teacherId) sessionStorage.removeItem("teacherLinkChoicePending:" + teacherId);
            removeTeacherMode();
            alert("Lærerregistreringen din finnes ikke lenger. Logg inn som lærer på nytt.");
            await signOutSecurely();
            await showRegister();
            return;
        }
        // Bruk sist valgte klasse; 1STA kun ved første lærerinnlogging.
        if (!localStorage.getItem("classId")) {
            localStorage.setItem("classId", "1STA");
        }
        initializeTeacherMode();
    }
    else if (!hasStudent() || !studentId) {
        // En ufullstendig lokal elevregistrering behandles som førstegangsbruk.
        localStorage.removeItem("studentId");
        localStorage.removeItem("studentName");
        localStorage.removeItem("classId");
        localStorage.removeItem("userType");
        await showRegister();
        return;
    }
    else {
        // Sjekk eksisterende elev én gang ved oppstart, ikke ved hver lagring.
        // Ved nettverksfeil må vi aldri tolke eleven som slettet.
        let exists;
        try {
            exists = await studentExists(studentId);
        } catch (error) {
            console.error("Kunne ikke kontrollere elevregistreringen", error);
            alert("Kunne ikke kontrollere elevregistreringen. Sjekk internettforbindelsen og prøv igjen.");
            return;
        }
        if (!exists) {
            localStorage.removeItem("studentId");
            localStorage.removeItem("studentName");
            localStorage.removeItem("classId");
            localStorage.removeItem("userType");
            alert("Elevregistreringen din er ikke lenger aktiv. Registrer deg på nytt for å bruke timeplanen.");
            await showRegister();
            return;
        }
    }

   
const classId =
    localStorage.getItem(
        "classId"
    );

startupMark('registration');
const [homeworkMap,teacherHomeworkMap,examMap,studentBlockCourseMap] = await Promise.all([
 measureStartup("loadAllHomework",()=>loadAllHomework()),measureStartup("loadAllTeacherHomework",()=>loadAllTeacherHomework()),measureStartup("loadAllExamFlags",()=>loadAllExamFlags()),measureStartup("loadStudentsBlockCourseMap",()=>loadStudentsBlockCourseMap())
]);
startupMark('extras');
sharedMaps=[homeworkMap,teacherHomeworkMap,examMap,blockExams,tentamens,studentBlockCourseMap];
try {
  // Vis klassetimeplanen først, uansett om navnekoblingen mangler.
  await showScheduleView(currentScheduleView());
} catch(error){
  console.error('Lærervisning kunne ikke lastes',error);
  try { await showScheduleView('class'); } catch(fallbackError) { console.error('Kunne ikke laste klassetimeplan',fallbackError); }
}
// Navnevalget må ikke bli hoppet over fordi timeplanvisningen feiler.
if(isTeacher()) {
  try {
    const id=localStorage.getItem('teacherId');
    const record=await getTeacherLink(id);
    if(record&&!record.link?.status) {
      await openTeacherLinkDialog({onSaved: async status => {
        invalidateTeacherScheduleCache();
        if(status === 'bekreftet') {
          try { await showScheduleView('teacher',true); }
          catch(error) { console.error('Kunne ikke vise lærertimeplan',error); }
        }
      }});
    }
  } catch(error) {
    console.error('Kunne ikke åpne lærernavndialogen',error);
  }
}

    render();

    var newValue = localStorage.getItem("showRooms") !== "false";
    document.querySelectorAll(".room").forEach(el =>  el.classList.toggle("roomInvisible",!newValue));

    newValue = localStorage.getItem("showTeacherNames") !== "false";
    document.querySelectorAll(".teacher").forEach(el =>  el.classList.toggle("roomInvisible",!newValue));
}

export async function reloadScheduleForClass(classId) {
 localStorage.setItem("classId",classId);
 if(!sharedMaps)return;
 await showScheduleView("class");
}


init();

document
    .getElementById("menuButton")
    ?.addEventListener(

        "click",

        () => {

            if (isTeacher()) {

                openAdminPanel();

            } else {

                openToolsPanel();

            }

        }

    );