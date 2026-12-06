import { loadOneNoteLink, saveOneNoteLink, validateOneNoteUrl } from "./lessonProgressPlanService.js";
import { attachPlanToModal } from "./progressPlanViewer.js";
import { db } from "./firebase.js";
import { doc, getDoc, runTransaction } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";

import {
    loadStudentsBlockCourseByLesson
}
from "./studentBlockCourseService.js";

import {
   loadSchedule
}
from "./scheduleService.js";

import {
    saveBlockCourse,
    loadBlockCourseByLesson,
    loadBlockCoursesForStudentsByLesson,
    loadBlockCoursesByGradeAndTeacher,
    updateBlockCourse,
    deleteBlockCourse,
    loadBlockCoursesForSession
}
from "./blockCourseService.js";

import {
    saveTeacherHomework,
    loadTeacherHomework
}
from "./teacherHomeworkService.js";

import { openProgressPlanImport } from "./progressPlanImport.js";
import { clearBlockCourseHomework, blockCourseSessionsChanged } from "./progressPlanService.js";

import {
    saveTentamen,
    loadTentamens,
    deleteTentamen
}
from "./tentamenService.js";

import {
    saveHomework,
    loadHomework,
    saveExamFlag,
    loadExamFlag,
    saveBlockExam,
    loadBlockExams,
    deleteBlockExam
}
from "./homeworkService.js";

import {
    saveDayHoliday,
    saveWeekHoliday,
    removeDayHoliday,
    removeWeekHoliday,
    hasDayHoliday,
    hasWeekHoliday
}
from "./holidayService.js";

import {
    isTeacher,
    isAdmin,
    giveTeacherName,
    giveTeacherId
}
from "./teacher.js";

// Enkel sperre for elevers oppretting og sletting av prøver.
// Dette er en UI-sperre, ikke sikker autentisering (Firestore-reglene er åpne).
async function bekreftProveTilgang({subject,teacher,week,weekday,block=false,course=null,canChoose=false,remove=false,onChoose=null}={}) {
    if (isTeacher()) return true;
    if(document.getElementById("examConfirmDialog")) return false;
    const dialog=document.createElement("dialog");
    dialog.id="examConfirmDialog";
    dialog.setAttribute("aria-labelledby","examConfirmHeading");
    dialog.style.cssText="position:fixed;inset:0;margin:auto;width:min(92vw,460px);max-height:90dvh;overflow:auto;box-sizing:border-box;border:0;border-radius:16px;padding:48px 20px 20px;background:#fff;color:#334155;box-shadow:0 12px 40px #0003";
    const style=document.createElement("style");style.textContent="#examConfirmDialog::backdrop{background:transparent}";
    dialog.append(style);
    const close=document.createElement("button");close.type="button";close.className="unified-close unified-corner";close.setAttribute("aria-label","Avbryt");close.style.cssText="position:absolute;top:4px;right:4px;width:44px;height:44px;min-width:44px;padding:0;margin:0;background:transparent;color:#334155;box-shadow:none;border:0";close.innerHTML='<svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4L18 18M18 4L4 18"/></svg>';dialog.append(close);
    const heading=document.createElement("h3");heading.id="examConfirmHeading";heading.style.margin="0 0 14px";heading.textContent="Vil du endre prøveplanen til "+(course?.subject||subject||"blokkfaget")+"?";dialog.append(heading);
    const p=t=>{const el=document.createElement("p");el.textContent=t;dialog.append(el)};
    const choose=block&&!course&&canChoose&&!remove&&onChoose;
    if(choose){p("Du har ikke valgt fag i denne blokken. Sjekk først om faget ditt finnes blant blokkfagene.");p("Hvis du ikke finner faget ditt, kan du likevel registrere prøven.");}
    else if(block&&!course&&!remove)p("Det er foreløpig ikke registrert noen fag i denne blokken. Du kan likevel registrere en prøve.");
    else if(block&&!course)p("Prøven er registrert uten tilknytning til et bestemt blokkfag.");
    else p("Endringen blir synlig for de andre elevene i "+(block?"blokkfaget.":"klassen."));
    const teacherName=String(course?.teacherName||(!block?teacher:"")||"").trim();
    if(teacherName&&!/^(ukjent|lærer|teacher|blokk|[-–])$/i.test(teacherName)){
        const now=new Date(),today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
        const dates=[-1,0,1].map(offset=>{const d=new Date(Date.UTC(now.getFullYear()+offset,0,4));d.setUTCDate(d.getUTCDate()-(d.getUTCDay()||7)+1+(Number(week)-1)*7+Number(weekday)-1);return d;}).sort((a,b)=>Math.abs(a-today)-Math.abs(b-today));
        const date=new Intl.DateTimeFormat("nb-NO",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}).format(dates[0]);
        p("Si ifra til "+teacherName+" at du har "+(remove?"fjernet prøvemarkeringen for ":"markert for prøve ")+date+".");
    }
    const actions=document.createElement("div");actions.style.cssText="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:16px";dialog.append(actions);
    return new Promise(resolve=>{
        let result=false;
        const finish=value=>{result=value;dialog.close()};
        const button=(label,primary,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.style.cssText="margin:0;padding:10px 14px;border-radius:9px;box-shadow:none;"+(primary?"background:#2563eb;color:white;":"background:white;color:#334155;border:1px solid #cbd5e1;");b.onclick=fn;actions.append(b)};
        close.onclick=()=>finish(false);
        button(choose?"Registrer likevel":"Avbryt",false,()=>finish(!!choose));
        button(choose?"Velg fag":remove?"Fjern prøve":"Registrer prøve",true,()=>finish(choose?"choose":true));
        dialog.addEventListener("close",()=>{dialog.remove();resolve(result==="choose"?false:result);if(result==="choose")onChoose();},{once:true});
        document.body.append(dialog);dialog.showModal();
    });
}

