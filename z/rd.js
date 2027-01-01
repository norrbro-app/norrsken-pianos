/* Reconstitue un source exact (UTF-8) depuis les morceaux base64, puis l'execute. */
function __dec(s){
  var bin = atob(s), u = new Uint8Array(bin.length), i;
  for(i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(u);
}
(function(){
  var src = __dec(self.__R); delete self.__R;
  if(src.length !== 50779) throw Error("reglages incomplet (" + src.length + ")");
  (0, eval)(src);
})();
