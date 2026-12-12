import {openStudentPairing,studentDeviceCount,detachCurrentStudentDevice} from "./studentPairing.js";
import {openTeacherLinkDialog} from "./teacherScheduleLink.js";
import {showScheduleView, currentScheduleView} from "./app.js";
import { verifiedIdentity, signOutSecurely } from "./secureAuth.js";
import { openProveplan } from "./proveplan.js";

import { db }
from "./firebase.js";

import {
    doc,
    getDoc,
    setDoc,
    serverTimestamp
}
from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

import {
    isTeacher,
    applyTeacherMode,
    enableAdminMode,
    isAdmin,
    applyAdminMode,
    disableAdminMode,
    giveTeacherName,
    giveTeacherId
}
from "./teacher.js";

import {
    loadClasses
}
from "./classService.js";

import {
    reloadScheduleForClass
}
from "./app.js";

export function renderButton() {

    if (!isAdmin()) {
        return;
    }

    document.body.insertAdjacentHTML(

    "beforeend",

    `
    <button
        id="toolButton"
        class="admin-button">

        Admin - verktøy

    </button>
    `
);

    document
        .getElementById("toolButton")
        ?.addEventListener(
            "click",
            openAdminPanel
        );
}

function refreshAdminMenuVisibility() {
    document.querySelectorAll("[data-admin-menu-only]").forEach(button => {
        button.hidden = !isAdmin();
        button.style.setProperty("display", isAdmin() ? (button.id === "approveTeachers" ? "block" : "") : "none", isAdmin() && button.id !== "approveTeachers" ? "" : "important");
    });
}

window.addEventListener("admin-mode-changed", refreshAdminMenuVisibility);

export function openToolsPanel() {

    /* kan  umulig fungere
    const showRoomsenabled = localStorage.getItem("showNames") === "true";
    const roomsenabled = localStorage.getItem("showRooms") === "true";
    */
    
    if (document.getElementById("toolsModal")) 
    {
        return;
    }

const studentName =
    localStorage.getItem(
        "studentName"
    ) || "";

const classId =
    localStorage.getItem(
        "classId"
    ) || "";
    
    document.body.insertAdjacentHTML(

        "beforeend",

        `
        <div
            class="modal"
            id="toolsModal">

            <div
                class="modal-card">

                <h2>
                    Verktøy - ${studentName} (${classId})
                </h2>

                <button id="toggleTeacherNames" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">
                   Vis/skjul lærer
                </button>
                
                <button id="toggleRooms" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">
                  Vis/skjul rom
                </button>

                <button id="openProveplanTools" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">Prøveplan</button>

                <button id="pairStudentDevice">Koble til en annen enhet</button>
                <button id="studentDeviceCount">Mine tilknyttede enheter</button>
                <button id="installTimeplan">Installer som app</button>
                <button id="logoutUserFromTools">
                    Logg ut
                </button>
                
                <button id="closeToolsAbout">Om...</button>
                <button id="closeTools">    
                    Lukk
                </button>

            </div>

        </div>
        `
    );

    document.getElementById("closeToolsAbout")?.addEventListener("click",()=>{document.getElementById("toolsModal")?.remove();import("./infoModal.js").then(m=>m.openInfoModal());});
const installButton=document.getElementById("installTimeplan");
    if(window.isTimeplanInstalled?.()) installButton?.remove();
    else installButton?.addEventListener("click",()=>window.installTimeplan?.());
    const countButton=document.getElementById("studentDeviceCount");
    if(isTeacher()){countButton?.remove();document.getElementById("pairStudentDevice")?.remove();}
    else if(countButton){
        studentDeviceCount().then(n=>{countButton.textContent="Mine tilknyttede enheter ("+n+")";}).catch(()=>{});
        countButton.onclick=async()=>{try{const n=await studentDeviceCount();alert(n+(n===1?" registrert enhet er":" registrerte enheter er")+" knyttet til elevprofilen. Antallet viser registrerte tilknytninger, ikke aktive nettlesere. QR-koden er personlig.");}catch{alert("Kunne ikke hente antall enheter.");}};
    }
    document.getElementById("pairStudentDevice")?.addEventListener("click",()=>openStudentPairing().catch(()=>alert("Kunne ikke åpne sammenkobling.")));
        document
        .getElementById("openProveplanTools")
        ?.addEventListener("click", openProveplan);

    document
        .getElementById(
            "logoutUserFromTools"
        )
        ?.addEventListener(
            "click",
            logoutUser
        );
    
    document
    .getElementById(
        "toggleTeacherNames"
    )
    ?.addEventListener(
        "click",
        toggleTeacherNames
    );

    document
    .getElementById(
        "toggleRooms"
    )
    ?.addEventListener(
        "click",
        toggleRooms
    );

    document
    .getElementById(
        "closeTools"
    )
    ?.addEventListener(
        "click",
        closeToolsPanel
    );
    
}