export async function openHomeworkModal(
    lessonId,
    week,
    weekday,
    subject,
    roomName,
    startTime,
    sourceClassId = null,
    sourceBlockCourseId = null,
    lessonTeacherName = ""
) {

   

   
    if (document.getElementById("homeworkModal")) {
        return;
    }

    // Vis vinduet straks; behold samme ID for å hindre dobbeltåpning.
    const loadingModal = document.createElement("div");
    loadingModal.id = "homeworkModal";
    loadingModal.className = "modal";
    loadingModal.innerHTML = `<div class="modal-card" role="status" aria-live="polite">
        <h2>Lekser og prøver</h2>
        <p style="opacity:.7">Henter opplysninger …</p>
        <button type="button" id="closeHomeworkLoading">Lukk</button>
    </div>`;
    document.body.appendChild(loadingModal);
    let cancelled = false;
    loadingModal.querySelector("#closeHomeworkLoading").addEventListener("click", () => {
        cancelled = true;
        loadingModal.remove();
    });
    // Gi nettleseren anledning til å tegne vinduet før datahenting.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (cancelled) return;
    try {

    const classId = sourceClassId || localStorage.getItem("classId") || "";

   const grade =
    classId.includes("1") ? "VG1" :
    classId.includes("2") ? "VG2" :
    classId.includes("3") ? "VG3" :
    classId.includes("4") ? "VG4" :
    null;
   
    var teacherMode = isTeacher();


    const isBlockSubject = subject?.toUpperCase().includes("BLOKK");
    const isBlockRoom = roomName?.toUpperCase().includes("BLOKK");

    const canCreateBlockCourse =
    teacherMode &&  (isBlockSubject ||  isBlockRoom);

   // Start uavhengige oppslag samtidig. Ingen ekstra Firestore-lesinger.
   const availableCoursesPromise = !teacherMode && (isBlockSubject || isBlockRoom)
       ? loadBlockCoursesForSession(grade, weekday, startTime)
       : Promise.resolve([]);
   const teacherIdentityPromise = teacherMode
       ? giveTeacherId().then(async id => ({ id, name: await giveTeacherName(id) }))
       : Promise.resolve({ id: undefined, name: false });
   const dayHolidayPromise = hasDayHoliday(week, weekday);
   const weekHolidayPromise = hasWeekHoliday(week);
   const homeworkPromise = loadHomework(lessonId, week);
   const examPromise = loadExamFlag(classId, lessonId, week);
   const studentBlockPromise = !teacherMode
       ? loadStudentsBlockCourseByLesson(lessonId, weekday, startTime)
       : Promise.resolve(null);

   const [availableBlockCourses, identity, dayHolidayEnabled, weekHolidayEnabled,
          homeworkData, examInfo, savedBlockCourse] = await Promise.all([
       availableCoursesPromise, teacherIdentityPromise, dayHolidayPromise,
       weekHolidayPromise, homeworkPromise, examPromise, studentBlockPromise
   ]);
   if (cancelled) return;
   const teacherId = identity.id;
   const teacher = identity.name;
   const currentText = homeworkData.text;
   let existingBlockCourse = null;
   const teachersBlockCourses = teacherId
       ? await loadBlockCoursesForSession(grade, weekday, startTime, teacherId)
       : [];
   if (cancelled) return;
    // Lærerens blokkort har allerede en entydig blokkfag-ID.
    // Bruk den, ikke et indirekte oppslag som kan treffe feil klasse/trinn.
    let blockCourse = null;
    if (teacherMode && sourceBlockCourseId) {
        blockCourse = teachersBlockCourses.find(course => course.id === sourceBlockCourseId) ?? null;
        if (!blockCourse) {
            const blockSnap = await getDoc(doc(db, "blockCourses", sourceBlockCourseId));
            if (cancelled) return;
            if (blockSnap.exists() && blockSnap.data().teacherId === teacherId) {
                blockCourse = { id: blockSnap.id, ...blockSnap.data() };
            }
        }
        if (!blockCourse) {
            alert("Fant ikke blokkfaget for denne lærerøkten. Leksene er ikke endret.");
            document.getElementById("homeworkModal")?.remove();
            return;
        }
    } else {
        blockCourse = teachersBlockCourses[0] ?? null;
    }
    // Overskrift for lærerens lekse: vanlig fag eller blokkfag.
    const blockGrade = String(blockCourse?.grade || grade || "").toUpperCase();
    const teacherHomeworkHeading = (isBlockSubject || isBlockRoom || blockCourse)
        ? `${blockCourse?.subject?.trim() || "Blokkfag"} (${blockGrade})`
        : `${subject || "Fag"} (${classId})`;
    const safeTeacherHomeworkHeading = teacherHomeworkHeading
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");


   if (canCreateBlockCourse) {
        existingBlockCourse =  blockCourse;
    }
    
    const teacherHomeworkData = await loadTeacherHomework(
        classId,
        lessonId,
        week,
        teacherId,
        (teacherMode ? blockCourse?.id : savedBlockCourse?.id) ?? null,
        weekday,
        startTime
    );

    if (cancelled) return;
    const teacherHomeworkText = teacherHomeworkData.text || "";
    
    console.log("teacherHomeworkText råverdi",JSON.stringify(teacherHomeworkText));
    
    const blockSession = !!(isBlockSubject || isBlockRoom || sourceBlockCourseId);
    const examCourse = teacherMode ? blockCourse : savedBlockCourse;
    const teacherBlockMissing = teacherMode && blockSession && !blockCourse?.id;
    const yellowHomeworkLabel = String(blockSession && examCourse?.subject ? examCourse.subject : classId)
        .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");

    const scopedExams = blockSession ? (await loadBlockExams(week, weekday, startTime, classId)).filter(e => (e.blockCourseId || null) === (examCourse?.id || null)) : [];
    let examEnabled = blockSession ? scopedExams.length > 0 : examInfo.exam;

//feilsøking 12.11.2026
    console.table(
    availableBlockCourses.map(course => ({
        id: course.id,
        subject: course.subject,
        teacherName: course.teacherName,
        selected: savedBlockCourse?.id === course.id
    }))
);

    
const blockCourseHtml = (!teacherMode && availableBlockCourses.length > 0)
    ?
    `
    <label>Fag</label>

    <select id="blockCourseSelect"
            style="width:100%; margin-bottom:10px;">

        <option value="" ${!savedBlockCourse ? "selected" : ""}>
            Ingen
        </option>

        ${availableBlockCourses.map(course =>
            `<option value="${course.id}"
                ${savedBlockCourse?.id === course.id ? "selected" : ""}>
                ${course.subject}
                (${course.teacherName})
            </option>`
        ).join("")}

    </select>
    `
    :
    "";
  
    if (cancelled) return;
    loadingModal.remove();
    document.body.insertAdjacentHTML(

        "beforeend",

        `
        <div
            class="modal"
            id="homeworkModal">

            <div
                class="modal-card">

                <h2>
                    ${isAdmin()
                        ? `Fridager, prøver og EFP`
                        : "Lekser og prøve for dette fag"}
                </h2>

                ${
    true
    ?
    `
    ${
        teacherHomeworkText && !teacherBlockMissing
        ?
        `
        <div
            class="teacher-homework-card">

            <div
                class="teacher-homework-title">

                📚 Lekse til i dag (${yellowHomeworkLabel})

            </div>

            <div
                class="teacher-homework-text" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height: min(35vh, 240px);overflow-y:auto;">${formatTeacherHomework(teacherHomeworkText.trim())}</div>

        </div>

        
        `
        :
        ""
    }

${!teacherMode ? `${blockCourseHtml}

    <div
        class="student-homework-title">

        📝 Mine notater

    </div>

    <textarea
        id="homeworkText"
        rows="8"
        style="width:100%;"></textarea><p style="font-size:12px;color:#64748b;margin:4px 0">Leksa lagres automatisk når du lukker vinduet.</p>` : ""}
    `
    :
    ""
}
${
    teacherMode && !teacherBlockMissing
    ?
    `
    <h3>
        📚 ${safeTeacherHomeworkHeading}
    </h3>

    <textarea
        id="teacherHomeworkText"
        rows="5"
        style="width:100%;">
</textarea>
    
    <button
        id="saveTeacherHomework">

        Lagre lærerlekse

    </button>
    <button id="editOneNoteLink" type="button">Fremdriftsplan</button>
${
    canCreateBlockCourse
    ?
    `
    

    <button
        id="createBlockCourse">

        ${
    existingBlockCourse
    ?
    "Rediger blokkfag"
    :
    "Etabler fag i denne blokka"
}

    </button>

    <hr>
    `
    :
    ""
}
    <hr>
    `
    :
    ""
}
                

                ${teacherBlockMissing ? '<button id="createBlockCourse">Etabler fag i denne blokka</button>' : `
                

                <button
                    id="toggleExam"
                    style="
                        background:${examEnabled ? "#ff0000" : ""};
                        color:${examEnabled ? "#ffffff" : ""};
                    ">

                    Prøve denne timen

                </button>` }

                ${
                    isAdmin()
                    ?
                    `
                    <button
                        id="leggInnFridag"
                        style="
                            background:${dayHolidayEnabled ? "#ff0000" : ""};
                            color:${dayHolidayEnabled ? "#ffffff" : ""};
                        ">

                        For skolen:
                        Gjør denne dagen undervisningsfri

                    </button>

                    <button
                        id="leggInnFriuke"
                            style="
                            background:${weekHolidayEnabled ? "#ff0000" : ""};
                            color:${weekHolidayEnabled ? "#ffffff" : ""};
                        ">

                        For skolen:
                        Gjør hele uken til friuke

                    </button>
                    <button
                        id="manageTentamens">

                        For skolen: EFP
                    </button>
                    `
                    :
                    ""
                }

                <button
                    id="closeHomework">

                    Lukk

                </button>

            </div>

        </div>
        `
    );

    
    if (!teacherMode && teacherHomeworkText) window.dispatchEvent(new CustomEvent("teacher-homework:read", {detail:{classId,lessonId,week,weekday,startTime,text:teacherHomeworkText}}));
    if (!teacherBlockMissing) attachPlanToModal(document.getElementById("homeworkModal"), {classId,subject,lessonId,week:Number(week),weekday:Number(weekday),startTime,blockCourseId:(teacherMode ? blockCourse?.id : savedBlockCourse?.id) || null}, teacherHomeworkText);

    const blockCourseSelect = document.getElementById("blockCourseSelect");
    if (blockCourseSelect) {
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.dataset.blockCoursePicker = "true";
        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.style.cssText = "width:100%;min-height:44px;margin:0 0 10px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;color:#334155;box-shadow:none;text-align:left;display:flex;align-items:center;justify-content:space-between;gap:8px";
        const title = document.createElement("span");
        const arrow = document.createElement("span"); arrow.textContent = "⌄"; arrow.setAttribute("aria-hidden","true");
        const sync = () => { const course=availableBlockCourses.find(c=>c.id===blockCourseSelect.value); title.textContent=course?course.subject+(course.teacherName?" ("+course.teacherName+")":""):"Ingen – velg fag"; trigger.disabled=blockCourseSelect.disabled; };
        trigger.append(title,arrow); blockCourseSelect.hidden=true; blockCourseSelect.style.display="none"; blockCourseSelect.after(trigger); sync();
        new MutationObserver(sync).observe(blockCourseSelect,{attributes:true,attributeFilter:["disabled"]});
        trigger.onclick=()=>{
            if(document.getElementById("studentCoursePicker"))return;
            const dialog=document.createElement("dialog");dialog.id="studentCoursePicker";dialog.setAttribute("aria-labelledby","studentCoursePickerTitle");
            dialog.style.cssText="position:fixed;inset:0;margin:auto;width:min(92vw,440px);max-height:calc(100dvh - 24px);box-sizing:border-box;border:0;border-radius:16px;padding:16px;background:#fff;color:#334155;box-shadow:0 18px 60px #0004;overflow:hidden";
            dialog.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px"><h2 id="studentCoursePickerTitle" style="margin:0;font-size:19px">Velg fag</h2><button type="button" aria-label="Lukk" style="width:36px;height:36px;min-width:36px;margin:0;padding:0;background:transparent;color:#334155;box-shadow:none;font-size:25px">×</button></div><div style="font-size:13px;color:#64748b;margin-bottom:10px">Velg faget du har i denne blokken.</div><div data-course-list style="overflow:auto;max-height:min(65dvh,520px);overscroll-behavior:contain;display:grid;gap:5px"></div>';
            const list=dialog.querySelector("[data-course-list]");
            const add=(id,subject,teacher)=>{
                const button=document.createElement("button");button.type="button";const selected=id===blockCourseSelect.value;button.setAttribute("aria-pressed",String(selected));button.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;height:auto;min-height:44px;margin:0;padding:8px 11px;text-align:left;border:1px solid "+(selected?"#175c40":"#e2e8f0")+";border-radius:9px;background:"+(selected?"#e8f3ed":"#f8fafc")+";color:#334155;box-shadow:none;white-space:normal";
                const words=document.createElement("span");const name=document.createElement("strong");name.style.cssText="display:block;font-size:15px";name.textContent=subject;words.append(name);if(teacher){const sub=document.createElement("small");sub.style.cssText="display:block;font-size:12px;color:#64748b";sub.textContent=teacher;words.append(sub)}button.append(words);if(selected){const check=document.createElement("span");check.textContent="✓";check.style.color="#175c40";button.append(check)}
                button.onclick=()=>{dialog.close();if(id===blockCourseSelect.value)return;blockCourseSelect.value=id;sync();blockCourseSelect.dispatchEvent(new Event("change",{bubbles:true}));};list.append(button);
            };
            add("","Ingen","Ikke velg fag i denne blokken");
            [...availableBlockCourses].sort((a,b)=>String(a.subject).localeCompare(String(b.subject),"nb",{numeric:true})).forEach(c=>add(c.id,c.subject,c.teacherName));
            dialog.querySelector("button").onclick=()=>dialog.close();dialog.addEventListener("close",()=>{dialog.remove();trigger.focus()},{once:true});document.body.append(dialog);dialog.showModal();
        };
    }
    blockCourseSelect?.addEventListener("change", async () => {
        const studentId = localStorage.getItem("studentId");
        const selectedId = blockCourseSelect.value;
        if (!studentId) { alert("Fant ikke elevprofilen. Logg inn på nytt."); return; }
        blockCourseSelect.disabled = true;
        try {
            const ref = doc(db, "students", studentId);
            await runTransaction(db, async tx => {
                const snap = await tx.get(ref);
                if (!snap.exists()) throw new Error("Elevprofilen finnes ikke.");
                const availableIds = new Set(availableBlockCourses.map(course => course.id));
                const ids = (snap.data().selectedBlockCourses || []).filter(id => !availableIds.has(id));
                if (selectedId && availableIds.has(selectedId)) ids.push(selectedId);
                tx.update(ref, {selectedBlockCourses: ids});
            });
            location.reload();
        } catch (error) {
            console.error("Kunne ikke lagre blokkfag", error);
            alert("Kunne ikke lagre fagvalget: " + error.message);
            blockCourseSelect.value = savedBlockCourse?.id || "";
            blockCourseSelect.disabled = false;
        }
    });

    document.getElementById("manageTentamens")?.addEventListener("click", async () => {
            await openTentamenModal(
                week,
                weekday
            );

        }
    );
    
let dayHolidayState =  dayHolidayEnabled;

document
    .getElementById(
        "leggInnFridag"
    )
    ?.addEventListener(
        "click",
        async () => {

            const button =

                document.getElementById(
                    "leggInnFridag"
                );

            if (
                dayHolidayState
            ) {

                await removeDayHoliday(
                    week,
                    weekday
                );

                dayHolidayState =
                    false;

            } else {

                await saveDayHoliday(
                    week,
                    weekday
                );

                dayHolidayState =
                    true;
            }

            button.style.background =

                dayHolidayState
                    ? "#ff0000"
                    : "";

            button.style.color =

                dayHolidayState
                    ? "#ffffff"
                    : "";

        }
    );
    
  let weekHolidayState =
    weekHolidayEnabled;

document
    .getElementById(
        "leggInnFriuke"
    )
    ?.addEventListener(
        "click",
        async () => {

            const button =

                document.getElementById(
                    "leggInnFriuke"
                );

            if (
                weekHolidayState
            ) {

                await removeWeekHoliday(
                    week
                );

                weekHolidayState =
                    false;

            } else {

                await saveWeekHoliday(
                    week
                );

                weekHolidayState =
                    true;
            }

            button.style.background =

                weekHolidayState
                    ? "#ff0000"
                    : "";

            button.style.color =

                weekHolidayState
                    ? "#ffffff"
                    : "";

        }
    );

    document.getElementById("editOneNoteLink")?.addEventListener("click", async () => {
        if(document.getElementById("oneNoteEditor")) return;
        const scope = {classId, subject, blockCourseId:blockCourse?.id || null};
        const dialog=document.createElement("dialog");
        dialog.id="oneNoteEditor";
        dialog.style.cssText="position:fixed;inset:0;margin:auto;width:min(94vw,520px);max-height:90vh;overflow:auto;box-sizing:border-box;border:1px solid #dbe4f0;border-radius:18px;padding:16px;background:#f9fbff;color:#17243b;box-shadow:0 18px 55px #1e325533";
        dialog.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h2 style="margin:0">Fremdriftsplan</h2><button type="button" data-close aria-label="Lukk" style="margin:0;padding:4px 10px">✕</button></div><p>Har du laget en fremdriftsplan for faget i OneNote? Legg inn lenken her, slik at elevene enkelt kan åpne planen fra timeplanen sin.</p><label for="oneNoteUrl">OneNote-lenke</label><input id="oneNoteUrl" type="url" placeholder="https://…" style="width:100%;box-sizing:border-box"><p role="status" style="margin:4px 0"></p><div style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" data-test>Test lenke</button><button type="button" data-save>Lagre lenke</button><button type="button" data-remove>Fjern lenke</button></div><p style="font-size:12px;color:#64748b">Husk at elevene må ha tilgang til planen i OneNote.</p><section data-extra hidden><hr><h3>Importer fremdriftsplan</h3><p>Du kan også importere en fremdriftsplan fra Word, Excel eller tekst. Da vises planlagt undervisning direkte i elevenes timeplan.</p><div style="display:flex;gap:12px;flex-wrap:wrap"><label><input type="radio" name="planImportChoice" value="standard" checked> Standard</label><label><input type="radio" name="planImportChoice" value="advanced"> Avansert</label></div><p style="font-size:12px">Standard passer enkle tabeller. Avansert passer flere overskriftsrader og kolonner per økt. Kopier tabellen og lim den inn i importvinduet.</p><button type="button" data-import>Importer fremdriftsplan</button><p style="font-size:12px;color:#64748b">En importert plan oppdateres ikke automatisk når du endrer originaldokumentet.</p></section><div style="text-align:right"><button type="button" data-more aria-expanded="false" style="background:transparent;color:#475569;border:0;box-shadow:none;margin:0;padding:4px 8px">… mer ⌄</button></div>';
        const extra=dialog.querySelector("[data-extra]"), more=dialog.querySelector("[data-more]");
        more.onclick=()=>{extra.hidden=!extra.hidden;more.setAttribute("aria-expanded",String(!extra.hidden));more.textContent=extra.hidden?"… mer ⌄":"… mindre ⌃";};
        dialog.querySelector("[data-import]").onclick=()=>{
            const advanced=dialog.querySelector('input[name="planImportChoice"]:checked').value==="advanced";
            dialog.close();
            openProgressPlanImport({teacherId,classId,subject,blockCourse,advanced});
        };
        document.body.append(dialog);
        dialog.addEventListener("close",()=>dialog.remove());
        const input=dialog.querySelector("#oneNoteUrl"),status=dialog.querySelector('[role="status"]');
        const save=dialog.querySelector("[data-save]"),remove=dialog.querySelector("[data-remove]"),test=dialog.querySelector("[data-test]");
        const busy=value=>{input.disabled=save.disabled=remove.disabled=test.disabled=value;};
        dialog.querySelector("[data-close]").onclick=()=>dialog.close();
        dialog.showModal();busy(true);
        try {input.value=await loadOneNoteLink(scope);busy(false);}
        catch(error){status.textContent="Kunne ikke hente lenken: "+error.message;return;}
        test.onclick=()=>{try{window.open(validateOneNoteUrl(input.value),"_blank","noopener,noreferrer");}catch(error){status.textContent=error.message;}};
        async function store(value){
            busy(true);
            try{await saveOneNoteLink(scope,teacherId,value);input.value=value;status.textContent=value?"Lenken er lagret.":"Lenken er fjernet.";}
            catch(error){status.textContent=error.message;}
            finally{busy(false);}
        }
        save.onclick=()=>store(input.value.trim());
        remove.onclick=()=>{if(confirm("Fjerne OneNote-lenken?"))store("");};
    });

    const homeworkModal = document.getElementById("homeworkModal");
    const studentField = homeworkModal.querySelector("#homeworkText");
    const teacherField = homeworkModal.querySelector("#teacherHomeworkText");
    if (studentField) studentField.value = currentText || "";
    if (teacherField) teacherField.value = teacherHomeworkText || "";
    const field = teacherMode ? teacherField : studentField;
    const original = field?.value.trim() || "";
    let saving = false;
    async function saveAndClose() {
        if (saving) return;
        if (!field || field.value.trim() === original) { homeworkModal.remove(); return; }
        saving = true;
        const controls = [...homeworkModal.querySelectorAll("button,textarea,select")].filter(el => !el.disabled);
        controls.forEach(el => el.disabled = true);
        try {
            const text = field.value.trim();
            if (teacherMode) {
                if ((sourceBlockCourseId || isBlockSubject || isBlockRoom) && !blockCourse?.id) throw new Error("Blokkfaget ble ikke funnet.");
                await saveTeacherHomework(classId, lessonId, week, text, teacherId, blockCourse?.id ?? null, weekday, startTime);
            } else {
                await saveHomework(lessonId, week, text, homeworkData.exam);
            }
            homeworkModal.remove();
        } catch (error) {
            console.error("Kunne ikke lagre lekse", error);
            alert("Kunne ikke lagre leksa. Prøv igjen.");
        } finally {
            saving = false;
            controls.forEach(el => el.disabled = false);
        }
    }
    homeworkModal.querySelector("#saveTeacherHomework")?.addEventListener("click", saveAndClose);

    document
.getElementById(
    "createBlockCourse"
)
?.addEventListener(
    "click",
    async () => {
        
        // Les dataene på nytt, i tilfelle bruker har vært inne og endret, og så går tilbake før homework-modalen forlates.
        const courses = await loadBlockCoursesForSession(grade, weekday, startTime, teacherId);

        existingBlockCourse = courses[0] ?? null;


        
       const orientation = window.matchMedia("(orientation: landscape)");
       if (orientation.matches) {
           await openBlockCourseModal(lessonId, existingBlockCourse, classId);
       } else {
           if(document.getElementById("blockCourseRotatePrompt")) return;
           const parent=document.getElementById("homeworkModal");
           const prompt=document.createElement("dialog");
           prompt.id="blockCourseRotatePrompt";
           prompt.setAttribute("aria-label","Snu telefonen!");
           prompt.style.cssText="position:fixed;inset:0;margin:auto;border:0;border-radius:16px;padding:48px 28px 28px;background:#f1f5f9;color:#172b44;text-align:center;box-shadow:0 12px 40px #0003;max-width:90vw";
           prompt.innerHTML='<style>#blockCourseRotatePrompt::backdrop{background:transparent}</style><button type="button" aria-label="Lukk" class="unified-close unified-corner" style="position:absolute;right:4px;top:4px;width:44px;height:44px;min-width:44px;padding:0;margin:0;background:transparent;color:#172b44;box-shadow:none;border:0"><svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4L18 18M18 4L4 18"/></svg></button><strong style="font-size:22px">Snu telefonen!</strong>';
           let proceed=false;
           const rotate=()=>{if(orientation.matches&&prompt.open){proceed=true;prompt.close()}};
           prompt.querySelector("button").onclick=()=>prompt.close();
           prompt.addEventListener("close",()=>{
               orientation.removeEventListener("change",rotate);
               prompt.remove();
               if(proceed&&parent?.isConnected)void openBlockCourseModal(lessonId,existingBlockCourse,classId);
           },{once:true});
           document.body.append(prompt);
           prompt.showModal();
           orientation.addEventListener("change",rotate);
           rotate();
       }
    }
);
    
    document
        .getElementById(
            "toggleExam"
        )
        ?.addEventListener(
            "click",
            async () => {
                if (blockSession && teacherMode && !examCourse) {
                    const notice = document.createElement("div");
                    notice.className = "modal";
                    notice.innerHTML = '<div class="modal-card"><h3>Blokkfag mangler</h3><p>Du må etablere blokkfag først før du kan registrere en prøve i denne timen.</p><button>OK</button></div>';
                    document.body.append(notice);
                    notice.querySelector("button").onclick = () => notice.remove();
                    return;
                }
                if (!await bekreftProveTilgang({subject:blockSession?(isBlockSubject?subject:roomName):subject,teacher:lessonTeacherName,week,weekday,block:blockSession,course:examCourse,canChoose:availableBlockCourses.length>0,remove:!!examEnabled&&(!blockSession||!!examCourse),onChoose:()=>document.querySelector("#homeworkModal [data-block-course-picker]")?.click()})) return;
                if (blockSession && !teacherMode && !examCourse) {
                    const title = await openBlockExamModal(week, weekday, startTime, classId, isBlockSubject?subject:roomName);
                    if (title !== null) await saveBlockExam(lessonId, week, weekday, title, startTime, classId, null);
                    document.getElementById('homeworkModal')?.remove();
                    return;
                }
                const newState = !examEnabled;
                const toggle = document.getElementById("toggleExam");
                toggle.disabled = true;
                let success = false;
                try {
                    if (blockSession) {
                        const current = (await loadBlockExams(week, weekday, startTime, classId)).filter(e => (e.blockCourseId || null) === (examCourse?.id || null));
                        if (newState) {
                            success = current.length > 0 || await saveBlockExam(lessonId, week, weekday, examCourse?.subject || "Blokkprøve", startTime, classId, examCourse?.id || null);
                        } else {
                            if (!teacherMode && current.some(e => e.teacher)) {
                                alert("Du kan ikke fjerne en prøve registrert av lærer.");
                                return;
                            }
                            for (const exam of current) await deleteBlockExam(exam.id);
                            success = true;
                        }
                    } else success = await saveExamFlag(lessonId, week, newState, subject, classId);
                } catch(error) {
                    alert("Kunne ikke endre prøven: " + error.message);
                } finally { toggle.disabled = false; }

                if (!success) {
                    return;
                }

                examEnabled =
                    newState;

                const button =
                    document.getElementById(
                        "toggleExam"
                    );

                if (
                    examEnabled
                ) {

                    button.style.background =
                        "#ff0000";

                    button.style.color =
                        "#ffffff";

                } else {

                    button.style.background =
                        "";

                    button.style.color =
                        "";

                }

                /* alert(
                    examEnabled
                        ? "Prøve slått PÅ"
                        : "Prøve slått AV"
                );*/

            }
        );

    homeworkModal.querySelector("#closeHomework")?.addEventListener("click", () => {
        if (saving) return;
        if (!field || field.value.trim() === original) { homeworkModal.remove(); return; }
        if (!teacherMode) { void saveAndClose(); return; }
        const dialog = document.createElement("dialog");
        dialog.style.cssText = "position:fixed;inset:0;margin:auto;width:min(92vw,420px);max-height:90vh;overflow:auto;box-sizing:border-box;padding:18px;border:1px solid #dbe4f0;border-radius:16px;background:#fff;color:#17243b";
        dialog.innerHTML = '<h2 style="margin:0 0 8px">Ulagret lekse</h2><p>Du har endret leksa uten å lagre. Vil du lagre endringene?</p><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end"><button type="button" data-discard>Avslutt uten å lagre</button><button type="button" data-save style="background:#2563eb;color:white">Lagre</button></div>';
        document.body.append(dialog);
        dialog.addEventListener("close", () => dialog.remove());
        dialog.querySelector("[data-discard]").onclick = () => { dialog.close(); homeworkModal.remove(); };
        dialog.querySelector("[data-save]").onclick = () => { dialog.close(); void saveAndClose(); };
        dialog.showModal();
    });
    } catch (error) {
        console.error("Kunne ikke åpne leksevinduet:", error);
        if (!cancelled && document.getElementById("homeworkModal") === loadingModal) {
            loadingModal.querySelector(".modal-card").innerHTML = `
                <h2>Lekser og prøver</h2>
                <p>Kunne ikke hente opplysningene. Prøv igjen.</p>
                <button type="button" id="closeHomeworkError">Lukk</button>`;
            loadingModal.querySelector("#closeHomeworkError")?.addEventListener("click", () => loadingModal.remove());
        }
    }
}

