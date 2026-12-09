import { applicableBlockExams as filterBlockExams } from "./homeworkService.js";
import { refreshPlanIcons, attachCardPlanToModal } from "./progressPlanViewer.js";
import {
    openHomeworkModal,
    formatTeacherHomework,
}
    
from "./homeworkModal.js";

import {
    isTeacher,
    isAdmin
}
from "./teacher.js";

import { getTeacherLink } from "./teacherScheduleLink.js";

import {
    loadHolidays,
    removeDayHoliday,
    removeWeekHoliday
}
from "./holidayService.js";

import {
    getSubjectColor
}
from "./colors.js";

let holidays = [];
export async function initializeRenderHolidays() {
    holidays = await loadHolidays();
}

// Vis bare lekseblyanten for egne fag. Blokkfag og admin er unntak.
let homeworkAccessTeacherId = null;
let homeworkAccessName = "";
let homeworkAccessPromise = null;
const normalizeHomeworkTeacher = value => String(value || "").trim().toLocaleLowerCase("nb-NO").replace(/\s+/g, " ");

function refreshHomeworkPencils() {
    document.querySelectorAll(".homework-button[data-homework-access]").forEach(button => {
        const allowed = !isTeacher() || isAdmin() || (isTeacher() && (
            button.dataset.homeworkAccess === "block" ||
            (homeworkAccessName && normalizeHomeworkTeacher(button.dataset.lessonTeacher) === homeworkAccessName)
        ));
        button.hidden = !allowed;
        button.style.display = allowed ? "" : "none";
    });
}

function loadHomeworkAccess() {
    const teacherId = isTeacher() ? localStorage.getItem("teacherId") : null;
    if (teacherId === homeworkAccessTeacherId) return;
    homeworkAccessTeacherId = teacherId;
    homeworkAccessName = "";
    const pending = teacherId ? getTeacherLink(teacherId) : Promise.resolve(null);
    homeworkAccessPromise = pending;
    pending.then(record => {
        if (homeworkAccessPromise !== pending) return;
        const link = record?.link;
        homeworkAccessName = link?.status === "bekreftet" ? normalizeHomeworkTeacher(link.navn) : "";
        refreshHomeworkPencils();
    }).catch(error => {
        if (homeworkAccessPromise !== pending) return;
        console.error("Kunne ikke kontrollere lærertilknytning:", error);
        refreshHomeworkPencils();
    });
}

window.addEventListener("admin-mode-changed", refreshHomeworkPencils);

window.addEventListener("schedule-view-changed", () => {
    homeworkAccessTeacherId = null;
    loadHomeworkAccess();
    refreshHomeworkPencils();
});

function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}


// Del opp leksetekst i tekst og lenker uten å gjøre rå OneNote-adresser synlige.
function homeworkParts(value) {
    const text = String(value ?? "");
    const pattern = /(?:onenote:(?:https?:\/\/)?|https?:\/\/|www\.)[^\s<>"']+/gi;
    const parts = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
        const start = match.index;
        let raw = match[0];
        // Vanlig tegnsetting etter en URL er ikke en del av lenken.
        const trimmed = raw.replace(/[.,;!?]+$/g, "");
        if (start > last) parts.push({type:"text", value:text.slice(last,start)});
        if (trimmed) {
            const isOneNote = /^onenote:/i.test(trimmed) || /(?:onenote\.com|onenote\.office\.com|1drv\.ms\/o\/|office\.com\/launch\/onenote)/i.test(trimmed);
            const href = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
            parts.push({type:"link", href, label:isOneNote ? "📓 OneNote" : "🔗 Åpne lenke"});
        }
        if (raw.length > trimmed.length) parts.push({type:"text",value:raw.slice(trimmed.length)});
        last = start + raw.length;
    }
    if (last < text.length) parts.push({type:"text",value:text.slice(last)});
    return parts.length ? parts : [{type:"text",value:text}];
}
function homeworkContent(text, card=false) {
    return homeworkParts(text).map(part => {
        if (part.type === "link") {
            // Blank fane beholder timeplanen urørt når man kommer tilbake.
            return `<a class="homework-inline-link" href="${escapeHtml(part.href)}" target="_blank" rel="noopener noreferrer">${part.label}</a>`;
        }
        if (!part.value.trim()) return card ? "" : escapeHtml(part.value);
        return card ? `<span class="homework-excerpt" tabindex="0" role="button" aria-label="Vis lekse eller notat">${escapeHtml(part.value.trim())}</span>` : escapeHtml(part.value);
    }).join("");
}