async function logoutUser() {
    if (document.querySelector('[data-hds-logout]')) return;
    // Last felles HDS-komponenter ved behov, uten å påvirke oppstarten.
    let ui;
    try {
        const css = document.querySelector('link[data-hds-css]') || (() => {
            const link = document.createElement('link');
            link.rel = 'stylesheet'; link.href = '/hds.css'; link.dataset.hdsCss = 'true';
            document.head.append(link); return link;
        })();
        ui = await import('/hds-ui.js');
        if (!css.sheet) await new Promise((resolve,reject) => {
            const timer = setTimeout(() => reject(new Error('HDS CSS timeout')), 5000);
            css.addEventListener('load',()=>{clearTimeout(timer);resolve()},{once:true});
            css.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('HDS CSS'))},{once:true});
            if(css.sheet){clearTimeout(timer);resolve()}
        });
    } catch(error) {
        console.error('Kunne ikke laste HDS for utlogging',error);
        document.querySelector('link[data-hds-css]')?.remove();
        return;
    }
    if (document.querySelector('[data-hds-logout]')) return;
    const teacher = isTeacher();
    const body = document.createElement('div');
    const paragraph = (text, emphasis=false) => {
        const p = document.createElement('p');
        if(emphasis){const strong=document.createElement('strong');strong.textContent=text;p.append(strong)}
        else p.textContent=text;
        body.append(p);
    };
    if (teacher) {
        paragraph('Lærerlekser, blokkfag og andre lagrede opplysninger blir ikke slettet.');
    } else {
        paragraph('Hvis du har andre enheter knyttet til elevprofilen din, beholder du tilgangen til dine personlige lekser på disse. Du kan koble til denne enheten igjen med QR-kode.');
        paragraph('Hvis dette er din siste tilknyttede enhet, mister du tilgangen til dine personlige lekser.',true);
        paragraph('Registrerer du deg på nytt, opprettes en ny elevprofil, selv om du bruker samme navn.');
    }
    const dialog = ui.modal({title:teacher?'Vil du logge ut som lærer?':'Vil du logge ut?',body,nested:true,actions:[{label:'Logg ut',value:true,primary:true}]});
    dialog.element.dataset.hdsLogout='true';
    // Lokal HDS-prøve: behold standardens eksakte kryssgeometri fra modalClose.js.
    const close = dialog.element.querySelector('.hds-close');
    close.classList.add('unified-close');
    close.style.setProperty('background','#eaf1ff','important');
    close.style.setProperty('color','#1d4ed8','important');
    close.style.setProperty('border-radius','10px','important');
    close.style.setProperty('border','1.5px solid #315b96','important');
    close.style.setProperty('box-shadow','none','important');
    close.style.setProperty('position','absolute','important');
    close.style.setProperty('top','8px','important');
    close.style.setProperty('right','8px','important');
    if (await dialog.result !== true) return;

    // Vis riktig melding mens lærerøkten avsluttes.
    const overlay = document.getElementById("loadingOverlay");
    const loadingText = document.getElementById("loadingText");
    if (loadingText) loadingText.textContent = "Logger ut...";
    if (overlay) {
        overlay.hidden = false;
        overlay.style.display = "";
        overlay.classList.remove("swipe-guide-done");
        overlay.style.opacity = "1";
    }
    disableAdminMode();
    try { if(!isTeacher()) await detachCurrentStudentDevice(); await signOutSecurely(); } catch (error) {
        if (overlay) overlay.hidden = true;
        ui.modal({title:"Kunne ikke logge ut",body:"Prøv igjen.",nested:true,actions:[{label:"Lukk",value:true,primary:true}]});
        return;
    }
    localStorage.clear();
    // Gi nettleseren tid til å vise meldingen før ny innlogging lastes.
    setTimeout(() => location.reload(), 450);
}