async function openBlockExamModal(
    week,
    day,
    startTime,
    classId,
    blockName = "Blokkfag"
) {

    const exams = (
        await loadBlockExams(
            week,
            day,
            startTime,
            classId
        )).filter(exam => !exam.blockCourseId);

    return new Promise(
        resolve => {

            document.body
                .insertAdjacentHTML(
                    "beforeend",
                    `
                    <div
                        class="modal"
                        id="blockExamModal">

                        <div
                            class="modal-card">

                            <h3>

                                BLOKK-prøver for ditt fag

                            </h3>

                            <div
                                id="blockExamList">

                                ${
                                    exams.length
                                    ?
                                    exams
                                        .map(
                                            exam =>
                                                `
                                                <div
                                                    class="block-exam-row"
                                                    style="
                                                        display:flex;
                                                        justify-content:space-between;
                                                        align-items:center;
                                                        margin:4px 0;
                                                    ">

                                                    <span>

                                                        🧪 ${exam.title}

                                                    </span>

                                                    <button
                                                        class="delete-block-exam"
                                                        data-id="${exam.id}"
                                                        data-teacher="${exam.teacher}">

                                                        ✕

                                                    </button>

                                                </div>
                                                `
                                        )
                                        .join("")
                                    :
                                    `
                                    <div>

                                        Ingen registrerte prøver.

                                    </div>
                                    `
                                }

                            </div>

                            <hr>

                            <input
                                id="blockExamText"
                                type="text"
                                maxlength="20"
                                placeholder="Fagnavn..."
                                style="
                                    width:100%;
                                    box-sizing:border-box;
                                ">

                            

                            <button
                                id="saveBlockExam">

                                Ny prøve

                            </button>

                            <button
                                id="cancelBlockExam">

                                Lukk

                            </button>

                        </div>

                    </div>
                    `
                );

            document
                .querySelectorAll(
                    ".delete-block-exam"
                )
                .forEach(
                    button => {

                        button.onclick =
                            async () => {

                                const isTeacherExam = button.dataset.teacher === "true";
                                if (isTeacherExam && !isTeacher()) {
                                    alert("Denne prøven kan bare slettes av lærer.");
                                    return;
                                }
                                
                                if (isTeacher() ? !confirm("Slette denne prøven?") : !await bekreftProveTilgang({subject:blockName,week,weekday:day,block:true,remove:true})) return;

                                await deleteBlockExam(
                                    button.dataset.id
                                );

                                document
                                    .getElementById(
                                        "blockExamModal"
                                    )
                                    ?.remove();

                                resolve(
                                    null
                                );

                            };

                    }
                );

            document
                .getElementById(
                    "saveBlockExam"
                )
                .onclick =
                () => {

                    const text =
                        document
                            .getElementById(
                                "blockExamText"
                            )
                            .value
                            .trim();

                    if (!text) {

                        alert(
                            "Skriv inn hva prøven gjelder."
                        );

                        return;
                    }

                    document
                        .getElementById(
                            "blockExamModal"
                        )
                        ?.remove();

                    resolve(
                        text
                    );

                };

            document
                .getElementById(
                    "cancelBlockExam"
                )
                .onclick =
                () => {

                    document
                        .getElementById(
                            "blockExamModal"
                        )
                        ?.remove();

                    resolve(
                        null
                    );

                };

        }
    );

}

