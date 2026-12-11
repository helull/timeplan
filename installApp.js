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
    document.body.append(dialog);
    if(ios){
      dialog.innerHTML='<h2>Installer som app</h2><p>1. Trykk Del i Safari.</p><p>2. Velg Legg til på Hjem-skjerm og åpne som nettapp dersom valget vises.</p><p>3. Åpne appen fra Hjem-skjermen med en gang.</p><p id="installStatus">Trykk Klar når du har lest veiledningen.</p><button type="button" id="installReady">Klar</button> <button type="button" id="installClose">Lukk</button>';
      dialog.querySelector("#installClose").onclick=()=>dialog.close();
      dialog.querySelector("#installReady").onclick=async()=>{
        const b=dialog.querySelector("#installReady"),status=dialog.querySelector("#installStatus");b.disabled=true;
        try{const {prepareInstallTransfer}=await import("./installTransfer.js");await prepareInstallTransfer();dialog.close();}
        catch(e){status.textContent="Kunne ikke klargjøre elevprofilen. Prøv igjen.";b.disabled=false;}
      };
    }else dialog.querySelector("button").onclick = () => dialog.close();
    dialog.addEventListener("close", () => dialog.remove(), {once:true});
    dialog.showModal();
  };
  window.isTimeplanInstalled = installed;
})();