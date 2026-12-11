import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";
import { signInStudent, signInStaff } from "./secureAuth.js";
import {
    submitTeacherRequest
}
from "./teacherRequestService.js";

import {
    teacherApproved
}
from "./teacherService.js";

import {
    sendMagicLink
}
from "./authService.js";

import {
    studentExists,
    createStudent
}
from "./studentService.js";

import {
    loadClasses
}
from "./classService.js?v=20261211-login3";

import {
    teacherExists
}
from "./teacherService.js";

import {
    loginTeacher
}
from "./teacher.js";

export async function showRegister() {
    if(document.getElementById("registerScreen")) return;
    const overlay = document.getElementById("loadingOverlay");
    if(overlay){overlay.hidden=true;overlay.style.display="none";overlay.style.pointerEvents="none";}

    document.body.insertAdjacentHTML(

        "beforeend",

        `
        <div
            class="register-screen"
            id="registerScreen">

            <div
                class="register-card">

                <h2>
                    Velkommen
                </h2>

                <input
                    id="nameInput"
                    placeholder="Navn">

                <style>
                #registerScreen .reg-groups{display:flex;justify-content:center;align-items:flex-start;gap:clamp(8px,3vw,20px);margin:12px 0}
                #registerScreen .reg-column{display:flex;flex-direction:column;align-items:center;gap:5px}
                #registerScreen .reg-column button,#registerScreen .reg-classes button{width:auto;min-width:0;max-width:100%;margin:0;padding:8px 10px;height:38px;box-sizing:border-box;min-height:38px;font-size:14px;white-space:nowrap;box-shadow:none}
                #registerScreen .reg-column svg{width:25px;height:25px;stroke:currentColor;fill:none;stroke-width:1.7}
                #registerScreen .reg-classes{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:8px 0}
                #registerScreen button[aria-pressed="true"]{outline:2px solid #2563eb;outline-offset:2px}
                #registerScreen #startButton:disabled{opacity:.45}
                </style>
                <select id="classSelect" hidden style="display:none"></select>
                <div class="reg-groups">
                  <div class="reg-column"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7"/></svg><b>SSP</b><button data-group="0" type="button">VG1 SSP</button><button data-group="1" type="button">VG2 SSP</button><button data-group="2" type="button">VG3 SSP</button></div>
                  <div class="reg-column"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg><b>IB</b><span aria-hidden="true" style="height:38px"></span><button data-group="6" type="button">IB2</button><button data-group="7" type="button">IB3</button></div>
                  <div class="reg-column"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3l7 7-4 4-3-3-9 10-3-3 10-9-3-3z"/></svg><b>YF</b><button data-group="3" type="button">VG1 YF</button><button data-group="4" type="button">VG2 YF</button></div>

                </div>
                <div id="regOther" class="reg-classes"></div>
                <div id="regClasses" class="reg-classes"></div>
                <div id="regSelected" role="status" style="text-align:center;font-size:14px"></div>
                <button id="startButton" disabled>Fortsett</button>
                <div style="border-top:1px solid #cbd5e1;margin:16px 0 0;padding-top:12px;text-align:center"><button id="teacherLoginButton" type="button" style="width:auto;min-width:0;margin:0;padding:8px 14px;font-size:14px;box-shadow:none">Lærerinnlogging</button></div>

            </div>

        </div>
        `
    );

    const teacherButton =
    document.getElementById(
        "teacherLoginButton"
    );

teacherButton.addEventListener("click", () => {
    if (document.getElementById("staffLoginDialog")) return;
    const dialog = document.createElement("dialog");
    dialog.id = "staffLoginDialog";
    dialog.style.cssText = "position:fixed;inset:0;margin:auto;width:min(92vw,400px);max-height:90dvh;overflow:auto;box-sizing:border-box;border:0;border-radius:18px;padding:24px;background:white;color:#172033;box-shadow:0 18px 60px #0003";
    dialog.innerHTML = `
        <form id="staffLoginForm" style="display:grid;gap:12px">
            <button type="button" id="staffClose" aria-label="Avbryt" style="position:absolute;right:12px;top:8px;width:36px;height:36px;margin:0;padding:0;background:transparent;color:#64748b;box-shadow:none;font-size:26px">×</button>
            <h2 id="staffTitle" style="margin:0 30px 8px 0">Lærerinnlogging</h2>
            <label id="staffNameLabel" hidden>Fullt navn<input id="staffName" autocomplete="name" maxlength="120" style="display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #cbd5e1;border-radius:8px;margin-top:5px;font-size:16px"></label>
            <label>E-postadresse<input id="staffEmail" type="email" autocomplete="username" required style="display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #cbd5e1;border-radius:8px;margin-top:5px;font-size:16px"></label>
            <label>Passord<input id="staffPassword" type="password" autocomplete="current-password" required style="display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #cbd5e1;border-radius:8px;margin-top:5px;font-size:16px"></label>
            <label id="staffRepeatLabel" hidden>Gjenta passord<input id="staffRepeat" type="password" autocomplete="new-password" style="display:block;width:100%;box-sizing:border-box;padding:12px;border:1px solid #cbd5e1;border-radius:8px;margin-top:5px;font-size:16px"></label>
            <p id="staffStatus" role="status" style="margin:0"></p>
            <button type="submit" style="margin:0;padding:12px;box-shadow:none">Logg inn</button>
            <button type="button" id="staffRegister" style="margin:0;padding:12px;box-shadow:none">Registrer lærer</button>
            <button type="button" id="staffForgot" style="margin:0;padding:8px;background:transparent;color:#475569;box-shadow:none;font-size:14px;text-decoration:underline">Glemt passord?</button>
        </form>`;
    let registering = false;
    const login = dialog.querySelector('[type="submit"]');
    const register = dialog.querySelector("#staffRegister");
    function setMode(value) {
        registering = value;
        dialog.querySelector("#staffTitle").textContent = value ? "Registrer lærer" : "Lærerinnlogging";
        dialog.querySelector("#staffNameLabel").hidden = !value;
        dialog.querySelector("#staffRepeatLabel").hidden = !value;
        dialog.querySelector("#staffName").required = value;
        dialog.querySelector("#staffRepeat").required = value;
        dialog.querySelector("#staffPassword").autocomplete = value ? "new-password" : "current-password";
        dialog.querySelector("#staffForgot").hidden = value;
        dialog.querySelector("#staffStatus").textContent = "";
        login.textContent = value ? "Send registrering" : "Logg inn";
        register.textContent = value ? "Allerede registrert? Logg inn" : "Ny lærer? Registrer deg";
        login.style.cssText += ";background:#2563eb;color:white;border:1px solid #2563eb;width:100%";
        register.style.cssText += ";background:transparent;color:#2563eb;border:0;font-size:14px;width:100%";
    }
    setMode(registering);
    document.body.append(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    dialog.addEventListener("cancel", event => { if (dialog.querySelector('[type="submit"]').disabled) event.preventDefault(); });
    dialog.querySelector("#staffClose").onclick = () => dialog.close();
    dialog.querySelector("#staffForgot").onclick = () => {
        const email = dialog.querySelector("#staffEmail");
        if (!email.reportValidity()) return;
        const subject = "Timeplan – glemt passord";
        const body = "Hei! Jeg har glemt passordet til timeplanen.\n\nE-postadresse: " + email.value.trim() + "\nNavn: \n\nVennligst hjelp meg med å gjenopprette innloggingen.";
        const recoveryUrl = new URL("./admin.html", location.href);
        recoveryUrl.searchParams.set("recovery", email.value.trim().toLowerCase());
        const status = dialog.querySelector("#staffStatus");
        status.style.color = "#475569";
        status.textContent = "Send den ferdig utfylte e-posten i e-postprogrammet ditt. Ikke oppgi passord.";
        location.href = "mailto:helge_ullern@yahoo.com?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body + "\n\nAdministrator: " + recoveryUrl.href);
    };
    dialog.querySelector("form").onsubmit = async event => {
        event.preventDefault();
        dialog.querySelector("#staffStatus").textContent = "";
        if (registering) { await submitRegistration(); return; }
        const controls = [...dialog.querySelectorAll('button')];
        controls.forEach(b => b.disabled = true);
        try {
            const credential = await signInWithEmailAndPassword(auth, dialog.querySelector("#staffEmail").value.trim(), dialog.querySelector("#staffPassword").value);
            const role = await getDoc(doc(db, "userRoles", credential.user.uid));
            if (!role.exists()) { location.reload(); return; }
            const identity = await signInStaff(dialog.querySelector("#staffEmail").value, dialog.querySelector("#staffPassword").value);
            localStorage.setItem("staffHasLoggedIn", "true");
            loginTeacher(identity.teacherId);
            location.reload();
        } catch (error) {
            dialog.querySelector("#staffStatus").style.color = "#b91c1c";
            dialog.querySelector("#staffStatus").textContent = "Kunne ikke logge inn. Kontroller e-postadresse og passord. Er du ny lærer, velg «Registrer deg».";
            console.error("Lærerinnlogging mislyktes:", error.code || error.message);
        } finally { controls.forEach(b => b.disabled = false); }
    };
    register.onclick = () => setMode(!registering);
    async function submitRegistration() {
        const email = dialog.querySelector("#staffEmail").value.trim().toLowerCase();
        const password = dialog.querySelector("#staffPassword").value;
        const status = dialog.querySelector("#staffStatus");
        if (!/^[^\s@]+@afk\.no$/.test(email) || password.length < 6) {
            status.textContent = "Oppgi AFK-adresse og et passord på minst seks tegn."; return;
        }
        const name = dialog.querySelector("#staffName").value.trim();
        if (!name || name.length > 120) { status.textContent = "Oppgi fullt navn."; return; }
        if (password !== dialog.querySelector("#staffRepeat").value) { status.textContent = "Passordene er ikke like."; return; }
        const controls = [...dialog.querySelectorAll("button")];
        controls.forEach(b => b.disabled = true);
        let keepSession = false;
        try {
            let credential;
            try { credential = await createUserWithEmailAndPassword(auth, email, password); }
            catch (error) {
                if (error.code !== "auth/email-already-in-use") throw error;
                credential = await signInWithEmailAndPassword(auth, email, password);
            }
            const uid = credential.user.uid;
            const role = await getDoc(doc(db, "userRoles", uid));
            if (role.exists()) { status.textContent = "Kontoen er allerede godkjent. Bruk Logg inn."; return; }
            const ref = doc(db, "teacherRequests", uid);
            if (!(await getDoc(ref)).exists()) await setDoc(ref, {name, email:credential.user.email, approved:false, createdAt:serverTimestamp()});
            keepSession = true;
            location.reload();
        } catch (error) {
            status.textContent = "Registrering mislyktes. Kontroller opplysningene eller kontakt administrator.";
            console.error(error.code || error.message);
        } finally {
            if (!keepSession) {
                if (auth.currentUser && !auth.currentUser.isAnonymous) await signOut(auth);
                await signInStudent();
            }
            dialog.querySelector("#staffPassword").value = "";
            dialog.querySelector("#staffRepeat").value = "";
            controls.forEach(b => b.disabled = false);
        }
    }
    dialog.showModal();
});

    const classSelect =
        document.getElementById(
            "classSelect"
        );

    const status = document.getElementById("regSelected");
    status.textContent = "Henter klasser …";
    let classes;
    try {
        await signInStudent();
        classes = await loadClasses();
        status.textContent = "";
    } catch (error) {
        console.error("Klasseinnlasting mislyktes", error);
        status.textContent = "Kunne ikke hente klasser (" + (error.code || error.message || "ukjent feil") + "). Lærerinnlogging er fortsatt tilgjengelig.";
        const retry = document.createElement("button");
        retry.type = "button"; retry.textContent = "Prøv igjen";
        retry.onclick = () => location.reload();
        status.append(document.createElement("br"), retry);
        return;
    }

    classes.forEach(item => {

        const option =
            document.createElement(
                "option"
            );

        option.value =
            item.id;

        option.textContent =
            item.name;

        classSelect.appendChild(
            option
        );

    });

    const startButton =
        document.getElementById(
            "startButton"
        );

    classSelect.selectedIndex = -1;
    const groupOf = id => /^(2IB|IB2)/i.test(id) ? 6 : /^(3IB|IB3)/i.test(id) ? 7 : /^3PBA$/i.test(id) ? 2 : /^[123]ST/i.test(id) ? Number(id[0])-1 : /^[12]/.test(id) ? Number(id[0])+2 : 5;
    const groups = [...document.querySelectorAll("#registerScreen [data-group]")];
    if (classes.some(c => groupOf(String(c.id)) === 5)) {
        const other = document.createElement("button");
        other.type = "button"; other.textContent = "Andre klasser"; other.dataset.group = "5";
        document.getElementById("regOther").append(other); groups.push(other);
    }
    const classButtons = document.getElementById("regClasses");
    const selected = document.getElementById("regSelected");
    let activeGroup = null;
    for (const button of groups) {
        button.setAttribute("aria-pressed","false");
        button.addEventListener("click", () => {
            const g = Number(button.dataset.group);
            activeGroup = activeGroup === g ? null : g;
            groups.forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.group) === activeGroup)));
            classSelect.selectedIndex = -1; startButton.disabled = true; selected.textContent = "";
            classButtons.replaceChildren();
            if (activeGroup === null) return;
            const matches = classes.filter(c => groupOf(String(c.id)) === activeGroup).sort((a,b) => String(a.name || a.id).localeCompare(String(b.name || b.id), "en", {numeric:true}));
            if ((activeGroup === 6 || activeGroup === 7) && matches.length === 1) {
                classSelect.value = matches[0].id;
                selected.textContent = "Valgt klasse: " + matches[0].name;
                startButton.disabled = false;
                return;
            }
            if (!matches.length) { classButtons.textContent = "Ingen klasser"; return; }
            for (const item of matches) {
                const choice = document.createElement("button");
                choice.type = "button"; choice.textContent = item.name; choice.setAttribute("aria-pressed","false");
                choice.onclick = () => {
                    classSelect.value = item.id;
                    for (const b of classButtons.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b===choice));
                    selected.textContent = "Valgt klasse: " + item.name;
                    startButton.disabled = false;
                };
                classButtons.append(choice);
            }
        });
    }

    startButton.addEventListener(

        "click",

        async () => {

            const name =

                document
                .getElementById(
                    "nameInput"
                )
                .value
                .trim();

            if (!name) {

                alert(
                    "Skriv inn navn"
                );

                return;
            }

            const selectedClass =

                document
                .getElementById(
                    "classSelect"
                )
                .value;

            if (!selectedClass) { alert("Velg klasse"); return; }
            try {
            const studentId =

                (await signInStudent()).uid;

            const exists =

                await studentExists(
                    studentId
                );

            if (exists) {

                alert(
                    "Navnet finnes allerede i denne klassen."
                );

                return;
            }

            await createStudent(

                studentId,
                name,
                selectedClass

            );

            localStorage.setItem(
                "userType",
                "student"
            );

            localStorage.setItem(
                "studentName",
                name
            );

            localStorage.setItem(
                "classId",
                selectedClass
            );

            localStorage.setItem(
                "studentId",
                studentId
            );

            location.reload();
            } catch (error) { alert("Kunne ikke registrere elev. Prøv igjen."); }
        }

    );


}
