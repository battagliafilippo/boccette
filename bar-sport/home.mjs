import {accendi} from './crt.mjs';
import {avviaMenu} from './televideo.mjs';
import {render} from './v03.mjs';

const scena=document.getElementById('circolo');
const pagina=document.getElementById('pagina');
const menu=avviaMenu(pagina,scena,render);
function attiva(index){
  if(index===3){
    if(document.fullscreenElement){document.exitFullscreen();return;}
    if(window.opener){window.close();if(window.closed)return;}
    if(window.navigation?.canGoBack){history.back();return;}
    menu.esci();return;
  }
  if(index===2){menu.regolamento();return;}
  if(index===0)menu.gioca();else menu.impostazioni();
}
await accendi(attiva,render);
