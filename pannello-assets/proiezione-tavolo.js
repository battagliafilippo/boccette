// Proiezione del piano di gioco sul primo fondale. Le coordinate del motore restano in metri.
window.BoccetteTableView=(()=>{
  const image=new Image(), crop={x:0,y:165,w:738,h:837};
  let width=1,height=1,ready=false,camera="alto",topReady=false; const topImage=new Image();
  // Due metà condividono la linea centrale e i centri delle buche laterali.
  const upper=[[151,244],[584,244],[626,540],[109,540]];
  const lower=[[109,540],[626,540],[662,920],[76,920]];
  function solve(corners){
    const p=corners.map(([x,y])=>[(x-crop.x)/crop.w*width,(y-crop.y)/crop.h*height]);
    const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=p;
    const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3;
    const dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
    const det=dx1*dy2-dx2*dy1;
    const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
    return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h];
  }
  let matrices=[solve(upper),solve(lower)];
  function project(x,y){
    if(camera==="alto")return {x:(50+600*x/1.27)/700*width,y:(1250-1200*y/2.54)/1300*height};
    const u=x/1.27,t=(1-y/2.54)*2,part=t<=1?0:1,v=t-part;
    const [a,b,c,d,e,f,g,h]=matrices[part],k=g*u+h*v+1;
    return {x:(a*u+b*v+c)/k,y:(d*u+e*v+f)/k};
  }
  function unproject(x,y){
    if(camera==="alto")return {x:((x/width*700-50)/600)*1.27,y:((1250-y/height*1300)/1200)*2.54};
    const mid=(540-crop.y)/crop.h*height,part=y<=mid?0:1;
    const [a,b,c,d,e,f,g,h]=matrices[part],A=a-x*g,B=b-x*h,C=x-c,D=d-y*g,E=e-y*h,F=y-f,det=A*E-B*D;
    const u=(C*E-B*F)/det,v=(A*F-C*D)/det;
    return {x:u*1.27,y:(1-(v+part)/2)*2.54};
  }
  image.onload=()=>{ready=true;if(window.onTableArtReady)window.onTableArtReady();};
  image.src=new URL('./tavolo-circolo-v1.jpg',document.currentScript.src).href;
  topImage.onload=()=>{topReady=true;if(window.onTableArtReady)window.onTableArtReady();}; topImage.src=new URL("./tavolo-fotografico-alto.jpg",document.currentScript.src).href;
  return {setCamera(value){camera=value==="circolo"?"circolo":"alto";},resize(w,h){width=w;height=h;matrices=[solve(upper),solve(lower)];},project,unproject,
    draw(ctx){if(camera==="alto"){if(topReady)ctx.drawImage(topImage,0,0,width,height);return;}if(ready)ctx.drawImage(image,crop.x,crop.y,crop.w,crop.h,0,0,width,height);},
    sizeAt(x,y){const a=project(x,y),b=project(x+.001,y);return Math.hypot(b.x-a.x,b.y-a.y)/.001;},
    get ready(){return camera==="alto"?topReady:ready;}};
})();
