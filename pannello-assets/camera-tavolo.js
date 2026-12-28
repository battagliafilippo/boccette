(() => {
 const stage=document.getElementById("tableRegion"),view=window.BoccetteTableView;
 if(!stage||!view)return;
 const choice=document.createElement("div");choice.className="cameraChoice";choice.setAttribute("role","group");choice.setAttribute("aria-label","Visuale del tavolo");
 choice.innerHTML='<span>Visuale</span><button type="button" data-view="alto">Dall’alto</button><button type="button" data-view="circolo">Prospettiva</button>';
 stage.before(choice);
 function select(mode){
  stage.dataset.camera=mode;view.setCamera(mode);
  choice.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===mode)));
  requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")));
 }
 choice.addEventListener("click",e=>{const b=e.target.closest("button[data-view]");if(b)select(b.dataset.view);});
 select("alto");
})();
