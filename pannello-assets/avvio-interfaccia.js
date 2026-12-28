// La partita viene avviata dalla preparazione esplicita.
// Il caricamento della pagina aggiorna soltanto le dimensioni.
window.addEventListener("load",()=>window.dispatchEvent(new Event("resize")),{once:true});
