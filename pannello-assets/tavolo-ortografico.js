// Disegno ortografico del tavolo. Le sei buche condividono la stessa geometria.
window.BoccetteTopTable = (() => {
  let surface;
  function build(art) {
    const canvas=document.createElement("canvas");canvas.width=700;canvas.height=1300;
    const c=canvas.getContext("2d");
    const wood=c.createLinearGradient(0,0,700,0);
    wood.addColorStop(0,"#512510");wood.addColorStop(.045,"#a84b19");
    wood.addColorStop(.16,"#73300e");wood.addColorStop(.5,"#a44916");
    wood.addColorStop(.84,"#70300f");wood.addColorStop(.96,"#ab501b");wood.addColorStop(1,"#48230f");
    c.fillStyle=wood;c.fillRect(0,0,700,1300);
    let seed=217;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    c.save();c.beginPath();c.rect(0,0,700,1300);c.rect(50,50,600,1200);c.clip("evenodd");
    for(let i=0;i<470;i++){
      const x=rand()*700,y=rand()*1300;
      c.strokeStyle=rand()>.5?"rgba(255,168,75,.18)":"rgba(47,15,4,.22)";
      c.lineWidth=.5+rand()*1.5;c.beginPath();c.moveTo(x,y);
      if(y<50||y>1250)c.bezierCurveTo(x+20,y-3,x+45,y+4,x+85,y);
      else c.bezierCurveTo(x-3,y+25,x+4,y+55,x,y+100);
      c.stroke();
    }c.restore();
    // Panno ricavato dalla texture approvata, senza buche o bordi nell'area campionata.
    c.drawImage(art,100,110,500,430,50,50,600,1200);
    const shade=c.createLinearGradient(50,0,650,0);
    shade.addColorStop(0,"rgba(0,20,7,.28)");shade.addColorStop(.06,"transparent");
    shade.addColorStop(.94,"transparent");shade.addColorStop(1,"rgba(0,20,7,.28)");
    c.fillStyle=shade;c.fillRect(50,50,600,1200);
    c.strokeStyle="#f1ead3";c.lineWidth=2;c.beginPath();c.moveTo(50,650);c.lineTo(650,650);c.stroke();
    const cushion=(x,y,w,h,vertical)=>{
      const g=c.createLinearGradient(x,y,vertical?x+w:x,vertical?y:y+h);
      g.addColorStop(0,"#133d20");g.addColorStop(.32,"#267344");g.addColorStop(.7,"#0e5029");g.addColorStop(1,"#07391c");
      c.fillStyle=g;c.fillRect(x,y,w,h);
    };
    cushion(35,50,15,1200,true);cushion(650,50,15,1200,true);
    cushion(50,35,600,15,false);cushion(50,1250,600,15,false);
    const diamond=(x,y)=>{c.fillStyle="#f5d992";c.beginPath();c.moveTo(x,y-7);c.lineTo(x+5,y);c.lineTo(x,y+7);c.lineTo(x-5,y);c.closePath();c.fill();};
    for(const y of [225,425,875,1075]){diamond(18,y);diamond(682,y);}
    for(const x of [180,350,520]){diamond(x,17);diamond(x,1283);}
    for(const [x,y] of [[50,50],[650,50],[50,650],[650,650],[50,1250],[650,1250]]){
      const r=600*.031/1.27;
      const ring=c.createLinearGradient(x-23,y-23,x+23,y+23);
      ring.addColorStop(0,"#fff0aa");ring.addColorStop(.35,"#c99139");ring.addColorStop(.68,"#78501f");ring.addColorStop(1,"#e8bf68");
      c.fillStyle=ring;c.beginPath();c.arc(x,y,r+6,0,Math.PI*2);c.fill();
      c.fillStyle="#4a2d15";c.beginPath();c.arc(x,y,r+2,0,Math.PI*2);c.fill();
      const well=c.createRadialGradient(x+3,y+5,1,x,y,r);
      well.addColorStop(0,"#030605");well.addColorStop(.75,"#080e0b");well.addColorStop(1,"#26352a");
      c.fillStyle=well;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    return canvas;
  }
  return {build,draw(ctx,art,w,h){if(!surface)surface=build(art);ctx.drawImage(surface,0,0,w,h);}};
})();