export async function openAdminPanel() {

    // Ikke åpne flere modaler samtidig
    if (document.getElementById("adminModal")) {
        return;
    }

    const teacherId = await giveTeacherId();

    console.log("teacherId", teacherId);
    
    const teacher = await giveTeacherName(teacherId);

    console.log("teacher", teacher);


    

    const classId =
    localStorage.getItem(
        "classId"
    ) || "";
    const displayedSchedule = currentScheduleView() === "teacher"
        ? "egen timeplan"
        : classId;
    
    document.body.insertAdjacentHTML(

        "beforeend",

        `
        <div
            class="modal"
            id="adminModal">

            <div
                class="modal-card">

                <h2>
                    Administrasjon - ${teacher}  -  (${displayedSchedule})
                </h2>
                
                ${isTeacher() ? '<button id="openVurderingstrykkAdmin">Vurderingstrykk · 3D</button>' : ""}
                <button id="openProveplanAdmin" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">Prøveplan</button>
                <button id="adminToggleTeacherNames" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">Vis/skjul lærer</button>
                <button id="adminToggleRooms" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">Vis/skjul rom</button>

                <button id="installTimeplanTeacher">Installer som app</button>
                <button id="logoutUser">
                    Logg ut
                </button>

                <button id="changeTeacherScheduleLink">Min tilknytning til timeplanen</button>
                <button id="changeClass" data-admin-menu-only style="display:${isAdmin() ? "" : "none"}">
                    Bytt klasse
                </button>


               
                <button class="admin-only" data-admin-menu-only id="importSchedule" ${isAdmin()?"":"hidden disabled"}>Lag timeplan</button>

                <div style="margin-top:18px;padding-top:10px;border-top:1px solid #cbd5e1;text-align:right;">
                    <button id="adminMode" style="background:transparent;color:#475569;border:1px solid #94a3b8;box-shadow:none;font-size:12px;font-weight:500;padding:5px 10px;min-height:28px;width:auto;margin:0;border-radius:6px;">Admin</button>
                </div>

                <button type="button" id="approveTeachers" data-admin-menu-only ${isAdmin() ? "" : "hidden"} style="display:${isAdmin() ? "block" : "none"} !important;width:100%;min-height:44px;touch-action:manipulation;">Godkjenning av lærere</button>
                <button id="closeAdminAbout">Om...</button>
                <button id="closeAdmin">    
                    Lukk
                </button>
            </div>

        </div>
        `
    );

const teacherInstallButton=document.getElementById("installTimeplanTeacher");
    if(window.isTimeplanInstalled?.()) teacherInstallButton?.remove();
    else teacherInstallButton?.addEventListener("click",()=>window.installTimeplan?.());

    document.getElementById("approveTeachers")?.addEventListener("click",()=>{if(isAdmin()) window.location.assign("/timeplan/admin.html");});
    document.getElementById("closeAdminAbout")?.addEventListener("click",()=>{document.getElementById("adminModal")?.remove();import("./infoModal.js").then(m=>m.openInfoModal());});
    document
    .getElementById(
        "adminMode"
    )
    ?.addEventListener(
        "click",
        adminModeLogin
    );
    
    document.getElementById("changeTeacherScheduleLink")?.addEventListener("click", async () => {
        document.getElementById("adminModal")?.remove();
        try {
            await openTeacherLinkDialog({force:true,onSaved: async status => {
                await showScheduleView(status==="bekreftet"?"teacher":"class",true);
            }});
        } catch(error) {console.error(error);alert("Kunne ikke åpne navnevalg.");}
    });

    document
    .getElementById(
        "changeClass"
    )
    ?.addEventListener(
        "click",
        openChangeClassModal
    );
    
    document.getElementById("openVurderingstrykkAdmin")?.addEventListener("click",()=>import('./vurderingstrykk.js?v=12').then(m=>m.openVurderingstrykk()).catch(e=>alert('Kunne ikke åpne Vurderingstrykk: '+e.message)));
    document
        .getElementById("openProveplanAdmin")
        ?.addEventListener("click", openProveplan);

    document
        .getElementById(
            "logoutUser"
        )
        ?.addEventListener(
            "click",
            logoutUser
        );
    document
        .getElementById("importSchedule")
        ?.addEventListener(
            "click",
            openImportModal
        );


    document
    .getElementById(
        "closeAdmin"
    )
    ?.addEventListener(
        "click",
        closeAdminPanel
    );
    
    document.getElementById("adminToggleTeacherNames")?.addEventListener("click", toggleTeacherNames);
    document.getElementById("adminToggleRooms")?.addEventListener("click", toggleRooms);
    refreshAdminMenuVisibility();
    if (isAdmin()) {
        applyAdminMode();
    }
}

