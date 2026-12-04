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
    if (document.getElementById('proveplanModal') || document.getElementById('vurderingstrykk')) return;
    const classId = localStorage.getItem('classId');
    if (!classId) { alert('Velg klasse først.'); return; }
    const grade = `VG${classId.charAt(0)}`;
    const mobile = matchMedia('(pointer:coarse)').matches;
    const landscape = matchMedia('(orientation: landscape)');
    const modal = document.createElement('div');
    modal.id = 'proveplanModal';
    modal.className = 'modal proveplan-overlay';
    modal.innerHTML = `<section class="modal-card proveplan-card" role="dialog" aria-modal="true" aria-label="Prøveplan"><header class="proveplan-header"><h2>Prøveplan · ${esc(classId)}</h2><button type="button" id="proveplanClose" aria-label="Lukk">✕</button></header><div id="proveplanBody" role="status" style="padding:16px;text-align:center"></div></section>`;
    document.body.appendChild(modal);
    const body = modal.querySelector('#proveplanBody');
    let opening = false, dataPromise = null;
    const close = () => { landscape.removeEventListener('change', advance); document.removeEventListener('keydown', key); modal.remove(); };
    const key = e => { if (e.key === 'Escape') close(); };
    modal.querySelector('#proveplanClose').onclick = close;
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', key);
    async function advance() {
        if (!modal.isConnected) return;
        if (mobile && !landscape.matches) { body.textContent = 'Snu telefonen for å se prøveplanen.'; return; }
        if (opening) return;
        opening = true;
        body.textContent = 'Henter prøver …';
        try {
            dataPromise ||= Promise.all([
                loadSchedule(classId), loadAllExamFlags(), loadAllBlockExams(), loadTentamens(),
                isTeacher() ? Promise.resolve({}) : loadAllHomework(), loadStudentsBlockCourseMap(),
                import('./vurderingstrykk.js?v=14')
            ]);
            const [schedule, exams, blockExams, tentamens, personalHomework, courseMap, m] = await dataPromise;
            if (!modal.isConnected) return;
            if (mobile && !landscape.matches) { body.textContent = 'Snu telefonen for å se prøveplanen.'; return; }
            const plan = {classId,start:(()=>{const d=new Date();if(d.getDay()===6)d.setDate(d.getDate()+2);else if(d.getDay()===0)d.setDate(d.getDate()+1);return d})(),getRows(date){plan.start=new Date(date);const first=isoWeek(date);const endDate=new Date(date);endDate.setDate(endDate.getDate()+49);return makeCells(weeksBetween(first,isoWeek(endDate)),schedule,exams,blockExams,tentamens,grade,personalHomework,courseMap)},onClose:close};
            await m.openVurderingstrykk(plan);
            if (document.getElementById('vurderingstrykk')) close();
            else if (modal.isConnected) body.textContent = 'Kunne ikke åpne prøveplanen. Lukk og prøv igjen.';
        } catch (err) {
            console.error('Prøveplan:', err);
            dataPromise = null;
            if (modal.isConnected) body.textContent = 'Kunne ikke hente prøveplanen. Lukk og prøv igjen.';
        } finally { opening = false; }
    }
    landscape.addEventListener('change', advance);
    await advance();
}