// Finn datoen for en ISO-uke, også når visningen går over nyttår.
function dateForSchoolDay(weekNo, weekday) {
    const today = new Date();
    const todayUTC = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const candidates = [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1];
    const mondayOfISOWeek = (year, week) => {
        const jan4 = new Date(Date.UTC(year, 0, 4));
        const day = jan4.getUTCDay() || 7;
        jan4.setUTCDate(jan4.getUTCDate() - day + 1 + (week - 1) * 7);
        return jan4;
    };
    let nearest = null;
    let bestDistance = Infinity;
    for (const year of candidates) {
        const monday = mondayOfISOWeek(year, weekNo);
        // Forkast uke 53 i år som ikke har ISO-uke 53.
        if (weekNo === 53 && monday.getUTCFullYear() !== year &&
            monday.getUTCMonth() !== 11) continue;
        const distance = Math.abs(monday.getTime() - todayUTC);
        if (distance < bestDistance) {
            nearest = monday;
            bestDistance = distance;
        }
    }
    if (!nearest) return '';
    nearest.setUTCDate(nearest.getUTCDate() + weekday - 1);
    return `${String(nearest.getUTCDate()).padStart(2, '0')}.${String(nearest.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Diskret markering av dagens kolonne uten å påvirke kort, bredder eller sveiping.
if (!document.getElementById("today-day-style")) {
    const todayStyle = document.createElement("style");
    todayStyle.id = "today-day-style";
    todayStyle.textContent = `
        .day.is-today {
            background-color: #e3ecf8;
            box-shadow: inset 0 0 0 1px #a8c2e3;
            border-radius: 14px;
        }
    `;
    document.head.appendChild(todayStyle);
}

export function renderSchedule(
    schedule,
    homeworkMap = {},
    teacherHomeworkMap = {},
    examMap = {},
    blockExams = [],
    tentamens = [],
    studentBlockCourseMap = new Map(),
    options = {}
) {
    console.log("blockExams:", blockExams);
    console.log("schedule er", schedule)

    const showTeacherNames = localStorage.getItem("showTeacherNames") === "true";
    const showRooms = localStorage.getItem("showRooms") === "true";
    
    const totalDays = document.querySelectorAll(".day").length;

    let completed = 0;
    
    loadHomeworkAccess();
    const teacherView = options.teacherView === true;
    const grade = `VG${String(schedule.className||"").charAt(0)}`;
    // EFP gjelder ikke bygg- eller IB-klassene angitt med disse prefiksene.
    const excludeEfp = /^(?:1B|2B|2I|3I|2R|2T)/i.test(String(schedule.className || "").trim());

    const weeks =
        document.querySelectorAll(
            ".week"
        );

    weeks.forEach(week => {

        const weekNo =
            Number(
                week.dataset.week
            );

        const days =
            week.querySelectorAll(
                ".day"
            );

        days.forEach(
            (day, index) => {

                day.classList.toggle("teacher-schedule-day", teacherView);

                const weekday =
                    index + 1;
               
                const dayName = [
                    "Mandag",
                    "Tirsdag",
                    "Onsdag",
                    "Torsdag",
                    "Fredag"
                ][index];

                const dayDate = dateForSchoolDay(weekNo, weekday);

                // Marker kun dagens faktiske dato i inneværende ISO-uke.
                // Fjern markeringen ved ny tegning, også når uken skifter.
                const now = new Date();
                const todayDate = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}`;
                const todayWeekday = now.getDay(); // Mandag=1, søndag=0
                const isoToday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
                isoToday.setUTCDate(isoToday.getUTCDate() + 4 - (isoToday.getUTCDay() || 7));
                const isoYearStart = new Date(Date.UTC(isoToday.getUTCFullYear(), 0, 1));
                const todayWeek = Math.ceil((((isoToday - isoYearStart) / 86400000) + 1) / 7);
                day.classList.toggle("is-today", weekNo === todayWeek && weekday === todayWeekday && dayDate === todayDate);

                const weekHolidaySet =
                  new Set();

              const dayHolidaySet =
                  new Set();

              holidays.forEach(
                  holiday => {

                      if (holiday.type === "week") {

                          weekHolidaySet.add(
                              holiday.week
                          );
                      }

                        if (holiday.type === "day") {
                          dayHolidaySet.add(
                              `${holiday.week}_${holiday.weekday}`
                          );
                      }
                    }
                );
              
                const isWeekHoliday =
                    weekHolidaySet.has(
                        weekNo
                    );

                const isDayHoliday =
                    dayHolidaySet.has(
                        `${weekNo}_${weekday}`
                    );
              
                const tentamenMap = {};

                tentamens.forEach(
                    item => {

                        tentamenMap[
                            `${item.week}_${item.day}_${item.grade}`
                        ] = item;
                    }
                );

                const tentamen =
                    tentamenMap[
                        `${weekNo}_${weekday}_${grade}`
                    ];


              const lessonsByWeekday = {};

              schedule.lessons.forEach(
                  lesson => {

                      if (
                          !lessonsByWeekday[
                              lesson.weekday
                            ]
                      ) {

                            lessonsByWeekday[
                                lesson.weekday
                          ] = [];
                      }

                      lessonsByWeekday[
                          lesson.weekday
                      ].push(
                          lesson
                      );
                  }
              );

              Object
                  .values(
                      lessonsByWeekday
                )
                  .forEach(
                      lessons => {

                        lessons.sort(
                              (a, b) =>
                                  a.start.localeCompare(
                                      b.start
                                  )
                          );
                      }
                 );

              const lessons =
                  lessonsByWeekday[
                        weekday
                    ] || [];


              

                const startsLate =
                    lessons.length > 0 &&
                    lessons[0].start > "08:15";

                //day.innerHTML = `
                let html = `

                    <div class="header">

                        <h1>
                            ${dayName}<span class="day-date">${dayDate}</span>
                        </h1>

                        <div class="week-number">
                            UKE ${weekNo}
                        </div>

                    </div>

                    ${
                        startsLate && !teacherView
                        ?
                        `
                        <div class="late-start">
                            •••
                        </div>
                        `
                        :
                        ""
                    }

                `;

                if (isWeekHoliday) {

                    html += `

                        <div class="lesson holiday-card">

                            <div class="subject">
                                FRI DENNE UKE
                            </div>

                            <button
                                class="homework-button delete-week-holiday admin-only"
                                data-week="${weekNo}"
                                disabled>

                                ✕

                            </button>

                        </div>

                    `;
                    day.innerHTML = html;

                    return;
                }

                if (isDayHoliday) {

                    html += `

                        <div class="lesson dayoff-card">

                            <div class="subject">
                                IKKE UNDERVISNING IDAG!
                            </div>

                            <button
                                class="homework-button delete-day-holiday admin-only"
                                data-week="${weekNo}"
                                data-weekday="${weekday}"
                                disabled>

                                ✕

                            </button>

                        </div>

                    `;
                    day.innerHTML = html;

                    return;
                }
                
                if (tentamen && !teacherView && !excludeEfp) {

        html += `

        <div class="lesson tentamen-card">

            <div class="subject">
                ${tentamen.subject}
            </div>

            <div class="homework">

                Oppstart kl. ${tentamen.startTime}.

                <br><br>

                Møt opp minst 20 minutter før.

            </div>

        </div>

    `;
    day.innerHTML = html;

    return;
}

                // Alle sene læreroppstarter får samme diskrete tekstetikett.
                // Tomrommet er kompakt og øker svakt med senere starttid.
                if (teacherView && lessons.length && lessons[0].start > "08:15") {
                    const first = lessons[0].start;
                    const [hh, mm] = first.split(":").map(Number);
                    const minutesAfterEleven = Math.max(0, hh * 60 + mm - (8 * 60 + 15));
                    const spacerHeight = Math.min(72, Math.max(25, Math.round(minutesAfterEleven / 5)));
                    html += `<div class="teacher-late-start-space" style="height:${spacerHeight}px"><span>Fri frem til ${escapeHtml(first)}</span></div>`;
                }
                if (teacherView && lessons.length === 0) html += `<div class="teacher-empty-day">Ingen registrerte undervisningstimer</div>`;
                 let lunchRendered = false;
                 let lastEnd = teacherView ? "08:15" : null;
                 const toMinutes = t => {const m=/^(\d{1,2}):(\d{2})$/.exec(String(t||""));return m?Number(m[1])*60+Number(m[2]):NaN;};
                lessons.forEach(
                    lesson => {

                        const lessonClassId = teacherView ? (lesson.classId || "") : schedule.className;
                         const lessonGrade = `VG${String(lessonClassId).charAt(0)}`;
                         const key = `${lessonGrade}_${lesson.weekday}_${lesson.start}`;
                        const selectedBlockCourse = studentBlockCourseMap.get(key);

                        // Behold de opprinnelige timeplandataene
                        const isBlockLesson = lesson.subject?.toUpperCase().includes("BLOKK") || lesson.roomName?.toUpperCase().includes("BLOKK");

                        // Bestem hva eleven skal se
                        const displaySubject = teacherView && lesson.displaySubject ? lesson.displaySubject : (isBlockLesson && selectedBlockCourse ? selectedBlockCourse.subject : lesson.subject);
                        const displayRoom = teacherView && lesson.displayRoom ? lesson.displayRoom : (isBlockLesson && selectedBlockCourse ? selectedBlockCourse.room  : lesson.roomName);
                        const displayTeacher = isBlockLesson && selectedBlockCourse ? selectedBlockCourse.teacherName : lesson.teacherName;
                        
                        if (teacherView && Number.isFinite(toMinutes(lastEnd)) && Number.isFinite(toMinutes(lesson.start))) {
                            const gap = toMinutes(lesson.start) - toMinutes(lastEnd);
                            const isMorning = lastEnd === "08:15" && lesson === lessons[0];
                            // Samme diskrete etikett ved alle opphold, også lunsj.
                            // Første opphold er allerede håndtert av oppstartsetiketten.
                            if (gap > 15 && !isMorning) {
                                html += `<div class="teacher-free-gap"><span>Fri ${escapeHtml(lastEnd)}–${escapeHtml(lesson.start)}</span></div>`;
                            }
                        }
                        if (
                            !teacherView && !lunchRendered &&
                            lesson.start >= "12:00"
                        ) {
                            html += `
                                <div class="lunch-break">
                                    •••
                                </div>
                            `;
                            lunchRendered = true;
                        }

                        if (teacherView && (!lastEnd || toMinutes(lesson.end)>toMinutes(lastEnd))) lastEnd=lesson.end;
                         const duration =    
                            (
                                parseInt(
                                    lesson.end.split(":")[0]
                                ) * 60 +

                                parseInt(
                                    lesson.end.split(":")[1]
                                )
                            )

                            -

                            (
                                parseInt(
                                    lesson.start.split(":")[0]
                                ) * 60 +

                                parseInt(
                                    lesson.start.split(":")[1]
                                )

                            );

                        const durationClass =

                            duration <= 45
                                ? "lesson-short"
                                : "lesson-long";

                        const lessonData =
                            homeworkMap[
                                `${lesson.lessonId}_${weekNo}`
                            ];

                        const homeworkKey =  isBlockLesson && selectedBlockCourse
                            ? `block_${selectedBlockCourse.id}_${weekNo}_${weekday}_${lesson.start}`
                            : `${lessonClassId}_${lesson.lessonId}_${weekNo}`;

                        const teacherLessonData = teacherHomeworkMap[teacherView && lesson.blockCourseId ? `block_${lesson.blockCourseId}_${weekNo}_${weekday}_${lesson.start}` : homeworkKey]; 
                        
                        const examData =
                            examMap[
                                `${lessonClassId}_${lesson.lessonId}_${weekNo}`
                            ];

                        const isExam =
                            examData?.exam ?? false;
                                               
                    const blockExamMap =
                        {};

                    blockExams.forEach(
                      exam => {

                        const key =

                          `${exam.week}_${exam.day}_${exam.grade}_${exam.examTime}`;

                        if (
                            !blockExamMap[key]
                        ) {

                          blockExamMap[key] =
                                [];
                        }

                        blockExamMap[key]
                          .push(
                              exam
                          );
                    }
                );
                 const matchingBlockExams =
                    blockExamMap[
                      `${weekNo}_${weekday}_${lessonGrade}_${lesson.start}`
                    ] || [];

                        // Blokkprøver gjelder bare timer som faktisk er merket som blokk i timeplanen.
                        const applicableBlockExams = isBlockLesson ? filterBlockExams(matchingBlockExams, teacherView ? lesson.blockCourseId : selectedBlockCourse?.id) : [];
                        const isBlockExam = applicableBlockExams.length > 0;
                        const hasExam = isExam || isBlockExam;
                        // Personlig vurdering fra elevens egen lekse. Offisiell prøve har forrang.
                        const personalAssessment = !teacherView && !isTeacher() &&
                            !hasExam && /\b(?:høring|vurdering|prøve)\b/iu.test(
                                typeof lessonData === "string" ? lessonData : (lessonData?.text || "")
                            );
                        // Lærerregistrering har forrang dersom flere prøver gjelder samme time.
                        const teacherExam = (isExam && examData?.teacher === true) ||
                            applicableBlockExams.some(exam => exam.teacher === true);
                        const examOriginClass = !hasExam ? "" :
                            (teacherExam ? "exam-teacher" : "exam-student");
                        
                        let homework = "";
                        let teacherHomework = "";

                        if (
                            typeof lessonData ===
                            "string"
                        ) {

                            homework =
                                lessonData;

                        } else if (
                            lessonData
                        ) {

                            homework =
                                lessonData.text || "";

                        }

if (teacherLessonData) {

    teacherHomework =
        teacherLessonData.text || "";
}
``

                        


                        //day.innerHTML += `                    
                        //let html = "";
                        html += `
                            <div class="
                                lesson
                                ${durationClass}
                                ${getSubjectColor(
                                    lesson.subject
                                )}
                                ${hasExam || personalAssessment ? "exam-lesson" : ""}
                                ${personalAssessment ? "personal-assessment-lesson exam-student" : ""}
                                ${examOriginClass}
                            ">

                                <div class="lesson-top">

                                 <div class="subject${isBlockExam && applicableBlockExams.some(exam => !exam.blockCourseId) ? " subject-with-block-pin" : ""}">
                                    ${teacherView ? `<span class="teacher-subject-name">${escapeHtml(displaySubject)}</span><span class="teacher-class-label">${lesson.blockCourseId ? "Blokk" : escapeHtml(lessonClassId)}</span>` : `<span class="block-subject-text">${escapeHtml(displaySubject)}</span>`}${
    isBlockExam && applicableBlockExams.some(exam => !exam.blockCourseId)
    ? `
        <button type="button" class="block-exam-pin" title="Vis blokkprøver" aria-label="Vis registrerte blokkprøver" data-exams="${escapeHtml(JSON.stringify(applicableBlockExams.filter(exam => !exam.blockCourseId).map(exam => exam.title || "Blokkprøve")))}">📌${applicableBlockExams.length > 1 ? " "+applicableBlockExams.length : ""}<span class="block-pin-info" aria-hidden="true">ⓘ</span></button>
      `
    : ""
}
                                </div>

                                    <div class="time">

                                        ${lesson.start}
                                        -
                                        ${lesson.end}

                                    </div>

                                 </div>
           

                                 <div class="room-teacher">
                                    <div class="room">
                                        ${escapeHtml(displayRoom)}
                                    </div>

                                    <div class="teacher">
                                        ${escapeHtml(displayTeacher)}
                                    </div>
                                </div>


 


                                <button
                                    class="homework-button"
                                    data-homework-access="${isBlockLesson || lesson.blockCourseId || [lesson.subject, displaySubject].some(value => /(?:klassens[\s\u00a0_-]*time|home[\s\u00a0_-]*room)/iu.test(String(value ?? "").normalize("NFKC").replace(/[\u200b-\u200d\ufeff]/g, ""))) ? 'block' : 'ordinary'}"
                                    data-lesson-teacher="${escapeHtml(lesson.teacherName)}"
                                    data-lesson="${escapeHtml(lesson.lessonId)}"
                                     data-class-id="${escapeHtml(lessonClassId)}"
                                    data-week="${weekNo}"
                                    data-weekday="${weekday}"
                                    data-subject="${lesson.subject}"
                                    data-room-name="${lesson.roomName}"
                                    data-start-time="${lesson.start}"
                                    data-block-course-id="${escapeHtml(teacherView ? (lesson.blockCourseId || "") : (isBlockLesson ? (selectedBlockCourse?.id || "") : ""))}">
                                    
                                    ✏️

                                </button>

                              ${
    teacherHomework
    ?
    `
    <div
        class="teacher-homework-preview"
        data-homework="${escapeHtml(teacherHomework)}">

        ${homeworkContent(teacherHomework, true)}

    </div>
    `
    :
    ""
}

${
    homework
    ?
    `
    <div
        class="lesson-homework-preview"
        data-homework="${escapeHtml(homework)}">

        ${homeworkContent(homework, true)}

    </div>
    `
    :
    ""
}

                            </div>
                        `;
                       
                    }
                );
                 day.innerHTML = html;

                completed++;

const percent =
    Math.round(
        completed / totalDays * 100
    );

document.getElementById(
    "progressBar"
).style.width =
    `${percent}%`;

document.getElementById(
    "loadingText"
).textContent =
    `Laster ${percent}%`;



                
            }
        );
    });
  
    refreshHomeworkPencils();

    requestAnimationFrame(()=>refreshPlanIcons());
    /* Lekseknapper */

    document
        .querySelectorAll(
            ".homework-button:not(.delete-week-holiday):not(.delete-day-holiday)"
        )
        .forEach(
            button => {

                button.onclick =
                    () => {
                        event.stopPropagation();
                        openHomeworkModal(
                            
                            button.dataset.lesson,

                            Number(
                                button.dataset.week
                            ),
                            
                            Number(
                                button.dataset.weekday
                            ),
                            button.dataset.subject,
                            button.dataset.roomName,
                            button.dataset.startTime,
                            button.dataset.classId,
                            button.dataset.blockCourseId || null,
                            button.dataset.lessonTeacher || ''
                        );

                    };

            }
        );


    document
    .querySelectorAll(
        ".lesson-homework-preview"
    )
    .forEach(
        preview => {

            preview.querySelectorAll(".homework-excerpt").forEach(excerpt => {
                excerpt.onclick = event => {
                    event.stopPropagation();
                    openHomeworkViewer(preview.dataset.homework, preview.closest(".lesson"));
                };
                excerpt.onkeydown = event => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault(); excerpt.click();
                    }
                };
            });

        }
    );


    document
