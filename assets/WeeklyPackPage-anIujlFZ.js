import{l as C,A as D,a as p,j as a,L as E,av as L,aw as A}from"./index-kxcvRDLP.js";import{g as O}from"./mediaStore-Rz8NN0wO.js";import{g as T,h as B,e as M,a as U,i as W,f as F}from"./objectReports-Ced7luqz.js";import{f as $,a as G}from"./weekRange-CD0hBU1z.js";import"./errorLog-BLY4FRVO.js";const H=["вс","пн","вт","ср","чт","пт","сб"];function S(e,r=160){const t=e.replace(/\s+/g," ").trim();return t.length<=r?t:`${t.slice(0,r-1)}…`}function I(e,r){const t=n=>{const[i,l,c]=n.split("-");return`${c}.${l}.${i}`};return`${t(e)} — ${t(r)}`}function K(e){return e?.from&&e?.to&&/^\d{4}-\d{2}-\d{2}$/.test(e.from)&&/^\d{4}-\d{2}-\d{2}$/.test(e.to)?{from:e.from,to:e.to}:e?.from&&/^\d{4}-\d{2}-\d{2}$/.test(e.from)?$(new Date(`${e.from}T12:00:00`)):$(e?.ref??new Date)}function Y(e,r){if(r){const n=e.find(i=>i.id===r);if(n)return[n]}const t=e.filter(n=>n.inWork);return t.length>0?t:e.slice(0,1).filter(Boolean)}async function q(e,r,t,n){const i=T({clientId:e,objectId:r.id,objectTitle:r.title||r.address,objectAddress:r.address});await B(i.token);const c=M(t,n).map(o=>{const m=U(i.token,o)??null,g=new Date(`${o}T12:00:00`).getDay();return{date:o,weekdayRu:H[g]??"",report:m,shortWork:m?S(m.workDone):"",shortProblems:m?S(m.problems,120):"",media:m?.media?.filter(k=>k.kind==="image"||k.kind==="video")??[]}});return{objectId:r.id,objectTitle:r.title||r.address||"Объект",objectAddress:r.address||r.title||"",token:i.token,days:c,filledDays:c.filter(o=>o.report).length,mediaTotal:c.reduce((o,m)=>o+m.media.length,0)}}async function J(e){const t=C().find(o=>o.id===e.clientId);if(!t)return null;const n=Y(t.objects??[],e.objectId);if(n.length===0)return null;const{from:i,to:l}=K({from:e.from,to:e.to}),c=[];for(const o of n)c.push(await q(t.id,o,i,l));return{clientId:t.id,clientName:t.name||"",from:i,to:l,reportDay:l,objects:c,filledDays:c.reduce((o,m)=>o+m.filledDays,0),mediaTotal:c.reduce((o,m)=>o+m.mediaTotal,0)}}function h(e){const[r,t,n]=e.split("-");return!r||!t||!n?e:`${n}.${t}.${r}`}function _(e){const r=e.trim();return r?r.charAt(0).toUpperCase()+r.slice(1).toLowerCase():""}function Q(e){return e==="comic"?"comic":"normal"}function R(e){const[r,t]=p.useState(null),[n,i]=p.useState("loading"),l=p.useRef(null);return p.useEffect(()=>{let c=!1;if(!e){t(null),i("missing");return}return i("loading"),(async()=>{let o=await O(e);if(!o&&W())try{o=await F(e)}catch{}if(!c)if(l.current&&(URL.revokeObjectURL(l.current),l.current=null),o){const m=URL.createObjectURL(o);l.current=m,t(m),i("ready")}else t(null),i("missing")})(),()=>{c=!0}},[e]),p.useEffect(()=>()=>{l.current&&(URL.revokeObjectURL(l.current),l.current=null)},[]),{url:r,loadState:n,setLoadState:i}}function V({day:e}){const r=p.useMemo(()=>e.media.filter(k=>k.kind==="image"),[e.media]),t=p.useMemo(()=>r.map(k=>k.id).join("|"),[r]),[n,i]=p.useState(0);p.useEffect(()=>{i(0)},[e.date,t]);const l=r.length===0?0:Math.min(n,r.length-1),c=r[l],{url:o,loadState:m,setLoadState:g}=R(c?.id??"");return r.length===0?a.jsx("p",{className:"text-xs text-gray-400 day-no-photo",children:"Нет фото за день"}):a.jsxs("div",{className:"day-media mt-2",children:[a.jsxs("div",{className:"day-media-frame",children:[m==="ready"&&o?a.jsx("img",{src:o,alt:c?.name||"фото",className:"day-media-img",onError:()=>g("broken")}):a.jsxs("div",{className:"day-media-fallback",children:[m==="loading"&&"Загрузка фото…",m==="missing"&&"Медиа недоступно в этом браузере (нужен sync API / то же устройство)",m==="broken"&&"Не удалось показать фото"]}),r.length>1&&a.jsxs(a.Fragment,{children:[a.jsx("button",{type:"button","aria-label":"Предыдущее фото",className:"day-media-nav day-media-nav--prev no-print",onClick:()=>i(k=>(k-1+r.length)%r.length),children:a.jsx(L,{className:"h-5 w-5 text-gray-800"})}),a.jsx("button",{type:"button","aria-label":"Следующее фото",className:"day-media-nav day-media-nav--next no-print",onClick:()=>i(k=>(k+1)%r.length),children:a.jsx(A,{className:"h-5 w-5 text-gray-800"})})]})]}),a.jsxs("p",{className:"day-media-caption",children:[`Фото ${l+1} / ${r.length}`,c?.name?` · ${c.name}`:""]})]})}function X(e){const r=e.media.some(n=>n.kind==="image"),t=!!e.shortWork.trim()||!!e.shortProblems.trim();return r||t}function Z({day:e}){return a.jsxs("section",{className:`day${e.report?"":" miss"}`,children:[a.jsxs("div",{className:"day-head",children:[a.jsx("strong",{children:e.weekdayRu}),a.jsx("span",{className:"tabular-nums text-sm text-gray-800 day-date",children:h(e.date)}),a.jsx("span",{className:`badge ${e.report?"ok":"no"}`,children:e.report?"есть отчёт":"нет отчёта"}),e.report?.workerName&&a.jsx("span",{className:"text-xs text-gray-500 day-worker",children:e.report.workerName})]}),e.report?a.jsxs(a.Fragment,{children:[a.jsxs("p",{className:"text-sm text-gray-800",children:[a.jsx("span",{className:"text-xs font-medium text-gray-500",children:"Сделано: "}),e.shortWork||"—"]}),e.shortProblems&&a.jsxs("p",{className:"mt-1 text-sm text-amber-900",children:[a.jsx("span",{className:"text-xs font-medium text-amber-700",children:"Проблемы: "}),e.shortProblems]}),a.jsx(V,{day:e})]}):a.jsx("p",{className:"text-sm text-gray-400",children:"Прораб не сдал дневной отчёт"})]})}function ee({section:e}){const r=p.useMemo(()=>e.days.filter(X),[e]);return r.length===0?a.jsx("p",{className:"text-sm text-gray-500",children:"Нет дней с фото или описаниями за период."}):a.jsx(a.Fragment,{children:r.map(t=>a.jsx(Z,{day:t},`${e.objectId}:${t.date}`))})}function ae(e){const r=[];for(const t of e.days){const n=t.media.filter(i=>i.kind==="image");n.length!==0&&n.forEach((i,l)=>{r.push({key:`${e.objectId}:${t.date}:${i.id}`,day:t,image:i,showBubbles:l===0})})}return r}function re({day:e,image:r,showBubbles:t}){const{url:n,loadState:i,setLoadState:l}=R(r.id),c=_(e.weekdayRu);return a.jsx("article",{className:"comic-panel",children:a.jsxs("div",{className:"comic-panel-frame",children:[a.jsxs("span",{className:"comic-panel-date","aria-label":`${c} ${h(e.date)}`,children:[h(e.date),c?` · ${c}`:""]}),i==="ready"&&n?a.jsx("img",{src:n,alt:r.name||`фото ${h(e.date)}`,className:"comic-panel-img",onError:()=>l("broken")}):a.jsxs("div",{className:"comic-panel-fallback",children:[i==="loading"&&"Загрузка…",i==="missing"&&"Фото недоступно",i==="broken"&&"Ошибка фото"]}),t&&a.jsxs("div",{className:"comic-panel-balloons",children:[a.jsxs("div",{className:"comic-balloon comic-balloon--done",children:[a.jsx("span",{className:"comic-balloon-label",children:"Сделано"}),a.jsx("p",{children:e.shortWork||"—"})]}),e.shortProblems?a.jsxs("div",{className:"comic-balloon comic-balloon--prob",children:[a.jsx("span",{className:"comic-balloon-label",children:"Проблемы"}),a.jsx("p",{children:e.shortProblems})]}):null]})]})})}function oe({section:e}){const r=p.useMemo(()=>ae(e),[e]);return r.length===0?a.jsx("p",{className:"comic-empty",children:"Нет фото за период — кадров для комикса нет. Переключитесь на «Обычный» или выберите другую неделю."}):a.jsx("div",{className:"comic-strip",role:"list",children:r.map(t=>a.jsx("div",{role:"listitem",children:a.jsx(re,{day:t.day,image:t.image,showBubbles:t.showBubbles})},t.key))})}function te({section:e,showHeading:r,packStyle:t}){return a.jsxs("div",{className:"object-block",children:[r&&a.jsxs("header",{className:"object-head",children:[a.jsx("h2",{children:e.objectAddress||e.objectTitle}),a.jsxs("p",{className:"object-meta",children:["Отчётов: ",e.filledDays,"/",e.days.length," · ","Медиа: ",e.mediaTotal]})]}),t==="comic"?a.jsx(oe,{section:e}):a.jsx(ee,{section:e})]})}function me(){const[e,r]=D(),t=e.get("clientId")||"",n=e.get("objectId")||"",i=e.get("from")||"",l=e.get("to")||"",c=Q(e.get("style")),[o,m]=p.useState(null),[g,k]=p.useState(!1),[j,x]=p.useState("");p.useEffect(()=>{document.title=c==="comic"?"История ремонта · Комикс — СамоСтрой":"История ремонта — СамоСтрой"},[c]),p.useEffect(()=>{const d=c==="comic"?"https://fonts.googleapis.com/css2?family=Exo+2:wght@500;700&family=Russo+One&display=swap":"https://fonts.googleapis.com/css2?family=Literata:opsz,wght@7..72,500;7..72,700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&display=swap",s=c==="comic"?"comic":"paper";if(document.querySelector(`link[data-weekly-pack-fonts="${s}"]`))return;const w=document.createElement("link");w.rel="stylesheet",w.href=d,w.dataset.weeklyPackFonts=s,document.head.appendChild(w)},[c]),p.useEffect(()=>{if(!t){m(null),x("Выберите клиента в Контроле и откройте «История ремонта»");return}let d=!1;return k(!0),x(""),(async()=>{try{const s=await J({clientId:t,objectId:n||void 0,from:i||void 0,to:l||void 0});if(d)return;if(!s){m(null),x("Клиент не найден или нет объектов для истории ремонта");return}m(s);const f=n||s.objects[0]?.objectId||"";(s.from!==i||s.to!==l||!n&&f)&&r({clientId:t,...f?{objectId:f}:{},from:s.from,to:s.to,...c==="comic"?{style:"comic"}:{}},{replace:!0})}catch(s){d||x(s instanceof Error?s.message:String(s))}finally{d||k(!1)}})(),()=>{d=!0}},[t,n,i,l,r,c]);const u=(o?.objects.length??0)>1,b=o?.objects.length===1?o.objects[0]:null,z=p.useMemo(()=>{if(!o)return"История ремонта";const d=I(o.from,o.to);return u?`${o.clientName||"Клиент"} · ${d}`:b?`${b.objectAddress||b.objectTitle} · ${d}`:`История ремонта · ${d}`},[o,u,b]),y=p.useMemo(()=>{if(!o)return{week:"",place:"История ремонта"};const d=I(o.from,o.to);return u?{week:d,place:o.clientName||"Клиент"}:b?{week:d,place:b.objectAddress||b.objectTitle}:{week:d,place:o.clientName||"История ремонта"}},[o,u,b]);function v(d){const s={};t&&(s.clientId=t),n&&(s.objectId=n),i&&(s.from=i),l&&(s.to=l),d==="comic"&&(s.style="comic"),r(s,{replace:!0})}function N(d){if(!o)return;const s=G(o.from,d),f=o.objects[0]?.objectId||n;r({clientId:t,...f?{objectId:f}:{},from:s.from,to:s.to,...c==="comic"?{style:"comic"}:{}})}const P=c==="comic"?"weekly-pack weekly-pack--comic":"weekly-pack weekly-pack--paper";return a.jsxs("div",{className:P,children:[a.jsx("style",{children:`
        .weekly-pack {
          --ink: #1a1a1a;
          --text: #333;
          --muted: #666;
          --line: #d4d4d4;
          font-family: "Segoe UI", system-ui, sans-serif;
          color: var(--text);
          background: #fff;
          min-height: 100vh;
          padding: 1rem 1.25rem 2.5rem;
        }
        /* Бумажный вид только для Истории ремонта (не CRM целиком) */
        .weekly-pack--paper {
          --ink: #1f1a14;
          --text: #3a3228;
          --muted: #6b5e4e;
          --line: #d9cfc0;
          --paper: #f3efe6;
          --paper-edge: #e8e0d2;
          font-family: "Source Serif 4", "Iowan Old Style", Georgia, "Times New Roman", serif;
          color: var(--text);
          background-color: var(--paper);
          background-image:
            linear-gradient(180deg, rgba(255, 252, 245, 0.9), rgba(243, 239, 230, 0.95)),
            repeating-linear-gradient(
              0deg,
              transparent,
              transparent 27px,
              rgba(90, 70, 40, 0.04) 28px
            );
          box-shadow: inset 0 0 0 1px rgba(90, 70, 40, 0.08);
        }
        .weekly-pack--paper h1.pack-title-normal {
          font-family: Literata, "Source Serif 4", Georgia, serif;
          font-size: clamp(1.35rem, 3vw, 1.75rem);
          font-weight: 700;
          letter-spacing: -0.01em;
          color: var(--ink);
          border-bottom: 2px solid var(--ink);
          padding-bottom: 0.35rem;
          margin-bottom: 0.5rem;
        }
        .weekly-pack--paper .meta {
          background: rgba(255, 252, 245, 0.75);
          border: 1px solid var(--line);
          border-radius: 2px;
          padding: 0.45rem 0.65rem;
        }
        .weekly-pack--paper .day {
          background: #fffdf8;
          border-color: var(--line);
          box-shadow: 1px 1px 0 rgba(90, 70, 40, 0.06);
        }
        .weekly-pack--paper .day.miss {
          background: #f5f0e6;
        }
        .weekly-pack--paper .day-head strong {
          font-family: Literata, Georgia, serif;
          letter-spacing: 0.06em;
        }
        .weekly-pack--paper .day-media-frame {
          background: var(--paper-edge);
          border-color: #cfc4b2;
        }
        .weekly-pack--paper .toolbar .style-toggle {
          border-color: #cfc4b2;
          background: #fffdf8;
        }
        .weekly-pack--paper .toolbar .style-toggle button.is-active {
          background: #2c2418;
          color: #f3efe6;
        }
        .weekly-pack .toolbar {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          align-items: center;
          margin-bottom: 1rem;
        }
        .weekly-pack .style-toggle {
          display: inline-flex;
          border: 1px solid #c4c4c4;
          border-radius: 6px;
          overflow: hidden;
          background: #fff;
        }
        .weekly-pack .style-toggle button {
          border: none;
          background: transparent;
          padding: 0.4rem 0.7rem;
          font-size: 0.8rem;
          cursor: pointer;
          color: #374151;
        }
        .weekly-pack .style-toggle button + button {
          border-left: 1px solid #c4c4c4;
        }
        .weekly-pack .style-toggle button.is-active {
          background: #111;
          color: #fff;
          font-weight: 600;
        }
        .weekly-pack h1 {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--ink);
          margin: 0 0 0.25rem;
        }
        .weekly-pack .meta {
          font-size: 0.8rem;
          color: var(--muted);
          margin-bottom: 1rem;
        }
        .weekly-pack .object-block {
          margin-bottom: 1.5rem;
        }
        .weekly-pack .object-block + .object-block {
          padding-top: 1rem;
          border-top: 2px solid var(--ink);
        }
        .weekly-pack .object-head {
          margin-bottom: 0.75rem;
          break-after: avoid;
        }
        .weekly-pack .object-head h2 {
          font-size: 1.05rem;
          font-weight: 700;
          color: var(--ink);
          margin: 0 0 0.2rem;
        }
        .weekly-pack .object-meta {
          font-size: 0.75rem;
          color: var(--muted);
          margin: 0;
        }
        .weekly-pack .day {
          border: 1px solid var(--line);
          border-radius: 6px;
          padding: 0.75rem 1rem;
          margin-bottom: 0.75rem;
          break-inside: avoid;
        }
        .weekly-pack .day.miss {
          background: #fafafa;
        }
        .weekly-pack .day-head {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          align-items: baseline;
          margin-bottom: 0.35rem;
        }
        .weekly-pack .day-head strong {
          color: var(--ink);
          text-transform: uppercase;
          font-size: 0.75rem;
          letter-spacing: 0.04em;
        }
        .weekly-pack .badge {
          font-size: 0.65rem;
          font-weight: 600;
          padding: 0.1rem 0.4rem;
          border-radius: 3px;
        }
        .weekly-pack .badge.ok { background: #d1fae5; color: #065f46; }
        .weekly-pack .badge.no { background: #ffe4e6; color: #9f1239; }
        .weekly-pack .day-media-frame {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 10rem;
          border: 1px solid var(--line);
          border-radius: 6px;
          background: #f9fafb;
        }
        .weekly-pack .day-media-img {
          display: block;
          width: auto;
          max-width: 100%;
          height: auto;
          max-height: 20rem;
          object-fit: contain;
          border-radius: 4px;
        }
        .weekly-pack .day-media-fallback {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 10rem;
          padding: 1rem;
          font-size: 0.75rem;
          color: #9ca3af;
          text-align: center;
        }
        .weekly-pack .day-media-nav {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          border-radius: 9999px;
          background: rgba(255, 255, 255, 0.92);
          padding: 0.25rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
          border: none;
          cursor: pointer;
        }
        .weekly-pack .day-media-nav:hover { background: #fff; }
        .weekly-pack .day-media-nav--prev { left: 0.25rem; }
        .weekly-pack .day-media-nav--next { right: 0.25rem; }
        .weekly-pack .day-media-caption {
          margin-top: 0.35rem;
          text-align: center;
          font-size: 11px;
          color: #6b7280;
        }
        .weekly-pack .comic-poster { display: none; }
        .weekly-pack .comic-strip,
        .weekly-pack .comic-empty { display: none; }

        /* —— Comic strip (photo panels) —— */
        .weekly-pack--comic {
          --ink: #1a1208;
          --text: #1a1208;
          --muted: #5c4a32;
          --line: #1a1208;
          --comic-yellow: #ffd000;
          --comic-cream: #f7efe0;
          --comic-gutter: #f7efe0;
          --comic-bubble: #fffef9;
          font-family: "Exo 2", "Trebuchet MS", "Segoe UI", sans-serif;
          color: var(--text);
          background-color: var(--comic-cream);
          background-image:
            radial-gradient(circle at 1px 1px, rgba(26, 18, 8, 0.1) 1px, transparent 0);
          background-size: 8px 8px;
          padding: 1rem 1.1rem 2.75rem;
        }
        .weekly-pack--comic > * { position: relative; z-index: 1; }
        .weekly-pack--comic .style-toggle {
          border: 3px solid #1a1208;
          border-radius: 0;
          box-shadow: 3px 3px 0 #1a1208;
        }
        .weekly-pack--comic .style-toggle button.is-active {
          background: var(--comic-yellow);
          color: #1a1208;
        }
        .weekly-pack--comic .toolbar a,
        .weekly-pack--comic .toolbar > button:not(.style-toggle button) {
          border-radius: 0 !important;
          border: 2px solid #1a1208 !important;
          box-shadow: 2px 2px 0 #1a1208;
          font-weight: 700;
        }
        .weekly-pack--comic .toolbar > button.bg-blue-600 {
          background: #2563eb !important;
          color: #fff !important;
        }
        .weekly-pack--comic h1.pack-title-normal { display: none; }
        .weekly-pack--comic .comic-poster {
          display: block;
          margin: 0.35rem 0 1rem;
          padding: 0.85rem 1rem 1rem;
          border: 4px solid #1a1208;
          background:
            linear-gradient(180deg, var(--comic-yellow) 0 56%, #0f9d9a 56% 100%);
          box-shadow: 6px 6px 0 #1a1208;
          break-inside: avoid;
          break-after: avoid;
        }
        .weekly-pack--comic .comic-poster-kicker {
          margin: 0 0 0.4rem;
          font-family: "Russo One", Impact, "Arial Black", sans-serif;
          font-size: 0.7rem;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #1a1208;
        }
        .weekly-pack--comic .comic-poster-title {
          margin: 0;
          font-family: "Russo One", Impact, "Arial Black", sans-serif;
          font-size: clamp(1.25rem, 3.2vw, 2rem);
          line-height: 1.05;
          text-transform: uppercase;
          color: #1a1208;
          text-shadow: 2px 2px 0 rgba(255, 255, 255, 0.3);
        }
        .weekly-pack--comic .comic-poster-week {
          margin: 0.5rem 0 0;
          display: inline-block;
          padding: 0.2rem 0.55rem;
          background: #1a1208;
          color: var(--comic-yellow);
          font-family: "Russo One", Impact, "Arial Black", sans-serif;
          font-size: 0.8rem;
          letter-spacing: 0.03em;
        }
        .weekly-pack--comic .meta {
          color: #1a1208;
          font-weight: 600;
          background: rgba(255, 255, 255, 0.78);
          border: 2px solid #1a1208;
          padding: 0.45rem 0.65rem;
        }
        .weekly-pack--comic .object-block + .object-block {
          border-top: 4px solid #1a1208;
          margin-top: 1.25rem;
        }
        .weekly-pack--comic .object-head h2 {
          font-family: "Russo One", Impact, "Arial Black", sans-serif;
          font-size: 1.05rem;
          text-transform: uppercase;
          background: var(--comic-yellow);
          display: inline-block;
          padding: 0.15rem 0.45rem;
          border: 2px solid #1a1208;
          box-shadow: 3px 3px 0 #1a1208;
        }
        .weekly-pack--comic .day { display: none; }

        .weekly-pack--comic .comic-empty {
          display: block;
          margin: 0.5rem 0 1rem;
          padding: 0.85rem 1rem;
          border: 3px solid #1a1208;
          background: #fff;
          font-weight: 700;
          font-size: 0.9rem;
        }

        .weekly-pack--comic .comic-strip {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(100%, 15.5rem), 1fr));
          gap: 0.55rem;
          background: var(--comic-gutter);
          margin: 0.25rem 0 1rem;
        }

        .weekly-pack--comic .comic-panel {
          margin: 0;
          break-inside: avoid;
        }
        .weekly-pack--comic .comic-panel-frame {
          position: relative;
          aspect-ratio: 1 / 1;
          border: 3px solid #1a1208;
          background: #111;
          overflow: hidden;
          box-shadow: 2px 2px 0 rgba(26, 18, 8, 0.35);
        }
        .weekly-pack--comic .comic-panel-img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .weekly-pack--comic .comic-panel-fallback {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 100%;
          padding: 1rem;
          color: #d4d4d4;
          font-size: 0.8rem;
          text-align: center;
          background: #222;
        }
        .weekly-pack--comic .comic-panel-date {
          position: absolute;
          top: 0.4rem;
          left: 0.4rem;
          z-index: 3;
          padding: 0.18rem 0.45rem;
          background: rgba(255, 255, 255, 0.92);
          color: #1a1208;
          border: 2px solid #1a1208;
          font-family: "Russo One", Impact, "Arial Black", sans-serif;
          font-size: 0.68rem;
          letter-spacing: 0.04em;
          line-height: 1.2;
          max-width: calc(100% - 0.8rem);
        }

        .weekly-pack--comic .comic-panel-balloons {
          position: absolute;
          left: 0.4rem;
          right: 0.4rem;
          bottom: 0.4rem;
          z-index: 3;
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          pointer-events: none;
        }
        .weekly-pack--comic .comic-balloon {
          position: relative;
          border: 2px solid #1a1208;
          background: var(--comic-bubble);
          padding: 0.4rem 0.55rem 0.45rem;
          border-radius: 1.15rem 1.15rem 1.15rem 0.35rem;
          box-shadow: 2px 2px 0 rgba(26, 18, 8, 0.55);
          max-height: 42%;
          overflow: hidden;
        }
        .weekly-pack--comic .comic-balloon::after {
          content: "";
          position: absolute;
          left: 0.85rem;
          bottom: -0.42rem;
          width: 0;
          height: 0;
          border-left: 0.35rem solid transparent;
          border-right: 0.45rem solid transparent;
          border-top: 0.45rem solid #1a1208;
        }
        .weekly-pack--comic .comic-balloon::before {
          content: "";
          position: absolute;
          left: 0.92rem;
          bottom: -0.28rem;
          width: 0;
          height: 0;
          border-left: 0.28rem solid transparent;
          border-right: 0.36rem solid transparent;
          border-top: 0.36rem solid var(--comic-bubble);
          z-index: 1;
        }
        .weekly-pack--comic .comic-balloon--prob {
          background: #fff3d0;
          border-radius: 0.35rem 1.15rem 1.15rem 1.15rem;
          align-self: flex-end;
          max-width: 92%;
        }
        .weekly-pack--comic .comic-balloon--prob::after {
          left: auto;
          right: 0.85rem;
        }
        .weekly-pack--comic .comic-balloon--prob::before {
          left: auto;
          right: 0.92rem;
          border-top-color: #fff3d0;
        }
        .weekly-pack--comic .comic-balloon-label {
          display: inline-block;
          margin-bottom: 0.15rem;
          padding: 0.04rem 0.35rem;
          font-family: "Russo One", Impact, "Arial Black", sans-serif;
          font-size: 0.58rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          background: #1a1208;
          color: var(--comic-yellow);
        }
        .weekly-pack--comic .comic-balloon--prob .comic-balloon-label {
          background: #9a3412;
          color: #fff;
        }
        .weekly-pack--comic .comic-balloon p {
          margin: 0;
          font-size: 0.72rem;
          line-height: 1.25;
          font-weight: 700;
          color: #3b1d0f;
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }

        @media (min-width: 720px) {
          .weekly-pack--comic .comic-strip {
            grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
            gap: 0.65rem;
          }
        }

        @media print {
          .weekly-pack .no-print { display: none !important; }
          .weekly-pack { padding: 0; }
          .weekly-pack .object-block + .object-block {
            break-before: page;
            border-top: none;
            padding-top: 0;
          }
          .weekly-pack .day-media-frame {
            min-height: 0;
            break-inside: avoid;
          }
          .weekly-pack .day-media-img {
            max-height: 14rem;
          }
          .weekly-pack--paper {
            background: #f3efe6 !important;
            background-image: none !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .weekly-pack--paper .day {
            box-shadow: none;
          }
          .weekly-pack--comic {
            background: #f7efe0 !important;
            background-image: none !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .weekly-pack--comic .comic-poster {
            box-shadow: none;
            break-after: avoid;
          }
          .weekly-pack--comic .comic-strip {
            gap: 0.4rem;
            grid-template-columns: repeat(2, 1fr);
          }
          .weekly-pack--comic .comic-panel-frame {
            box-shadow: none;
            break-inside: avoid;
          }
          .weekly-pack--comic .comic-balloon p {
            -webkit-line-clamp: 4;
          }
          .weekly-pack--comic .object-block + .object-block {
            border-top: none;
          }
        }
      `}),a.jsxs("div",{className:"toolbar no-print",children:[a.jsx(E,{to:"/control",className:"rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50",children:"← Контроль"}),a.jsx("button",{type:"button",className:"rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm hover:bg-gray-50",onClick:()=>N(-1),disabled:!o,children:"← Нед."}),a.jsx("button",{type:"button",className:"rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm hover:bg-gray-50",onClick:()=>N(1),disabled:!o,children:"Нед. →"}),a.jsxs("div",{className:"style-toggle",role:"group","aria-label":"Стиль истории",children:[a.jsx("button",{type:"button",className:c==="normal"?"is-active":void 0,onClick:()=>v("normal"),children:"Обычный"}),a.jsx("button",{type:"button",className:c==="comic"?"is-active":void 0,onClick:()=>v("comic"),children:"Комикс"})]}),a.jsx("button",{type:"button",className:"btn-primary",onClick:()=>window.print(),disabled:!o,children:"Печать / PDF"})]}),c==="comic"?a.jsxs("header",{className:"comic-poster",children:[a.jsxs("p",{className:"comic-poster-kicker",children:["СамоСтрой · История ремонта",y.week?` · ${y.week}`:""]}),a.jsx("h1",{className:"comic-poster-title",children:y.place}),y.week?a.jsx("p",{className:"comic-poster-week",children:y.week}):null]}):a.jsx("h1",{className:"pack-title-normal",children:z}),o&&a.jsxs("p",{className:"meta",children:["Клиент: ",a.jsx("strong",{children:o.clientName||"—"}),b?a.jsxs(a.Fragment,{children:[" · ","Объект: ",a.jsx("strong",{children:b.objectAddress||b.objectTitle})]}):null," · ","Период сб→пт (день отчёта — пятница ",h(o.reportDay),")",u?a.jsxs(a.Fragment,{children:[" · ","Объектов: ",o.objects.length]}):null," · ","Отчётов: ",o.filledDays,"/",o.objects.reduce((d,s)=>d+s.days.length,0)," · ","Медиа: ",o.mediaTotal,c==="comic"?" · режим: комикс":" · бумажный вид"]}),g&&a.jsx("p",{className:"text-sm text-gray-500",children:"Собираем историю…"}),j&&!g&&a.jsx("p",{className:"text-sm text-rose-700",children:j}),o&&o.objects.map(d=>a.jsx(te,{section:d,showHeading:u,packStyle:c},d.objectId))]})}export{me as default};
