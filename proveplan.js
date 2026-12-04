import { applicableBlockExams } from "./homeworkService.js";
// Last inn stilarket automatisk, uten endringer i index.html.
if (!document.querySelector('link[data-proveplan-style]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./proveplan.css', import.meta.url).href;
    link.dataset.proveplanStyle = 'true';
    document.head.appendChild(link);
}

import { loadSchedule } from './scheduleService.js';
import { loadAllExamFlags, loadAllBlockExams, loadAllHomework } from './homeworkService.js';
import { loadTentamens } from './tentamenService.js';
import { loadStudentsBlockCourseMap } from './studentBlockCourseService.js';
import { isTeacher } from './teacher.js';

const WEEK_ENDS = [40, 52, 8, 18];
const DAYS = ['Man', 'Tir', 'Ons', 'Tor', 'Fre'];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = v => String(v ?? '').trim().toLocaleLowerCase('nb-NO');

function isoWeek(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const year = d.getUTCFullYear();
    const start = new Date(Date.UTC(year, 0, 1));
    const week = Math.ceil((((d - start) / 86400000) + 1) / 7);
    return { year, week };
}
function mondayOfWeek(year, week) {
    const d = new Date(Date.UTC(year, 0, 4));
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + (week - 1) * 7);
    return d;
}
function lastIsoWeek(year) { return isoWeek(new Date(year, 11, 28)).week; }
function futureEndpoint(current, endWeek) {
    let year = current.year;
    if (endWeek < current.week || endWeek > lastIsoWeek(year)) year++;
    while (endWeek > lastIsoWeek(year)) year++;
    return {year, week:endWeek};
}
function weeksBetween(start, end) {
    const out = [];
    let monday = mondayOfWeek(start.year, start.week);
    const finish = mondayOfWeek(end.year, end.week);
    while (monday <= finish && out.length < 60) {
        const p = isoWeek(new Date(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate()));
        out.push(p);
        monday.setUTCDate(monday.getUTCDate() + 7);
    }
    return out;
}
function courseMatchesExam(exam, course) {
    if (!course) return false;
    if (exam.blockCourseId) return exam.blockCourseId === course.id;
    // Eksisterende blokkprøver lagrer bare fritekst i title, ikke blokkurs-ID.
    return norm(exam.title) === norm(course.subject);
}
function makeCells(weeks, schedule, examMap, blockExams, tentamens, grade, personalHomework = {}, courseMap = new Map()) {
    const lessons = schedule.lessons ?? [];
    const classId = localStorage.getItem('classId') || '';
    const teacherView = isTeacher();
    const upperSsp = /^(?:[23]ST)/i.test(classId.trim());
    const excludeEfp = /^(?:1B|2B|2I|3I|2R|2T)/i.test(String(classId).trim());
    const output = [];

    for (const {year, week} of weeks) {
        const cells = [];
        for (let day = 1; day <= 5; day++) {
            const entries = new Map();
            const add = (subject, teacher, kind = 'exam') => {
                const label = String(subject || (kind === 'efp' ? 'Tentamen' : 'Prøve')).trim();
                const key = `${kind}|${label}|${teacher === true ? 'T' : teacher === false ? 'E' : '?'}`;
                if (!entries.has(key)) entries.set(key, {label, teacher, kind});
            };
            const dayLessons = lessons.filter(l => Number(l.weekday) === day);

            for (const lesson of dayLessons) {
                const flag = examMap[`${classId}_${lesson.lessonId}_${week}`];
                if (flag?.exam && !(/blokk/i.test(String(lesson.subject ?? '')) || /blokk/i.test(String(lesson.roomName ?? '')))) add(flag.subject || lesson.subject, flag.teacher);
                else {
                    const personal = personalHomework[`${lesson.lessonId}_${week}`];
                    const note = typeof personal === 'string' ? personal : (personal?.text || '');
                    if (/\b(?:høring|vurdering|prøve)\b/iu.test(note)) {
                        add(`Annet: ${lesson.subject || 'Vurdering'}`, false, 'personal');
                    }
                }
            }

            // En blokkprøve skal bare vises dersom denne klassen faktisk har
            // en blokkøkt på samme ukedag og starttidspunkt.
            const blockLessons = dayLessons.filter(lesson =>
                /blokk/i.test(String(lesson.subject ?? '')) ||
                /blokk/i.test(String(lesson.roomName ?? ''))
            );
            for (const lesson of blockLessons) {
            const matching = blockExams.filter(e => !(teacherView && /^2(?!ST)/i.test(classId.trim())) && Number(e.week) === week && Number(e.day) === day && e.grade === grade && String(e.examTime) === String(lesson.start));
            for (const exam of (teacherView ? matching : applicableBlockExams(matching, courseMap.get(`${grade}_${day}_${lesson.start}`)?.id))) {
                if (Number(exam.week) !== week ||
                    Number(exam.day) !== day ||
                    exam.grade !== grade ||
                    !blockLessons.some(lesson => String(lesson.start) === String(exam.examTime))) continue;
                add(exam.title || 'Blokkprøve', exam.teacher);
            }}

            // Lærere på VG2/VG3 SSP ser også trinnets etablerte blokkprøver
            // når klasseplanens blokkstart ikke samsvarer med prøvens start.
            if (teacherView && upperSsp) {
                for (const exam of blockExams) {
                    if (exam.teacher === true && exam.blockCourseId &&
                        exam.grade === grade && Number(exam.week) === week &&
                        Number(exam.day) === day) {
                        add(exam.title || 'Blokkprøve', true);
                    }
                }
            }

            for (const t of (excludeEfp ? [] : tentamens)) {
                if (Number(t.week) !== week ||
                    Number(t.day) !== day ||
                    t.grade !== grade) continue;
                // EFP-registreringer har ikke nødvendigvis opphavsfelt.
                add(`EFP: ${t.subject || 'Tentamen'}`, t.teacher, 'efp');
            }

            cells.push([...entries.values()]);
        }
        output.push({year, week, cells});
    }
    return output;
}

