'use strict';
// Admin-only dismissal and draft protection. Existing cancel/close handlers keep ownership of cleanup.
window.AdminDrafts=(()=>{
 const registrations=new Map(),baselines=new WeakMap();
 const fields=form=>[...form.querySelectorAll('input,textarea,select')].filter(e=>!e.readOnly&&!e.matches('[type=search],[type=hidden],[type=submit],[type=button]'));
 const snapshot=form=>JSON.stringify(fields(form).map(e=>[e.name||e.id||e.type,e.type==='file'?[...e.files].map(f=>[f.name,f.size,f.lastModified]):e.matches('[type=checkbox],[type=radio]')?e.checked:e.value]));
 function remember(scope=document){scope.querySelectorAll('dialog form').forEach(form=>{if(!baselines.has(form))baselines.set(form,snapshot(form));});}
 function dirty(scope){for(const [owner,state] of registrations){if(!owner.isConnected){registrations.delete(owner);continue;}if(owner.closest?.('[hidden]'))continue;if((scope===document||scope===owner||scope.contains(owner))&&state.dirty())return state;}for(const form of scope.querySelectorAll('form'))if(form.closest('dialog')?.open&&baselines.has(form)&&snapshot(form)!==baselines.get(form))return {label:'these unsaved changes',busy:()=>!!form.querySelector('button.p-button:disabled,button[type=submit]:disabled')};if(scope.matches?.('.chat-media-review')&&scope.querySelector('.chat-review-items')?.children.length)return {label:'this attachment draft'};return null;}
 function canLeave(scope=document){const state=dirty(scope);if(!state)return true;if(state.busy?.()){alert('Please wait for the current action to finish.');return false;}return confirm('Leave '+(state.label||'this draft')+'? Unsaved changes may be lost. Choose Cancel to keep editing.');}
 function clean(scope){for(const form of scope.matches?.('form')?[scope]:scope.querySelectorAll('form'))baselines.set(form,snapshot(form));}
 function dismiss(dialog){if(!dialog?.open)return;const event=new Event('cancel',{cancelable:true});if(dialog.dispatchEvent(event)&&dialog.open)dialog.close();}
 document.addEventListener('focusin',()=>remember());document.addEventListener('beforeinput',()=>remember(),true);
 new MutationObserver(()=>remember()).observe(document.body,{childList:true,subtree:true});remember();
 document.addEventListener('cancel',event=>{const d=event.target;if(!(d instanceof HTMLDialogElement)||d.id==='broadcast-dialog')return;if(d.querySelector('[aria-busy=true]')||d.matches('.chat-media-review')&&d.querySelector('[data-close-review]')?.disabled||!canLeave(d)){event.preventDefault();event.stopImmediatePropagation();}},true);
 const closeSelector='[data-close],[data-cancel],[data-close-review],[data-gallery-close],[data-payment-close],[data-bg-close],[data-close-chat],#close-notifications,button[aria-label^="Close"]';
 document.addEventListener('click',event=>{const link=event.target.closest('a[href]');if(link&&link.target!=='_blank'&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!canLeave()){event.preventDefault();event.stopImmediatePropagation();return;}const button=event.target.closest(closeSelector),d=button?.closest('dialog');if(d?.open&&d.id!=='broadcast-dialog'&&!canLeave(d)){event.preventDefault();event.stopImmediatePropagation();}},true);
 let down=null;
 document.addEventListener('pointerdown',event=>{const d=event.target;if(!(d instanceof HTMLDialogElement)||!d.open){down=null;return;}const r=d.getBoundingClientRect();down=event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom?d:null;},true);
 document.addEventListener('click',event=>{const d=event.target,r=d instanceof HTMLDialogElement?d.getBoundingClientRect():null;if(d===down&&r&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))dismiss(d);down=null;},true);
 // Follow the existing menu toggles so their expanded state and focus stay in sync.
 document.addEventListener('click',event=>{document.querySelectorAll('details.conversation-actions-menu[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});document.querySelectorAll('.emoji-picker:not([hidden])').forEach(panel=>{const form=panel.parentElement.querySelector('form'),toggle=form?.parentElement.querySelector('[data-emoji-toggle]');if(!panel.contains(event.target)&&!toggle?.contains(event.target)){panel.hidden=true;toggle?.setAttribute('aria-expanded','false');}});});
 addEventListener('beforeunload',event=>{if(dirty(document)){event.preventDefault();event.returnValue='';}});
 return {register(owner,state){registrations.set(owner,state);},canLeave,clean,dismiss};
})();