.querySelectorAll(
    ".teacher-homework-preview"
)
.forEach(
    preview => {

        preview.querySelectorAll(".homework-excerpt").forEach(excerpt => {
            excerpt.onclick = event => {
                event.stopPropagation();
                openTeacherHomeworkViewer(preview.dataset.homework, preview.closest(".lesson"));
            };
            excerpt.onkeydown = event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault(); excerpt.click();
                }
            };
        });

    }
);
    
    /* Slett friuke */

    document
        .querySelectorAll(
            ".delete-week-holiday"
        )
        .forEach(
            button => {

                button.onclick =
                    async () => {
                        if (!isAdmin()) return;

                        await removeWeekHoliday(

                            Number(
                                button.dataset.week
                            )

                        );

                        location.reload();

                    };

            }
        );

    /* Slett fridag */

    document
        .querySelectorAll(
            ".delete-day-holiday"
        )
        .forEach(
            button => {

                button.onclick =
                    async () => {
                        if (!isAdmin()) return;

                        await removeDayHoliday(

                            Number(
                                button.dataset.week
                            ),

                            Number(
                                button.dataset.weekday
                            )

                        );

                        location.reload();

                    };

            }
        );

        if (!showRooms) {
            document.querySelectorAll(".room").forEach(el => {
                el.classList.add("roomInvisible");
            });
        }

        if (!showTeacherNames) {
            document.querySelectorAll(".teacher").forEach(el => {
            el.classList.add("teacherNameInvisible");
            });
        }
}