async function openTentamenModal(
    week,
    day
) {

    if (!isTeacher()) {
        return;
    }

    const tentamens =
        await loadTentamens();

    return new Promise(
        resolve => {

            document.body
                .insertAdjacentHTML(

                    "beforeend",

                    `
                    <div
                        class="modal"
                        id="tentamenModal">

                        <div
                            class="modal-card">

                            <h3>
                                Tentamener
                            </h3>

                            <div
                                id="tentamenList">

                                ${
                                    tentamens.length

                                    ?

                                    tentamens
                                        .map(
                                            tentamen =>

                                                `
                                                <div
                                                    style="
                                                        display:flex;
                                                        justify-content:space-between;
                                                        align-items:center;
                                                        margin:6px 0;
                                                    ">

                                                    <span>

                                                        ${tentamen.grade}
                                                        -
                                                        uke ${tentamen.week}
                                                        -
                                                        dag ${tentamen.day}
                                                        -
                                                        ${tentamen.subject}
                                                        -
                                                        ${tentamen.startTime}

                                                    </span>

                                                    <button
                                                        class="delete-tentamen"
                                                        data-id="${tentamen.id}">

                                                        ✕

                                                    </button>

                                                </div>
                                                `
                                        )
                                        .join("")

                                    :

                                    `
                                    <div>
                                        Ingen registrerte tentamener
                                    </div>
                                    `
                                }

                            </div>

                            <hr>

                            <label>
                                Trinn
                            </label>

                            <select
                                id="tentamenGrade"
                                style="
                                    width:100%;
                                    padding:8px;
                                    margin-top:4px;
                                ">

                                <option value="VG1">
                                    VG1
                                </option>

                                <option value="VG2">
                                    VG2
                                </option>

                                <option value="VG3">
                                    VG3
                                </option>

                            </select>

                            

                            <label>
                                Fag
                            </label>

                            <input
                                id="tentamenSubject"
                                type="text"
                                maxlength="50"
                                placeholder="F.eks. Norsk"

                                style="
                                    width:100%;
                                    box-sizing:border-box;
                                ">

                            

                            <label>
                                Oppstart
                            </label>

                            <input
                                id="tentamenStart"
                                type="time"
                                value="09:00"

                                style="
                                    width:100%;
                                    box-sizing:border-box;
                                ">

                            

                            <button
                                id="saveTentamen">

                                Lagre tentamen

                            </button>

                            <button
                                id="cancelTentamen">

                                Lukk

                            </button>

                        </div>

                    </div>
                    `
                );

            document
                .querySelectorAll(
                    ".delete-tentamen"
                )
                .forEach(
                    button => {

                        button.onclick =
                            async () => {

                                if (
                                    !confirm(
                                        "Slette tentamen?"
                                    )
                                ) {
                                    return;
                                }

                                await deleteTentamen(
                                    button.dataset.id
                                );

                                alert(
                                    "Tentamen slettet"
                                );

                                document
                                    .getElementById(
                                        "tentamenModal"
                                    )
                                    ?.remove();

                                resolve();
                            };

                    }
                );

            document
                .getElementById(
                    "saveTentamen"
                )
                .onclick =
                async () => {

                    const grade =

                        document
                            .getElementById(
                                "tentamenGrade"
                            )
                            .value;

                    const subject =

                        document
                            .getElementById(
                                "tentamenSubject"
                            )
                            .value
                            .trim();

                    const startTime =

                        document
                            .getElementById(
                                "tentamenStart"
                            )
                            .value;

                    if (
                        !subject
                    ) {

                        alert(
                            "Skriv inn fag."
                        );

                        return;
                    }

                    await saveTentamen(

                        week,
                        day,
                        grade,
                        subject,
                        startTime

                    );

                    alert(
                        "Tentamen lagret"
                    );

                    document
                        .getElementById(
                            "tentamenModal"
                        )
                        ?.remove();

                    resolve();
                };

            document
                .getElementById(
                    "cancelTentamen"
                )
                .onclick =
                () => {

                    document
                        .getElementById(
                            "tentamenModal"
                        )
                        ?.remove();

                    resolve();
                };

        }
    );


}