let importOpening=false;
const importPrompt = `Les timeplanbildet.

Returner KUN gyldig JSON.

Format:

{
  "classId": "1STB",
  "lessons": []
}

Regler:

- Returner kun JSON
- Ingen markdown
- classId skal få verdi fra teksten i en liten boks oppe til venstre
- Unntak: Hvis klassenavnet i boksen er BATA eller BATB, skal classId være henholdsvis 1BATA eller 1BATB. Behold alle andre klassenavn uendret.
- Ingen forklaringer
- weekday:
  Mandag=1
  Tirsdag=2
  Onsdag=3
  Torsdag=4
  Fredag=5
- Ett objekt per undervisningsøkt
- lessonId skal være unik
- Ta med subject
-- Hvis tekst inneholder ordet "Blokk", skal subject være "<subject> - Blokk"
-- Hvis det er flere økter på samme tidspunkt skal du kun bruke økten merket med "Blokk", hopp over de andre.
- Ta med teacherName hvis synlig, men hvis det finnes flere lærere skal ikke lærer tas med
- Ta med roomName hvis synlig, men hvis det finnes flere rom i økta skal ikke roomName tas med
- Ta med start og end. Hvis det ikke er mulig å lese start og end, sammenlign med nabodagene og bruk de riktige verdiene.
- Ikke ta med color
- JSON skal kunne leses direkte av JSON.parse()`;
function parseScheduleImport(value) {
    const data=JSON.parse(value);
    if (!data || typeof data.classId !== 'string' || !data.classId.trim() || data.classId.includes('/') || !Array.isArray(data.lessons) || !data.lessons.length) throw Error('Mangler gyldig klassenavn eller undervisningsøkter.');
    if(data.lessons.some(l=>!l || typeof l!=='object' || Array.isArray(l))) throw Error('Ugyldig undervisningsøkt.');
    data.classId=data.classId.trim();
    if(data.classId==='BATA'||data.classId==='BATB') data.classId='1'+data.classId;
    return data;
}
export async function openImportModal() {
    if (!isAdmin() || importOpening || document.getElementById('importModal')) return;
    importOpening=true;
    try {
        if ((await verifiedIdentity())?.role !== 'admin' || !isAdmin()) return;
        if(!document.querySelector('link[href*="/hds.css"]')) {const link=document.createElement('link');link.rel='stylesheet';link.href='/hds.css?v=1.1';document.head.append(link);}
        const ui=await import('/hds-ui.js');
        if(!isAdmin()) return;
        const body=document.createElement('div');
        body.innerHTML=`<div style="display:grid;gap:12px;font-size:14px;line-height:1.45">
        <section><strong>1. Ta skjermbilde</strong><p style="margin:4px 0">Åpne timeplanvisningen for én klasse i InSchool, f.eks. 1STA. Forminsk visningen slik at alle ukens undervisningsøkter kommer med i samme bilde.</p></section>
        <section style="border-top:1px solid #dce5ef;padding-top:10px"><strong>2. Bruk AI</strong><p style="margin:4px 0 8px">Åpne Copilot eller ChatGPT. Lim inn bildet og deretter prompten.</p><button type="button" id="copyPrompt" class="hds-button hds-button--secondary">Kopier prompt</button><span id="copyStatus" role="status" style="margin-left:8px"></span></section>
        <section style="border-top:1px solid #dce5ef;padding-top:10px"><strong>3. Lim inn resultatet</strong><p style="margin:4px 0">Kopier JSON-koden fra AI og lim den inn her.</p><textarea id="scheduleJson" rows="2" aria-label="JSON-kode" placeholder="Lim inn JSON-koden her …" style="box-sizing:border-box;width:100%;resize:vertical;font:13px monospace"></textarea><div style="display:flex;align-items:center;gap:8px;justify-content:space-between"><span id="importStatus" role="status"></span><button type="button" id="expandImport" class="hds-button hds-button--secondary" aria-expanded="false">Utvid</button></div><button type="button" id="saveSchedule" class="hds-button hds-button--primary" style="width:100%;margin-top:8px" disabled>Lag timeplan</button><button type="button" id="anotherSchedule" class="hds-button hds-button--secondary" style="width:100%;margin-top:8px" hidden>Lag en til</button></section></div>`;
        const dlg=ui.modal({title:'Lag timeplan',body,nested:true});
        dlg.element.id='importModal';dlg.element.style.width='min(540px,calc(100% - 24px))';
        const $=id=>body.querySelector('#'+id), field=$('scheduleJson'), save=$('saveSchedule'), status=$('importStatus'), another=$('anotherSchedule');
        let busy=false,done=false;
        const validate=()=>{save.disabled=true;if(busy||done)return;status.textContent='';if(!field.value.trim())return;try{const d=parseScheduleImport(field.value);status.textContent='✓ '+d.classId+' · '+d.lessons.length+' undervisningsøkter';status.style.color='#176a46';save.disabled=!isAdmin();}catch(e){status.textContent='Kontroller JSON-koden.';status.style.color='#b91c1c';}};
        field.addEventListener('input',validate);
        $('expandImport').onclick=()=>{const expanded=field.rows===2;field.rows=expanded?10:2;$('expandImport').textContent=expanded?'Forminsk':'Utvid';$('expandImport').setAttribute('aria-expanded',String(expanded));};
        $('copyPrompt').onclick=async()=>{if(!isAdmin())return;try{await navigator.clipboard.writeText(importPrompt);$('copyPrompt').textContent='✓ Prompt kopiert';$('copyStatus').textContent='Klar for AI';$('copyStatus').style.color='#176a46';}catch(e){$('copyStatus').textContent='Kunne ikke kopiere prompten.';}};
        another.onclick=()=>{done=false;field.disabled=false;field.value='';field.rows=2;$('expandImport').textContent='Utvid';$('expandImport').setAttribute('aria-expanded','false');another.hidden=true;validate();field.focus();};
        save.onclick=async()=>{if(busy||done||!isAdmin())return;busy=true;save.disabled=true;field.disabled=true;try{
            if((await verifiedIdentity())?.role!=='admin'||!isAdmin())throw Error('Krever administratorrettigheter.');
            const data=parseScheduleImport(field.value);
            const existing=await getDoc(doc(db,'schedules',data.classId));
            if(existing.exists() && !await ui.confirmAction({title:'Erstatt timeplan?',body:'Timeplanen for '+data.classId+' finnes allerede. Vil du erstatte den?',label:'Erstatt timeplan',nested:true}))return;
            if(!isAdmin()||(await verifiedIdentity())?.role!=='admin'||!dlg.element.open)throw Error('Importen er avbrutt.');
            const lessons = data.lessons.map(
    lesson => ({
        lessonId: lesson.lessonId || "",
        subject: lesson.subject || "",
        teacherName: lesson.teacherName || "",
        roomName: lesson.roomName || "",
        start: lesson.start || "",
        end: lesson.end || "",
        weekday: lesson.weekday || 1,
        color: lesson.color || "default"
    })
);

await setDoc(
    doc(
        db,
        "schedules",
        data.classId
    ),
    {
        lessons: lessons
    }
);

// ----------------
// Lagre klasse hvis den ikke finnes
// ------------------
await setDoc(
    doc(
        db,
        "classes",
        data.classId
    ),
    {
        name: data.classId
    },
    {
        merge: true
    }
);

        
        

            done=true;status.textContent='✓ Timeplan for '+data.classId+' lagret.';status.style.color='#176a46';another.hidden=false;
        }catch(e){status.textContent=e.message;status.style.color='#b91c1c';}finally{busy=false;field.disabled=done;save.disabled=done||!isAdmin();}};
        const revoke=()=>{if(!isAdmin()&&dlg.element.open)dlg.close();};
        window.addEventListener('admin-mode-changed',revoke);dlg.result.then(()=>window.removeEventListener('admin-mode-changed',revoke));
    }catch(e){alert('Kunne ikke åpne import: '+e.message);}finally{importOpening=false;}
}
export function openImportHelpModal(){return openImportModal();}