export function renderHomework(homework) {

    document
        .querySelectorAll(
            ".homework-card"
        )
        .forEach(
            card => card.remove()
        );

    homework.forEach(item => {

        const selector =

            `.week[data-week="${item.week}"]
             .day[data-day="${item.weekday}"]`;

        const day =
            document.querySelector(
                selector
            );

        if (!day) return;

        const card =
            document.createElement(
                "div"
            );

        card.className =

            "lesson social homework-card";

        card.innerHTML = `

            <div
                class="subject">

                📝 ${item.title}

            </div>

            <div
                class="homework">

                ${item.description}

            </div>

        `;

        day.appendChild(card);
    });
}

function openHomeworkViewer(
    text, lessonCard = null
) {

    if (
        document.getElementById(
            "homeworkViewer"
        )
    ) {
        return;
    }

    document.body.insertAdjacentHTML(

        "beforeend",

        `
        <div
            class="modal"
            id="homeworkViewer">

            <div
                class="homework-viewer-card">

                <h2>

                    📝 Lekser

                </h2>

                <div
                    class="homework-viewer-text">${homeworkContent(String(text ?? "").trim())}</div>

                <button
                    id="closeHomeworkViewer" class="modal-close-icon" type="button" aria-label="Lukk vinduet" title="Lukk">✕</button>

            </div>

        </div>
        `
    );

    attachCardPlanToModal(document.getElementById("homeworkViewer"), lessonCard);

    document
        .getElementById(
            "closeHomeworkViewer"
        )
        .onclick =
        () => {

            document
                .getElementById(
                    "homeworkViewer"
                )
                ?.remove();

        };

}

