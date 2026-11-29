'use strict';
(()=>{
 let queued=false,started=false;
 function sync(){
  queued=false;if(typeof dashboardAllowed==='undefined'||!dashboardAllowed)return;
  const source=document.getElementById('notifications-toggle');if(!source)return;
  const label=source.getAttribute('aria-label')||'Notifications',count=source.querySelector('.notification-ticker')?.textContent||'';
  document.querySelectorAll('.admin-chat-heading .chat-header-actions,.conversation-search-row').forEach(tools=>{
   const archive=tools.querySelector('.archive-list-toggle');
   if(!archive&&!tools.querySelector('.conversation-actions-menu'))return;
   let button=tools.querySelector('[data-chat-notifications]');if(!button){button=document.createElement('button');button.type='button';button.className='quiet admin-chat-bell';button.dataset.chatNotifications='';button.innerHTML=AdminIcons.svg('bell')+'<span class="notification-ticker" aria-hidden="true" hidden></span>';button.onclick=()=>window.UIActivityNotifications?.open?.();if(archive)tools.insertBefore(button,archive);else tools.prepend(button);}
   if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);
   button.title=label;const badge=button.querySelector('.notification-ticker'),unread=/[1-9]/.test(count)&&!source.querySelector('.notification-ticker')?.hidden;if(badge.textContent!==count)badge.textContent=count;if(badge.hidden===unread)badge.hidden=!unread;
  });
 }
 function schedule(){if(!queued){queued=true;requestAnimationFrame(sync);}}
 function start(){if(started)return;started=true;const source=document.getElementById('notifications-toggle');if(source)new MutationObserver(schedule).observe(source,{attributes:true,childList:true,subtree:true});new MutationObserver(schedule).observe(document.getElementById('dashboard-main'),{childList:true,subtree:true});sync();}
 document.addEventListener('dashboard-ready',start);if(typeof dashboardAllowed!=='undefined'&&dashboardAllowed)start();
})();