export function formatTeacherHomework(text) {
    const escape = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
    const value = String(text ?? "");
    const pattern = /(?:onenote:(?:https?:\/\/)?|https?:\/\/|www\.)[^\s<>"']+/gi;
    let html = "", last = 0;
    for (const match of value.matchAll(pattern)) {
        const raw = match[0], trimmed = raw.replace(/[.,;!?]+$/g, "");
        const href = /^www\./i.test(trimmed) ? "https://" + trimmed : trimmed;
        let label = "🔗 Åpne lenke";
        if (/^onenote:|onenote\.com|1drv\.ms\/o\/|office\.com\/launch\/onenote/i.test(href)) label = "📓 Åpne OneNote";
        else {
            try {
                const url = new URL(href);
                if (/(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname)) label = "▶ Se video";
                else if (url.hostname === "helgelull.no" || url.hostname === "helull.github.io") {
                    const name = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "").replace(/\.html?$/i,"").replace(/[-_]/g," ");
                    label = "🔗 " + (name ? name[0].toUpperCase()+name.slice(1) : url.hostname);
                } else label = "🔗 " + url.hostname.replace(/^www\./,"");
            } catch {}
        }
        html += escape(value.slice(last,match.index)) + '<a class="teacher-homework-link" href="'+escape(href)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>'+escape(raw.slice(trimmed.length));
        last = match.index + raw.length;
    }
    return html + escape(value.slice(last));
}

