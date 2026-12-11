(() => {
  let pending;
  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); pending = e; });
  window.addEventListener("appinstalled", () => { pending = null; document.getElementById("installTimeplan")?.remove(); });
  window.installTimeplan = async () => {
    if (installed()) return;
    if (pending) { const prompt = pending; pending = null; await prompt.prompt(); return; }
    if(document.getElementById("installGuide")) return;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
    const dialog = document.createElement("dialog");
    dialog.id="installGuide";
    dialog.style.cssText = "width:min(90vw,400px);box-sizing:border-box;border:0;border-radius:16px;padding:20px";
    dialog.innerHTML = '<h2>Installer Min Timeplan</h2><p><b>iPhone:</b> Åpne i Safari, trykk Del og velg Legg til på Hjem-skjerm.</p><p><b>Android:</b> Åpne Chrome-menyen og velg Installer app eller Legg til på startskjermen.</p><p><b>PC:</b> Se etter installasjonsvalget i nettleserens adresselinje eller meny.</p><p>Ikke registrer deg på nytt dersom elevprofilen ikke følger med.</p><button type="button">Lukk</button>';
    if (ios && new URLSearchParams(location.search).get("installtest")==="1") {
      document.getElementById("toolsModal")?.remove();
      dialog.innerHTML='<h2>Installer Min Timeplan – test</h2><p>Finn Del og Legg til på Hjem-skjerm i Safari. Når du er klar, trykk knappen nedenfor. Installer og åpne appen innen 30 sekunder.</p><button type="button">Klar</button> <button type="button" id="cancelInstallTrial">Lukk</button><p role="status"></p>';
      document.body.append(dialog);
      const button=dialog.querySelector("button"),status=dialog.querySelector("[role=status]");
      dialog.querySelector("#cancelInstallTrial").onclick=()=>dialog.close();
      button.onclick=async()=>{button.disabled=true;status.textContent="Klargjør …";const timer=setTimeout(()=>{if(dialog.open)status.textContent="Databasen bruker lang tid. Du kan lukke vinduet.";},8000);try{if(!await (await import("./installTransfer.js?v=trial1")).prepareInstallTransfer())throw Error("Logg inn som elev først.");status.textContent="Klar! Installer og åpne appen nå.";}catch(e){status.textContent=e.message;button.disabled=false;}finally{clearTimeout(timer);}};
      dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();return;
    }
    document.body.append(dialog);
    dialog.querySelector("button").onclick = () => dialog.close();
    dialog.addEventListener("close", () => dialog.remove(), {once:true});
    dialog.showModal();
  };
  window.isTimeplanInstalled = installed;
})();