export async function openProveplan() {
    if (document.getElementById('proveplanModal')) return;
    const classId = localStorage.getItem('classId');
    if (!classId) { alert('Velg klasse først.'); return; }
    const grade = `VG${classId.charAt(0)}`;
    const current = isoWeek(new Date());
    const modal = document.createElement('div');
    modal.id = 'proveplanModal';
    modal.className = 'modal proveplan-overlay';
    modal.innerHTML = `<section class="modal-card proveplan-card" role="dialog" aria-modal="true" aria-label="Prøveplan">
        <header class="proveplan-header"><h2>Prøveplan · ${esc(classId)}</h2><button type="button" id="proveplanClose" aria-label="Lukk">✕</button></header>
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap"><label class="proveplan-choice">Til og med <select id="proveplanEnd"></select></label>
        ${isTeacher() && !matchMedia('(pointer:coarse)').matches ? '<button type="button" id="openVurderingstrykk" style="width:auto!important;min-height:28px!important;padding:4px 10px!important;margin:0!important;align-self:center;font-size:12px!important">Vurderingstrykk</button>' : ""}
        </div>
        <div class="proveplan-scroll" id="proveplanBody">Henter prøver …</div>
    </section>`;
    document.body.appendChild(modal);
    modal.querySelector('#openVurderingstrykk')?.addEventListener('click',()=>import('./vurderingstrykk.js?v=12').then(m=>m.openVurderingstrykk()).catch(e=>alert('Kunne ikke åpne Vurderingstrykk: '+e.message)));
    let cleanup=()=>{};const close = () => {cleanup();modal.remove();};
    modal.querySelector('#proveplanClose').addEventListener('click', close);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    const select = modal.querySelector('#proveplanEnd');
    const endpoints = WEEK_ENDS.map(week => futureEndpoint(current, week)).sort((a,b) =>
        mondayOfWeek(a.year,a.week) - mondayOfWeek(b.year,b.week));
    for (const e of endpoints) {
        const opt = document.createElement('option');
        opt.value = `${e.year}-${e.week}`;
        opt.textContent = `uke ${e.week}${e.year !== current.year ? ` (${e.year})` : ''}`;
        select.appendChild(opt);
    }
    try {
        const [schedule, exams, blockExams, tentamens, personalHomework, courseMap] = await Promise.all([
            loadSchedule(classId), loadAllExamFlags(), loadAllBlockExams(), loadTentamens(),
            isTeacher() ? Promise.resolve({}) : loadAllHomework(), loadStudentsBlockCourseMap()
        ]);
        if (!modal.isConnected) return;
        const body = modal.querySelector('#proveplanBody');
        const draw = () => {
            const [year, week] = select.value.split('-').map(Number);
            const rows = makeCells(weeksBetween(current, {year,week}), schedule, exams, blockExams, tentamens, grade, personalHomework, courseMap);
            body.innerHTML = `<table class="proveplan-table"><thead><tr><th>Uke</th>${DAYS.map(d=>`<th>${d}</th>`).join('')}</tr></thead><tbody>${rows.map(r =>
                `<tr><th scope="row">${r.week}${r.year !== current.year ? `<small> ${r.year}</small>` : ''}</th>${r.cells.map(c=>`<td>${c.map(item => {
                    const origin = item.teacher === true ? 'Lærer' : item.teacher === false ? 'Elev' : 'Ukjent opphav';
                    const mark = item.teacher === true ? '●' : item.teacher === false ? '○' : '';
                    const cls = item.kind === 'efp' ? ' proveplan-efp' : '';
                    return `<span class="proveplan-subject${cls}" title="${esc(origin)}">${mark ? `<span class="proveplan-origin" aria-label="${origin}">${mark}</span>` : ''}${esc(item.label)}</span>`;
                }).join('')}</td>`).join('')}</tr>`
            ).join('')}</tbody></table>`;
        };
        select.addEventListener('change', draw);
        draw();
        const mobile=matchMedia('(pointer:coarse)').matches, landscape=matchMedia('(orientation: landscape)');
        const toggle=document.createElement('button');toggle.type='button';toggle.textContent=mobile?'↻ Snu for 3D':'3D';toggle.style.cssText='width:auto!important;margin:0!important;padding:4px 10px!important;font-size:12px!important';
        select.parentElement.after(toggle);
        let opening=false,opened=false,plan=null;
        const open3D=async()=>{if(opening||opened||!modal.isConnected)return;opening=true;try{const m=await import('./vurderingstrykk.js?v=12');if(!modal.isConnected||(mobile&&!landscape.matches))return;plan={classId,start:plan?.start||(()=>{const d=new Date();if(d.getDay()===6)d.setDate(d.getDate()+2);else if(d.getDay()===0)d.setDate(d.getDate()+1);return d})(),getRows(date){plan.start=new Date(date);const first=isoWeek(date);const endDate=new Date(date);endDate.setDate(endDate.getDate()+49);return makeCells(weeksBetween(first,isoWeek(endDate)),schedule,exams,blockExams,tentamens,grade,personalHomework,courseMap)},onClose(){opened=false;if(plan.dismiss)close()}};opened=true;await m.openVurderingstrykk(plan);if(!document.getElementById('vurderingstrykk'))opened=false;}catch(e){opened=false;console.error(e);alert('Kunne ikke åpne 3D-visning.')}finally{opening=false}};
        const rotate=()=>{if(mobile&&landscape.matches)open3D()};
        toggle.onclick=()=>mobile?alert('Snu telefonen til landskapsmodus for 3D-visning.'):open3D();
        landscape.addEventListener('change',rotate);
        cleanup=()=>landscape.removeEventListener('change',rotate);
        rotate();
    } catch (err) {
        console.error('Prøveplan:', err);
        if (modal.isConnected) modal.querySelector('#proveplanBody').textContent = 'Kunne ikke hente prøveplanen.';
    }
}