async function openBlockCourseModal(lessonId, blockCourse = null, sourceClassId = null) {

    const classId = sourceClassId || localStorage.getItem("classId");

   const grade =
    classId.includes("1") ? "VG1" :
    classId.includes("2") ? "VG2" :
    classId.includes("3") ? "VG3" :
    classId.includes("4") ? "VG4" :
    null;
   
   if (!grade) {
      alert ("Fant ikke trinn, avslutter...")
      return;
   }

    var teacherId = await giveTeacherId();
    var teacherName = await giveTeacherName(teacherId);
      
    const schedule =
        await loadSchedule(
            classId
        );

    const lessons =
        schedule.lessons || [];

    const weekdayNames = {
        1: "Mandag",
        2: "Tirsdag",
        3: "Onsdag",
        4: "Torsdag",
        5: "Fredag"
    };

    const dayColumns = {
    1: [],
    2: [],
    3: [],
    4: [],
    5: []
};

lessons
    .sort(
        (a, b) => {

            if (
                a.weekday !==
                b.weekday
            ) {

                return (
                    a.weekday -
                    b.weekday
                );

            }

            return a.start.localeCompare(
                b.start
            );

        }
    )
    .forEach(
        lesson => {

    // Er dette en blokkøkt?
    const isBlock =
        lesson.subject?.toUpperCase().includes("BLOKK") ||
        lesson.roomName?.toUpperCase().includes("BLOKK");

    // Forhåndsvelg bare blokkøkter
    const checked =
        isBlock &&
        (
            blockCourse?.sessions?.some(session =>
                Number(session.weekday) === Number(lesson.weekday) &&
                session.start === lesson.start
            ) ?? false
        );

             const text =
                isBlock
                ? "🟢 Blokk"
                : (
                    lesson.subject
                        ?.substring(
                            0,
                            5
                        ) || ""
                ) + "...";

            dayColumns[
                lesson.weekday
            ].push(
                `
                <div
                    style="
                        font-size:11px;
                        white-space:nowrap;
                        margin:2px 0;
                    ">

                    <input
                        type="checkbox"
                        ${checked ? "checked" : ""}
                        ${
                            isBlock
                            ? ""
                            : "disabled"
                        }
                        class="blockLesson"
                        data-id="${lesson.lessonId}"
                        data-weekday="${lesson.weekday}"
                        data-start="${lesson.start}"
                        data-subject="${lesson.subject}"
                        data-room="${lesson.roomName}">

                    ${lesson.start}
                    ${text}

                </div>
                `
            );

        }
    );

    document
        .getElementById(
            "blockCourseModal"
        )
        ?.remove();

    document.body
        .insertAdjacentHTML(
            "beforeend",
            `
            <div
                class="modal"
                id="blockCourseModal">

                <div
                    class="modal-card">

                    <h3> Etabler blokkfag </h3>
                    
                    <div class="block-course-row">
                        <div class="field-group">
                            <label for="blockCourseSubject">Fagnavn </label>
                            <input  id="blockCourseSubject" placeholder="Fagnavn..." type="text" value="${blockCourse?.subject || ""}">
                        </div>
                        <div class="field-group">
                            <label for="blockCourseRoom"> Rom</label>
                            <input id="blockCourseRoom" type="text" placeholder="Rom..." value="${blockCourse?.room || ""}">
                        </div>
                    </div>
                    <h4>

                        Velg øktene som tilhører blokkfaget

                    </h4>

<div
    id="blockCourseLessonList"
    style="
        display:grid;
        grid-template-columns:
            repeat(5, 1fr);
        gap:10px;
        margin-top:10px;
    ">

    <div>
        <b>Man</b>
        ${dayColumns[1].join("")}
    </div>

    <div>
        <b>Tir</b>
        ${dayColumns[2].join("")}
    </div>

    <div>
        <b>Ons</b>
        ${dayColumns[3].join("")}
    </div>

    <div>
        <b>Tor</b>
        ${dayColumns[4].join("")}
    </div>

    <div>
        <b>Fre</b>
        ${dayColumns[5].join("")}
    </div>

</div>

                    

                    <button
                        id="saveBlockCourse">

                        ${blockCourse
                          ? "Lagre endringer"      
                          : "Opprett fag"
                      }

                    </button>

${
    blockCourse
    ?
    `
    <button
        id="deleteBlockCourse">

        Slett blokkfag

    </button>
    `
    :
    ""
}
                    <button
                        id="cancelBlockCourse">

                        Avbryt

                    </button>

                </div>

            </div>
            `
        );

    document
        .getElementById(
            "saveBlockCourse"
        )
        .onclick =
        async () => {

            const subject =
                document
                    .getElementById(
                        "blockCourseSubject"
                    )
                    .value
                    .trim();

            const room =
                document
                    .getElementById(
                        "blockCourseRoom"
                    )
                    .value
                    .trim();

            const sessions =
                Array.from(
                    document.querySelectorAll(
                        ".blockLesson:checked"
                    )
                )
                .map(
                    checkbox => ({

                        lessonId:
                            checkbox.dataset.id,

                        weekday:
                            Number(
                                checkbox.dataset.weekday
                            ),

                        start:
                            checkbox.dataset.start,

                        subject:
                            checkbox.dataset.subject,

                        room:
                            checkbox.dataset.room

                    })
                );

            if (!subject) {

                alert(
                    "Skriv inn fagnavn"
                );

                return;

            }

            if (!room) {

                alert(
                    "Skriv inn rom"
                );

                return;

            }

            if (
                sessions.length === 0
            ) {

                alert(
                    "Velg minst én blokkøkt"
                );

                return;

            }

            const lessons = schedule.lessons || [];
            const originLesson = lessons.find(lesson => lesson.lessonId === lessonId);
            
            if (!originLesson || !sessions.some(session =>   Number(session.weekday) === Number(originLesson.weekday) &&  session.start === originLesson.start )) {
                alert("Du må minst velge timen du kom fra...");
                return;
            }

         // Hent alle blokkursene til læreren
        const thisTeachersBlockCourses =  await  loadBlockCoursesByGradeAndTeacher(grade, teacherId);

        // Utelat blokkurs vi eventuelt redigerer
        const otherBlockCourses = thisTeachersBlockCourses.filter(course => course.id !== blockCourse?.id);

        // Kontroller om noen av de valgte timene finnes i andre blokkurs
        const hasConflict = otherBlockCourses.some(course =>
            (course.sessions ?? []).some(otherSession =>
                sessions.some(session =>
                    Number(session.weekday) === Number(otherSession.weekday) &&
                    session.start === otherSession.start
                )
            )
        );

        if (hasConflict) {
            alert("Du har valgt minst en økt fra et av dine anndre fag, denne må fjernes...");
            return;
        }   

if (
    blockCourse
) {
    if (blockCourseSessionsChanged(blockCourse.sessions, sessions)) {
        if (!confirm("Strukturendring av blokkfag medfører at fremdriftsplanen og ALLE lærerlekser i dette blokkfaget blir slettet. Vil du fortsette?")) return;
        try {
            await clearBlockCourseHomework(blockCourse.id);
        } catch (error) {
            alert("Kunne ikke slette lærerleksene. Blokkfaget er ikke endret: " + error.message);
            return;
        }
    }

    await updateBlockCourse(

        blockCourse.id,

        {
            subject,
            room,
            teacherId,
            teacherName,
            grade,
            sessions
        }

    );

    alert(
        "Blokkfag oppdatert"
    );
    document.getElementById("homeworkModal")?.remove();
    location.reload();

}
else {

    await saveBlockCourse({

        subject,
        room,
        teacherId,
        teacherName,
        grade,
        sessions

    });

    alert(
        "Blokkfag opprettet"
    );
    document.getElementById("homeworkModal")?.remove();
    location.reload();

}

            document
                .getElementById(
                    "blockCourseModal"
                )
                ?.remove();

        };

    document
        .getElementById(
            "cancelBlockCourse"
        )
        .onclick =
        () => {

            document
                .getElementById(
                    "blockCourseModal"
                )
                ?.remove();

        };

   document
.getElementById(
    "deleteBlockCourse"
)
?.addEventListener(
    "click",
    async () => {

        if (
            !confirm(
                "Slette blokkfaget og ALLE tilhørende prøver, lærerlekser og importhistorikk?"
            )
        ) {

            return;

        }

        try {
            await clearBlockCourseHomework(blockCourse.id);
            await deleteBlockCourse(blockCourse.id);
        } catch(error) {
            alert("Kunne ikke slette blokkfaget og tilhørende lekser: " + error.message);
            return;
        }

        alert(
            "Blokkfag slettet"
        );
    document.getElementById("homeworkModal")?.remove();
    location.reload();

        document
        .getElementById(
            "blockCourseModal"
        )
        ?.remove();

    }
);

}