function toggleTeacherNames() {

    const newValue = localStorage.getItem("showTeacherNames") !== "true";

    localStorage.setItem("showTeacherNames",newValue.toString());

    document.querySelectorAll(".teacher").forEach(el =>  el.classList.toggle("teacherInvisible",!newValue));
}

function toggleRooms() {


    const newValue = localStorage.getItem("showRooms") !== "true";

    localStorage.setItem("showRooms",newValue.toString());

    document.querySelectorAll(".room").forEach(el =>  el.classList.toggle("roomInvisible",!newValue));

}

function closeToolsPanel() {

    document
        .getElementById(
            "toolsModal"
        )
        ?.remove();

}

function closeAdminPanel() {

    document
        .getElementById(
            "adminModal"
        )
        ?.remove();

}


function closeImportPanel() {

    document
        .getElementById(
            "importModal"
        )
        ?.remove();

}

function closeImportHelpPanel() {

    document
        .getElementById(
            "importHelpModal"
        )
        ?.remove();

}


async function openChangeClassModal() {

    if (
        document.getElementById(
            "changeClassModal"
        )
    ) {
        return;
    }

    document.body.insertAdjacentHTML(
        "beforeend",
        `
        <div
            class="modal"
            id="changeClassModal">

            <div
                class="modal-card">

                <h2>
                    Velg klasse
                </h2>

                <select
                    id="teacherClassSelect"
                    style="width:100%">
                </select>

                <br><br>

                <button
                    id="saveClassChange">

                    Bytt klasse

                </button>

                <button
                    id="closeClassChange">

                    Lukk

                </button>

            </div>

        </div>
        `
    );

    const select =
        document.getElementById(
            "teacherClassSelect"
        );

    const classes =
        await loadClasses();

    classes.forEach(
        item => {

            const option =
                document.createElement(
                    "option"
                );

            option.value =
                item.id;

            option.textContent =
                item.name;

            select.appendChild(
                option
            );
        }
    );

    select.value =
        localStorage.getItem(
            "classId"
        ) || "";

    document
        .getElementById(
            "saveClassChange"
        )
        ?.addEventListener(
            "click",
            saveClassChange
        );

    document
        .getElementById(
            "closeClassChange"
        )
        ?.addEventListener(
            "click",
            closeChangeClassModal
        );
}

