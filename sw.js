'use strict';
// Versione e percorsi inseriti dal costruttore della distribuzione pubblica.
const prefix='boccette-pages-',cacheName=prefix+'0bcb9dd566cb6992';
const files=[
  "app.webmanifest",
  "bar-sport/circolo.jpg",
  "bar-sport/competizioni.mjs",
  "bar-sport/crt.mjs",
  "bar-sport/home.css",
  "bar-sport/home.mjs",
  "bar-sport/mirino.js",
  "bar-sport/one-touch.js",
  "bar-sport/pausa.css",
  "bar-sport/pausa.mjs",
  "bar-sport/previsione.js",
  "bar-sport/progressi.mjs",
  "bar-sport/prove.mjs",
  "bar-sport/puntamento.js",
  "bar-sport/ripresa.mjs",
  "bar-sport/rotella.css",
  "bar-sport/rotella.js",
  "bar-sport/sessione.mjs",
  "bar-sport/tavolo-v06.css",
  "bar-sport/televideo.mjs",
  "bar-sport/tipi.css",
  "bar-sport/turno.mjs",
  "bar-sport/v03-dati.mjs",
  "bar-sport/v03.mjs",
  "boccette-detached-physics.js",
  "boccette-multi-browser.js",
  "boccette-pin-physics.js",
  "boccette-rules.js",
  "cpu.js",
  "engine-multi-browser.js",
  "icone/boccette-180.png",
  "icone/boccette-192.png",
  "icone/boccette-32.png",
  "icone/boccette-512.png",
  "icone/boccette-maskable.png",
  "index.html",
  "pannello-assets/ambientazione-circolo-v1.css",
  "pannello-assets/ambientazione-circolo-v1.jpg",
  "pannello-assets/ambientazione-circolo-v2.png",
  "pannello-assets/aree-gioco.css",
  "pannello-assets/aree-gioco.js",
  "pannello-assets/articoli.js",
  "pannello-assets/avvio-interfaccia.js",
  "pannello-assets/camera-tavolo.css",
  "pannello-assets/camera-tavolo.js",
  "pannello-assets/caricamento-tavolo.css",
  "pannello-assets/leggi-regola.js",
  "pannello-assets/logo-segnapunti.jpg",
  "pannello-assets/menu-partita.css",
  "pannello-assets/pavimento-circolo.svg",
  "pannello-assets/pavimento-pietra-v1.png",
  "pannello-assets/proiezione-tavolo.js",
  "pannello-assets/resi-bocce.js",
  "pannello-assets/scelte-partita.css",
  "pannello-assets/scelte-partita.js",
  "pannello-assets/schermata-partita.css",
  "pannello-assets/schermata-partita.js",
  "pannello-assets/segnapunti-specchio.css",
  "pannello-assets/spazio-partita.css",
  "pannello-assets/stabilita-partita.css",
  "pannello-assets/tavolo-circolo-v1.jpg",
  "pannello-assets/tavolo-circolo.css",
  "pannello-assets/tavolo-fotografico-alto.jpg",
  "pannello-assets/tavolo-ortografico.js",
  "pannello-assets/viewport-partita.js",
  "pool-physics-adapter.js",
  "pool-physics.js",
  "tavolo.html"
];
const base=self.registration.scope;
const known=new Set(files.map(x=>new URL(x,base).href));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>
    cache.addAll(files.map(x=>new Request(new URL(x,base),{cache:'reload'})))));
});
// Attendere che la partita della versione precedente sia chiusa prima di aggiornare.
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(base))return;
  const path=new URL(req.url);
  path.search='';path.hash='';
  const key=path.href===base?new URL('index.html',base).href:path.href;
  if(!known.has(key))return;
  event.respondWith(caches.open(cacheName).then(cache=>cache.match(key)).then(hit=>hit||fetch(req)));
});
