(function(){var B='%BASE%',W=window.Worker;
function at(u){u=String(u);return u[0]==='/'&&u[1]!=='/'&&u!==B&&u.indexOf(B+'/')!==0?B+u:u}
window.demoGo=function(u){this.location.assign(at(u))};
Object.defineProperty(window,'demoHref',{set:function(u){location.href=at(u)}});
window.Worker=function(u,o){return new W(at(u),o)};window.Worker.prototype=W.prototype;
var P=HTMLIFrameElement.prototype,A=P.setAttribute,D=Object.getOwnPropertyDescriptor(P,'src');
P.setAttribute=function(k,v){return A.call(this,k,String(k).toLowerCase()==='src'?at(v):v)};
Object.defineProperty(P,'src',{configurable:true,enumerable:true,get:D.get,set:function(v){D.set.call(this,at(v))}});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="/"]');if(a)a.setAttribute('href',at(a.getAttribute('href')))},true);
var s=navigator.serviceWorker;if(!s)return;
try{var L=localStorage,d={'prism-calendar-view':'day','prism-calendar-view-type':'day','prism-new-look-offer-dismissed':'1','prism-chores-group-by-user':'true','prism-wallpaper-interval':'3600','prism-screensaver-outlines':'off','prism-screensaver-motion':'fireworks','prism-screensaver-motion-v2':'1'};for(var k in d)if(L.getItem(k)===null)L.setItem(k,d[k])}catch{}
sessionStorage.demoTries=0;
function put(c){document.cookie=c.name+'='+(c.value===null?'; max-age=0':encodeURIComponent(c.value))+'; path='+B+'/'}
s.addEventListener('message',function(e){if(e.data&&e.data.demoCookie)put(e.data.demoCookie)});
function beat(){if(s.controller)s.controller.postMessage('here',[new MessageChannel().port2])}
beat();setInterval(beat,15000)})();