async function saveClassChange() {

    const classId =
        document.getElementById(
            "teacherClassSelect"
        ).value;

    if (!classId) {
        return;
    }

    closeChangeClassModal();
    closeAdminPanel();

    await reloadScheduleForClass(
        classId
    );
}

function closeChangeClassModal() {

    document
        .getElementById(
            "changeClassModal"
        )
        ?.remove();
}


async function adminModeLogin() {
    if (isAdmin()) {
        disableAdminMode();
        return;
    }

    const button = document.getElementById("adminMode");
    if (button) button.disabled = true;
    try {
        const identity = await verifiedIdentity();
        if (identity?.role === "admin") enableAdminMode();
        else alert("Administratormodus krever en godkjent administratorkonto.");
    } catch (error) {
        alert("Kunne ikke kontrollere administratorrettigheter.");
    } finally {
        if (button) button.disabled = false;
    }
}

function openProgressImportHelp() {
    if (document.getElementById("progressImportHelpDialog")) return;
    const trigger = document.getElementById("progressImportHelp");
    const dialog = document.createElement("dialog");
    dialog.id = "progressImportHelpDialog";
    dialog.setAttribute("aria-labelledby", "progressImportHelpTitle");
    dialog.style.cssText = "box-sizing:border-box;width:min(560px,calc(100% - 24px));max-height:85dvh;overflow:auto;border:1px solid #cbd5e1;border-radius:14px;padding:18px;background:#fff;color:#17243b;font-size:14px;line-height:1.5";
    dialog.innerHTML = `
        <h2 id="progressImportHelpTitle" style="font-size:20px;margin:0 0 12px">Import av fremdriftsplan</h2>
        <p>Importer en eksisterende tabell fra OneNote, Word eller Excel.</p>
        <h3 style="font-size:16px">1. Aktiver import</h3>
        <p>Velg importmodus i verktøymenyen:</p>
        <ul><li><b>Standard:</b> Enkle tabeller med én kolonne per undervisningsdag.</li>
        <li><b>Avansert:</b> Flere overskriftsrader, sammenslåtte celler og flere kolonner per økt.</li></ul>
        <p>Valget lagres automatisk på denne enheten.</p>
        <h3 style="font-size:16px">2. Kopier fremdriftsplanen</h3>
        <p>Åpne planen i OneNote. Marker hele tabellen, inkludert overskrifter og ukenumre. Kopier med Ctrl + C (Cmd + C på Mac).</p>
        <h3 style="font-size:16px">3. Importer</h3>
        <p>Åpne en undervisningstime og velg import av fremdriftsplan. Lim inn tabellen med Ctrl + V (Cmd + V på Mac). Trykk «Forhåndsvis».</p>
        <p>Ved avansert import: Kontroller antall overskriftsrader og hvilke kolonner som tilhører hver undervisningsdag. Trykk «Forhåndsvis» på nytt. Kontroller resultatet før du godkjenner importen.</p>
        <h3 style="font-size:16px">4. Se fremdriftsplanen</h3>
        <p>Lærere og elever kan se planen for den enkelte timen eller velge «Se hele planen» for kommende uker.</p>
        <h3 style="font-size:16px">Nyttig å vite</h3>
        <ul><li>Fremdriftsplanen er uavhengig av vanlige lekser.</li><li>Du kan redigere planen og angre en import.</li><li>Endringer i OneNote overføres ikke automatisk.</li><li>Ingen ekstra Microsoft-innlogging eller nettleserutvidelse er nødvendig.</li></ul>
        <button type="button" id="closeProgressImportHelp" style="padding:8px 16px">Lukk</button>
    `;
    document.body.append(dialog);
    dialog.addEventListener("close", () => { dialog.remove(); trigger?.focus(); }, {once:true});
    dialog.querySelector("#closeProgressImportHelp").addEventListener("click", () => dialog.close());
    dialog.showModal();
}
