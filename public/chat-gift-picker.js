'use strict';
// Choosing a gift only opens a review. Payment still needs explicit confirmation.
window.ChatGiftPicker=(()=>{
 let active=null;
 const art='/images/email/goddess.png';
 function mount(panel,onChoose){
  if(panel.querySelector('[data-goddess-gift]'))return;
  const group=document.createElement('span');group.className='composer-request-tools chat-gift-launcher';
  group.innerHTML='<button type="button" class="quiet goddess-gift-button" data-goddess-gift aria-label="Gifts for Goddess" aria-haspopup="dialog" aria-expanded="false" title="Gifts for Goddess"><span class="goddess-gift-portrait"><img src="'+art+'" alt="" width="48" height="48"></span><span class="goddess-gift-spark" aria-hidden="true">✦</span><span class="goddess-gift-mark" aria-hidden="true">🎁</span></button>';panel.prepend(group);
  const button=group.querySelector('[data-goddess-gift]');button.onclick=()=>{
   if(active){active.focus();return;}
   const d=document.createElement('dialog');let selected=false;active=d;d.className='goddess-gift-picker';d.setAttribute('aria-labelledby','goddess-gift-title');button.setAttribute('aria-expanded','true');button.classList.add('gift-tapped');
   d.innerHTML='<button type="button" class="quiet gift-picker-close" aria-label="Close gift options">×</button><span class="gift-step">01 / CHOOSE YOUR GIFT</span><div class="gift-picker-scene" aria-hidden="true"><span class="gift-orbit"></span><span class="gift-scene-spark gift-spark-one">✦</span><img src="'+art+'" alt="" width="230" height="230"><span class="gift-scene-spark gift-spark-two">✧</span></div><header><span class="gift-editorial">For your Goddess</span><h2 id="goddess-gift-title">A little <em>devotion.</em></h2><p>Choose a gift. Make her day.</p></header><div class="gift-picker-options" role="group" aria-label="Choose your gift value">'+[50,100,200].map(n=>'<button type="button" data-gift-value="'+n*100+'" aria-label="Review £'+n+' gift"><span aria-hidden="true">'+(n===50?'♡':n===100?'✦':'♛')+'</span><strong>£'+n+'</strong><small>gift</small></button>').join('')+'</div><p class="gift-picker-total">Your final total is shown before you pay.</p><footer><span>Secure payment with Square</span><small>This gift is non-refundable.</small></footer>';
   document.body.append(d);const close=()=>d.close();
   d.querySelector('.gift-picker-close').onclick=close;
   d.addEventListener('close',()=>{if(active===d)active=null;d.remove();button.setAttribute('aria-expanded','false');button.classList.remove('gift-tapped');if(button.isConnected)button.focus();});
   d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();});
   d.querySelectorAll('[data-gift-value]').forEach(choice=>choice.onclick=()=>{if(selected||!d.open)return;selected=true;if(!panel.isConnected){close();return;}const amount=Number(choice.dataset.giftValue);close();onChoose(amount);});
   d.showModal();
  };
 }
 return {mount};
})();
