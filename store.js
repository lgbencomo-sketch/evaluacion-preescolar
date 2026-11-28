/* Almacenamiento para el sitio fuera de Claude.
   Imita la parte de la API window.claude.use("db") que usan las páginas y guarda en:
   1) este dispositivo (localStorage), siempre;
   2) la hoja de Google del examinador, a través de un Apps Script (config.js → SHEET_URL).
   Escribir no necesita clave (padres y maestros pueden enviar). Leer resultados de otros
   dispositivos requiere la clave de acceso, que se escribe una vez en Inicio → Configuración. */
(function(){
  "use strict";
  var KIND=(document.currentScript&&document.currentScript.dataset.kind)||"general";
  var URL_=(window.FE_CONFIG&&window.FE_CONFIG.SHEET_URL)||"";
  var LS="fe_"+KIND+"_", QKEY="fe_queue", KEYK="fe_access_key";
  function ls(k,v){try{if(v===undefined){var s=localStorage.getItem(k);return s?JSON.parse(s):null}localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}}
  function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,10)}
  function key(){try{return localStorage.getItem(KEYK)||""}catch(e){return ""}}

  var listeners={};
  function local(coll){return ls(LS+coll)||{}}
  function putLocal(coll,id,doc){var m=local(coll);m[id]=doc;ls(LS+coll,m)}
  function emit(coll){(listeners[coll]||[]).forEach(function(l){l.fire()})}

  function send(item){
    if(!URL_)return Promise.reject(new Error("sin_url"));
    return fetch(URL_,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(item)})
      .then(function(r){return r.json()}).then(function(j){if(!j||!j.ok)throw new Error((j&&j.error)||"error");return j});
  }
  function enqueue(item){var q=ls(QKEY)||[];q=q.filter(function(x){return !(x.kind===item.kind&&x.coll===item.coll&&x.id===item.id)});q.push(item);ls(QKEY,q)}
  var flushing=false;
  function flush(){if(flushing||!URL_)return;var q=ls(QKEY)||[];if(!q.length)return;flushing=true;
    var item=q[0];send(item).then(function(){var r=(ls(QKEY)||[]).filter(function(x){return !(x.kind===item.kind&&x.coll===item.coll&&x.id===item.id)});ls(QKEY,r);flushing=false;flush()})
      .catch(function(){flushing=false})}
  window.addEventListener("online",flush);setInterval(flush,30000);setTimeout(flush,1500);

  function write(coll,id,doc){putLocal(coll,id,doc);var item={op:"put",kind:KIND,coll:coll,id:id,doc:doc};enqueue(item);flush();emit(coll);return Promise.resolve()}

  function remote(coll){var k=key();if(!URL_||!k)return Promise.resolve(null);
    return fetch(URL_+"?kind="+encodeURIComponent(KIND)+"&coll="+encodeURIComponent(coll)+"&key="+encodeURIComponent(k)).then(function(r){return r.json()})
      .then(function(j){if(!j||!j.ok)throw new Error((j&&j.error)||"error");var m=local(coll);(j.rows||[]).forEach(function(r){m[r.id]=r.doc});ls(LS+coll,m);return true})}

  function snap(coll,orderField,dir){var m=local(coll);var docs=Object.keys(m).map(function(id){var d=m[id];return {id:id,exists:true,data:function(){return d}}});
    if(orderField)docs.sort(function(a,b){var x=a.data()[orderField],y=b.data()[orderField];return (x<y?-1:x>y?1:0)*(dir==="desc"?-1:1)});
    return {docs:docs,size:docs.length,empty:!docs.length,docChanges:function(){return []},metadata:{fromCache:true,hasPendingWrites:false}}}

  function docRef(coll,id){return {id:id,set:function(d){return write(coll,id,d)},update:function(d){var cur=local(coll)[id]||{};return write(coll,id,Object.assign({},cur,d))},
    get:function(){var d=local(coll)[id];return Promise.resolve({id:id,exists:!!d,data:function(){return d}})}}}
  function query(coll,orderField,dir){return {
    orderBy:function(f,d){return query(coll,f,d)},
    get:function(){return remote(coll).catch(function(){}).then(function(){return snap(coll,orderField,dir)})},
    onSnapshot:function(next){var l={fire:function(){try{next(snap(coll,orderField,dir))}catch(e){console.log(e)}}};(listeners[coll]=listeners[coll]||[]).push(l);
      l.fire();remote(coll).then(function(ok){if(ok)l.fire()}).catch(function(e){console.log("lectura remota",e)});
      return function(){listeners[coll]=(listeners[coll]||[]).filter(function(x){return x!==l})}}}}
  var db={collection:function(coll){var q=query(coll);q.add=function(d){var id=uid();return write(coll,id,d).then(function(){return docRef(coll,id)})};q.doc=function(id){return docRef(coll,id||uid())};return q},
    doc:function(path){var p=path.split("/");return docRef(p[0],p[1])}};

  var downloads={save:function(o){return new Promise(function(res){var blob=o.data instanceof Blob?o.data:new Blob([o.data]);var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=o.filename||"datos.csv";document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();res()},500)})}};

  window.claude={use:function(name){return Promise.resolve(name==="db"?db:name==="downloads"?downloads:null)}};
  window.FE_STORE={setKey:function(k){try{localStorage.setItem(KEYK,k)}catch(e){}},getKey:key,hasUrl:function(){return !!URL_},pending:function(){return (ls(QKEY)||[]).length},
    test:function(k){if(!URL_)return Promise.resolve({ok:false,error:"sin_url"});return fetch(URL_+"?ping=1&key="+encodeURIComponent(k)).then(function(r){return r.json()}).catch(function(){return {ok:false,error:"red"}})},flush:flush};
})();