// Compact teacher homework icons always open the full homework viewer.
// Capture before an invisible preview link can navigate.
document.addEventListener("click", event => {
    const preview = event.target.closest?.(".lesson .teacher-homework-preview, .lesson .lesson-homework-preview");
    if (!preview) return;
    if (!preview.closest(".precise-small") && event.target.closest("a")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const viewer = preview.classList.contains("teacher-homework-preview") ? openTeacherHomeworkViewer : openHomeworkViewer;
    viewer(preview.dataset.homework, preview.closest(".lesson"));
}, true);


const readPrefix = "teacherHomeworkRead:v1:";
function homeworkReadKey(d) {
    const student = localStorage.getItem("studentId");
    if (!student || isTeacher()) return null;
    const now = new Date(), today = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
    const week = Number(d.week), weekday = Number(d.weekday);
    if (!(week >= 1 && week <= 53 && weekday >= 1 && weekday <= 7)) return null;
    const dates = [-1,0,1].map(offset => {
        const jan = new Date(Date.UTC(now.getFullYear()+offset,0,4));
        return +jan + (1-(jan.getUTCDay()||7)+(week-1)*7+weekday-1)*86400000;
    }).sort((a,b)=>Math.abs(a-today)-Math.abs(b-today));
    if (dates[0] < today) return null;
    return readPrefix+JSON.stringify([student,dates[0],d.classId,d.lessonId,d.startTime]);
}
function homeworkPreviewIdentity(preview) {
    return preview.closest(".lesson")?.querySelector(".homework-button[data-lesson]")?.dataset;
}
function refreshUnreadHomework() {
    document.querySelectorAll(".teacher-homework-preview").forEach(preview => {
        const d = homeworkPreviewIdentity(preview);
        let unread = false;
        try {
            const key = d && homeworkReadKey(d);
            unread = !!key && !!preview.dataset.homework && localStorage.getItem(key) !== preview.dataset.homework;
        } catch {}
        preview.classList.toggle("teacher-homework-unread",unread);
    });
}
function markTeacherHomeworkRead(d,text) {
    try {
        const key = d && homeworkReadKey(d);
        if (key && text) localStorage.setItem(key,text);
    } catch {}
    refreshUnreadHomework();
}
window.addEventListener("teacher-homework:read", e => markTeacherHomeworkRead(e.detail,e.detail.text));
const unreadStyle = document.createElement("style");
unreadStyle.textContent = `
.teacher-homework-preview.teacher-homework-unread { position:relative; }
.teacher-homework-preview.teacher-homework-unread::after {
    content:""; position:absolute; right:0; top:0; width:8px; height:8px;
    border-radius:50%; background:#ff1515; z-index:5; pointer-events:none;
}
@media(orientation:landscape) and (max-width:900px) {
    .presis-preview .lesson.precise-small .teacher-homework-preview {pointer-events:auto!important;cursor:pointer;}
    .teacher-homework-preview.teacher-homework-unread::after {width:6px;height:6px;}
}
`;
document.head.appendChild(unreadStyle);
let unreadQueued = false;
function queueUnreadHomework() {
    if (unreadQueued) return;
    unreadQueued = true;
    requestAnimationFrame(()=>{unreadQueued=false;refreshUnreadHomework();});
}
new MutationObserver(queueUnreadHomework).observe(document.body,{childList:true,subtree:true});
window.addEventListener("schedule-view-changed",queueUnreadHomework);
setInterval(queueUnreadHomework,60000);
queueUnreadHomework();

function openTeacherHomeworkViewer(
    text, lessonCard = null
) {

    if (
        document.getElementById(
            "teacherHomeworkViewer"
        )
    ) {
        return;
    }

    document.body.insertAdjacentHTML(

        "beforeend",

        `
        <div
            class="modal"
            id="teacherHomeworkViewer">

            <div
                class="homework-viewer-card">

                <h2>

                    📚 Lærerlekse

                </h2>

                <div
                    class="homework-viewer-text" style="white-space:pre-wrap;overflow-wrap:anywhere">${formatTeacherHomework(String(text ?? "").trim())}</div>

                <button
                    id="closeTeacherHomeworkViewer" class="modal-close-icon" type="button" aria-label="Lukk vinduet" title="Lukk">✕</button>

            </div>

        </div>
        `
    );

    markTeacherHomeworkRead(lessonCard?.querySelector(".homework-button[data-lesson]")?.dataset,text);
    attachCardPlanToModal(document.getElementById("teacherHomeworkViewer"), lessonCard);

    document
        .getElementById(
            "closeTeacherHomeworkViewer"
        )
        .onclick =
        () => {

            document
                .getElementById(
                    "teacherHomeworkViewer"
                )
                ?.remove();

        };
}

if (!document.getElementById("teacher-schedule-styles")) {
 const style=document.createElement("style");style.id="teacher-schedule-styles";
 style.textContent=`.teacher-schedule-day{box-sizing:border-box;max-height:100%;overflow-y:auto}.teacher-schedule-day .teacher-free-gap{display:flex;align-items:center;justify-content:center;margin:5px 0;min-height:24px;box-sizing:border-box}.teacher-schedule-day .teacher-free-gap span{font-size:11px;color:#718298;background:rgba(175,196,220,.13);border:1px solid rgba(155,176,201,.28);border-radius:14px;padding:3px 9px;white-space:nowrap}.teacher-late-start-space{display:flex;align-items:flex-end;justify-content:center;box-sizing:border-box;padding-bottom:7px}.teacher-late-start-space span{font-size:11px;color:#718298;background:rgba(175,196,220,.13);border:1px solid rgba(155,176,201,.28);border-radius:14px;padding:3px 9px;white-space:nowrap}.teacher-empty-day{text-align:center;padding:25px 10px;color:#69788b;font-size:13px}.teacher-class-label{display:inline-block;font-size:.72em;font-weight:600;opacity:.8;margin-left:5px}.teacher-schedule-day .lesson-top .subject{display:flex;align-items:baseline;min-width:0;gap:5px;white-space:nowrap;overflow:hidden}.teacher-schedule-day .teacher-subject-name{display:block;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.teacher-schedule-day .teacher-class-label{flex:0 0 auto;margin-left:0;white-space:nowrap}.teacher-schedule-day .lesson-top .time{flex-shrink:0}`;document.head.appendChild(style);
}


// Oppdater kun kortet som nettopp fikk lekse. Bruk samme formattering og
// klikkbehandling som ved vanlig rendering, uten ny Firestore-lesing.
export function updateHomeworkCard(change, examMap = {}) {
    const {kind, lessonId, week, text = "", classId, blockCourseId, weekday, startTime} = change;
    const weekElements = [...document.querySelectorAll(".week")]
        .filter(el => Number(el.dataset.week) === Number(week));
    for (const weekElement of weekElements) {
        for (const button of weekElement.querySelectorAll(".lesson .homework-button[data-lesson]")) {
            if (kind === "teacher" && blockCourseId) {
                if (button.dataset.blockCourseId !== String(blockCourseId) ||
                    button.dataset.weekday !== String(weekday) ||
                    button.dataset.startTime !== String(startTime)) continue;
            } else {
                if (button.dataset.lesson !== String(lessonId)) continue;
                if (kind === "teacher" && button.dataset.classId !== String(classId)) continue;
            }
            const card = button.closest(".lesson");
            if (!card) continue;
            const previewClass = kind === "teacher" ? "teacher-homework-preview" : "lesson-homework-preview";
            const old = card.querySelector(`.${previewClass}`);
            if (old) old.remove();
            if (text) {
                const preview = document.createElement("div");
                preview.className = previewClass;
                preview.dataset.homework = text;
                preview.innerHTML = homeworkContent(text, true);
                card.appendChild(preview);
                for (const excerpt of preview.querySelectorAll(".homework-excerpt")) {
                    excerpt.onclick = event => {
                        event.stopPropagation();
                        (kind === "teacher" ? openTeacherHomeworkViewer : openHomeworkViewer)(text, card);
                    };
                    excerpt.onkeydown = event => {
                        if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault(); excerpt.click();
                        }
                    };
                }
            }
            if (kind === "student" && !isTeacher()) {
                const key = `${button.dataset.classId}_${lessonId}_${week}`;
                const hasOfficialExam = !!examMap[key]?.exam ||
                    (card.classList.contains("exam-lesson") && !card.classList.contains("personal-assessment-lesson"));
                const personal = !hasOfficialExam && /\b(?:høring|vurdering|prøve)\b/iu.test(text);
                card.classList.toggle("personal-assessment-lesson", personal);
                card.classList.toggle("exam-student", personal ||
                    (card.classList.contains("exam-student") && hasOfficialExam));
                if (!hasOfficialExam) card.classList.toggle("exam-lesson", personal);
            }
        }
    }
}

