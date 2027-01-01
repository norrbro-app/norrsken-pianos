/* Reconstitue le programme, enlève le plafond de 150 Mo, pose Reg.norm, puis l'exécute. */
function __dec(s){
  var bin = atob(s), u = new Uint8Array(bin.length), i;
  for(i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(u);
}
(function(){
  var src = __dec(self.__A); delete self.__A;
  if(typeof Reg==="object" && typeof Reg.norm!=="function") Reg.norm=function(b){var u=b instanceof Uint8Array?b:Uint8Array.from(b||[]);if(u.length>=4096)return u;var o=new Uint8Array(4096);o.set(u);return o};
  function une(a,b){var i=src.indexOf(a);if(i<0||src.indexOf(a,i+a.length)>=0)throw Error("correctif mémoire introuvable");src=src.slice(0,i)+b+src.slice(i+a.length)}
  une("if(mem>150*1024*1024){bad.push(nomFichier(f.name)+' — trop de sons pour la mémoire');ouvLigne(bad.at(-1),false);continue}","");
  une("if(mem>150*1024*1024)throw Error('pleine');","");
  une("if(/pleine|trop gros/.test(e.message||'')){ouvLigne('Mémoire pleine : le reste du backup n\\'est pas gardé.',false);break}","if(/quota|full|stockage|Mémoire du navigateur pleine/i.test(String(e&&e.name||'')+' '+String(e&&e.message||''))){ouvLigne('Mémoire du navigateur pleine : le reste du backup n\\'est pas gardé. Les sons déjà lus restent.',false);break}");
  une("{const a=l[0];if(a)load(a)}","try{const a=l[0];if(a)load(a)}catch(e){ouvLigne((e&&e.message)||'programme non affiché',false)}");
  (0, eval)(src);
})();