const blockPinStyle = document.createElement("style");
blockPinStyle.textContent = `
.lesson .subject.subject-with-block-pin {display:flex!important;align-items:center;justify-content:flex-start;min-width:0;overflow:visible!important;}
.lesson .subject-with-block-pin .block-subject-text {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.lesson .subject-with-block-pin .block-exam-pin {flex:0 0 auto!important;}
#blockExamPinViewer .modal-card {padding-top:8px!important;display:flex;flex-direction:column;box-sizing:border-box;width:min(360px,94vw);max-height:90vh;overflow:hidden;}
#blockExamPinViewer .block-pin-header {display:flex;position:relative;align-items:flex-start;justify-content:flex-start;gap:0;flex:none;padding:0 36px 0 0!important;margin:0!important;min-height:0!important;}
#blockExamPinViewer .block-pin-header h3 {display:block!important;margin:0!important;font-size:16px;line-height:1.2;}
#blockExamPinViewer .block-pin-header button {position:absolute!important;top:0;right:0;width:32px!important;min-width:32px;height:32px;padding:0!important;margin:0!important;flex:none;}
#blockExamPinViewer ul {min-height:0;overflow-y:auto;margin:8px 0;padding-left:24px;padding-right:36px;}
.lesson .block-exam-pin {position:static!important;display:inline-flex;align-items:center;gap:2px;vertical-align:middle;margin:0 0 0 4px!important;pointer-events:auto!important;cursor:pointer;font-size:10px!important;line-height:14px;padding:2px 1px!important;border:0!important;border-radius:0;background:transparent!important;color:inherit!important;box-shadow:none!important;min-height:18px;width:auto!important;white-space:nowrap;}
.lesson .block-exam-pin .block-pin-info{font-size:11px;line-height:1;}
.lesson .block-exam-pin:active{opacity:.65;}
@media(orientation:landscape) and (max-width:900px){.lesson .block-exam-pin{font-size:8px!important;line-height:11px;min-height:13px;margin-left:2px!important;gap:1px;padding:0!important;}.lesson .block-exam-pin .block-pin-info{font-size:9px;}}
`;
document.head.appendChild(blockPinStyle);
document.addEventListener("click", event => {
    const pin = event.target.closest?.(".block-exam-pin");
    if (!pin) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (document.getElementById("blockExamPinViewer")) return;
    const titles = JSON.parse(pin.dataset.exams);
    const modal = document.createElement("div");
    modal.id = "blockExamPinViewer";
    modal.className = "modal";
    modal.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-label="Registrerte blokkprøver"><div class="block-pin-header"><h3>Registrerte blokkprøver</h3><button type="button" aria-label="Lukk">✕</button></div><ul>'+titles.map(title=>'<li>'+escapeHtml(title)+'</li>').join("")+'</ul></div>';
    modal.querySelector("button").onclick = () => modal.remove();
    document.body.appendChild(modal);
}, true);
