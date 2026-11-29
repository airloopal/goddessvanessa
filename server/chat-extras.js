// Fixed chat extras. No arbitrary URLs, sender claims, prices or uploaded sticker payloads.
async function chatExtraAPI(request,env,url,{owner,student,target,id,body,path,method,now}){
 if(path==='gift/prepare'||path==='gift/charge'){
  if(owner||!student)return json({error:'Open your Sub account to review this gift.'},403);
  if(method!=='POST')return json({error:'Method not allowed.'},405);
  if(!feedUUID(body.requestId)||Object.keys(body).some(k=>!(path==='gift/charge'?['requestId','attemptId','sourceId','verificationToken','saveCard','useSavedCard','savedCardId']:['requestId']).includes(k)))return json({error:'Choose a gift request in your conversation.'},400);
  const extra=await squareRecord(env,'chat-extra:'+body.requestId);
  if(extra?.kind!=='gift'||extra.role!=='admin'||extra.studentId!==student.id||![5000,10000,20000].includes(extra.amount))return json({error:'Gift request unavailable.'},404);
  if(!await chatConversationEnabled(env,student.id))return json({error:'This conversation is paused.'},403);
  if(!squareReady(env)||!env.SQUARE_APPLICATION_ID)return json({error:'Gift checkout is being configured.'},503);
  if(!await chatLimit(env,'chat-gift-pay:'+student.id,30,60000))return json({error:'Please wait before checking again.'},429);
  // One checkout per immutable request, independent of browser refreshes and tabs.
  const key='sq-'+squareMode(env)+'-g-'+(await chatHash(student.id+':'+body.requestId)).slice(0,24);
  let r=await squareRecord(env,key);
  if(!r){if(path==='gift/charge')return json({error:'Review this gift before paying.'},409);
   const plan={id:'chat-gift',name:'Gift to Goddess Vanessa',amount:extra.amount},initial={user:student.user_id,studentId:student.id,stage:'donation',purpose:'chat-gift',giftRequestId:body.requestId,clientId:body.requestId,plan,mode:squareMode(env),method:'embedded',status:'pending',createdAt:new Date(now).toISOString(),idempotencyKey:crypto.randomUUID()};
   initial.request={order:{location_id:env.SQUARE_LOCATION_ID,reference_id:key,line_items:[{name:plan.name,quantity:'1',base_price_money:{amount:plan.amount,currency:'GBP'}}]}};
   await db(env).prepare('INSERT INTO prototype_settings(id,content,revision,updated_at) VALUES(?,?,1,?) ON CONFLICT(id) DO NOTHING').bind(key,JSON.stringify(initial),new Date(now).toISOString()).run();r=await squareRecord(env,key);
  }
  if(r.user!==student.user_id||r.studentId!==student.id||r.giftRequestId!==body.requestId||r.plan.amount!==extra.amount||r.mode!==squareMode(env))return json({error:'Gift checkout unavailable.'},409);
  await squareReconcile(env,{...r,_key:key});r=await squareRecord(env,key);
  if(r.status==='paid')return json({paid:true,id:body.requestId,amount:r.plan.amount,cardSaved:r.cardStorage?.state==='saved',cardSaveFailed:r.cardStorage?.state==='failed'});
  if(r.status==='refund_review')return json({error:'This gift needs a payment review.'},409);
  const guarded={...env,SQUARE_FETCH:async(endpoint,options)=>{if(options?.method==='POST'&&new URL(endpoint).pathname==='/v2/payments'){const current=await chatStudent(request,env);if(current?.id!==student.id||!await chatConversationEnabled(env,student.id))throw Error('Gift access changed before payment');}return (env.SQUARE_FETCH||fetch)(endpoint,options);}};
  const result=await squareEmbedded(request,guarded,url,body,key,r),data=await result.json();
  if(path==='gift/prepare'&&result.ok&&!data.paid){const saved=await squareSavedCard(env,student.user_id);data.savedCard=saved?{...squareCardSummary(saved),id:saved.cardId}:null;data.savedCardsEnabled=squareSavedCardsEnabled(env);}
  return json({...data,id:body.requestId,amount:r.plan.amount},result.status);
 }
 if(path!=='gift-request')return json({error:'Not found.'},404);
 if(method!=='POST')return json({error:'Method not allowed.'},405);
 if(target.status!=='active'||!await chatConversationEnabled(env,id))return json({error:'This conversation is unavailable for new messages.'},403);
 if(!feedUUID(body.id)||Object.keys(body).some(k=>!['id','studentId','amount'].includes(k)))return json({error:'Check this message before sending.'},400);
 if(!owner)return json({error:'Only Goddess can request a gift.'},403);
 if(![5000,10000,20000].includes(body.amount))return json({error:'Choose an available gift or sticker.'},400);
 if(!await chatLimit(env,'chat-extra-send:'+id+':'+(owner?'admin':'client'),30,60000))return json({error:'Please wait before sending more.'},429);
 const role='admin',extra={studentId:id,role,kind:'gift',amount:body.amount},text='Optional gift request · £'+body.amount/100;
 await db(env).prepare('WITH sent AS (INSERT INTO chat_messages(id,student_id,sender,body,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id) INSERT INTO prototype_settings(id,content,revision,updated_at) SELECT ?,?,1,? FROM sent ON CONFLICT(id) DO NOTHING').bind(body.id,id,role,text,now,'chat-extra:'+body.id,JSON.stringify(extra),new Date(now).toISOString()).run();
 const old=await squareRecord(env,'chat-extra:'+body.id);if(!old||old.studentId!==id||old.role!==role||old.kind!==extra.kind||old.amount!==extra.amount)return json({error:'Message identifier conflict. Please retry.'},409);
 return json({ok:true});
}

// Batch-read only the matching payment state; never expose provider/card data in messages.
async function chatGiftStates(env,extras){
 const entries=await Promise.all([...extras].filter(([,x])=>x.kind==='gift'&&x.role==='admin'||x.kind==='paid-gift'&&x.role==='client').map(async([id,x])=>[id,x,'sq-'+squareMode(env)+(x.kind==='paid-gift'?'-gp-':'-g-')+(await chatHash(x.studentId+':'+(x.kind==='paid-gift'?x.purchaseId:id))).slice(0,24)]));
 if(!entries.length)return new Map();
 const rows=await db(env).prepare('SELECT id,content FROM prototype_settings WHERE id IN ('+entries.map(()=>'?').join(',')+')').bind(...entries.map(x=>x[2])).all(),payments=new Map(rows.results.map(r=>[r.id,JSON.parse(r.content)]));
 return new Map(entries.map(([id,x,key])=>{const r=payments.get(key);return [id,r?.purpose===(x.kind==='paid-gift'?'chat-gift-purchase':'chat-gift')&&r.studentId===x.studentId&&(x.kind==='paid-gift'?r.clientId===x.purchaseId:r.giftRequestId===id)&&r.plan?.amount===x.amount&&r.mode===squareMode(env)&&['paid','refund_review'].includes(r.status)?r.status:'pending'];}));
}

// Sub cash gifts are fixed-price choices. No paid scenes are enabled by these routes.
function chatPurchaseChoice(body){return body.kind==='cash'&&[5000,10000,20000].includes(body.amount)&&body.animation===undefined?{kind:'cash',amount:body.amount,animation:null,name:'Cash gift'}:null;}
async function chatFulfilGift(env,r){
 if(r.purpose!=='chat-gift-purchase'||r.status!=='paid'||r.providerStatus!=='COMPLETED'||!r.paymentId||!r.studentId||!feedUUID(r.clientId))return;
 const choice=chatPurchaseChoice(r.giftChoice||{});if(!choice||choice.amount!==r.plan.amount||r.mode!==squareMode(env))return;
 const target=await db(env).prepare('SELECT id FROM chat_students WHERE id=? AND user_id=?').bind(r.studentId,r.user).first();if(!target)return;
 const messageId='paid-gift:'+await chatHash(r.studentId+':'+r.clientId),now=Date.parse(r.paidAt);if(!Number.isFinite(now))return;
 const extra={kind:'paid-gift',role:'client',studentId:r.studentId,amount:choice.amount,purchaseId:r.clientId,name:choice.name},text=choice.kind==='cash'?'Sent a £'+choice.amount/100+' gift to Goddess Vanessa':'Sent '+choice.name+' · £2';
 await db(env).prepare('WITH sent AS (INSERT INTO chat_messages(id,student_id,sender,body,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id) INSERT INTO prototype_settings(id,content,revision,updated_at) SELECT ?,?,1,? FROM sent ON CONFLICT(id) DO NOTHING').bind(messageId,r.studentId,'client',text,now,'chat-extra:'+messageId,JSON.stringify(extra),new Date(now).toISOString()).run();
}
async function chatPurchaseAPI(request,env,url,{owner,student,body,path,method,now}){
 if(owner||!student)return json({error:'Sign in to your Sub account to send a gift.'},403);
 if(method!=='POST')return json({error:'Method not allowed.'},405);
 if(url.searchParams.size||!feedUUID(body.purchaseId)||Object.keys(body).some(k=>!(path==='purchase/prepare'?['purchaseId','kind','amount','animation']:['purchaseId','attemptId','sourceId','verificationToken','saveCard','useSavedCard','savedCardId']).includes(k)))return json({error:'Review your chosen gift before paying.'},400);
 const choice=path==='purchase/prepare'?chatPurchaseChoice(body):null;if(path==='purchase/prepare'&&!choice)return json({error:'Choose an available gift.'},400);
 if(!await chatConversationEnabled(env,student.id))return json({error:'This conversation is paused.'},403);
 if(!squareReady(env)||!env.SQUARE_APPLICATION_ID)return json({error:'Gift payments are being configured.'},503);
 if(!await chatLimit(env,'chat-purchase:'+student.id,30,60000))return json({error:'Please wait before checking again.'},429);
 const key='sq-'+squareMode(env)+'-gp-'+(await chatHash(student.id+':'+body.purchaseId)).slice(0,24);let r=await squareRecord(env,key);
 if(!r){if(path!=='purchase/prepare')return json({error:'Review the gift before paying.'},409);
  const plan={id:choice.kind==='cash'?'cash-gift':'animation-'+choice.animation,name:choice.name+' to Goddess Vanessa',amount:choice.amount},initial={user:student.user_id,studentId:student.id,stage:'donation',purpose:'chat-gift-purchase',clientId:body.purchaseId,giftChoice:choice.kind==='cash'?{kind:'cash',amount:choice.amount}:{kind:'animation',animation:choice.animation},plan,mode:squareMode(env),method:'embedded',status:'pending',createdAt:new Date(now).toISOString(),idempotencyKey:crypto.randomUUID()};
  initial.request={order:{location_id:env.SQUARE_LOCATION_ID,reference_id:key,line_items:[{name:plan.name,quantity:'1',base_price_money:{amount:plan.amount,currency:'GBP'}}]}};
  await db(env).prepare('INSERT INTO prototype_settings(id,content,revision,updated_at) VALUES(?,?,1,?) ON CONFLICT(id) DO NOTHING').bind(key,JSON.stringify(initial),new Date(now).toISOString()).run();r=await squareRecord(env,key);
 }
 if(r.user!==student.user_id||r.studentId!==student.id||r.clientId!==body.purchaseId||r.purpose!=='chat-gift-purchase'||r.mode!==squareMode(env)||choice&&(choice.amount!==r.plan.amount||choice.animation!==(r.giftChoice.animation||null)||choice.kind!==r.giftChoice.kind))return json({error:'This checkout belongs to a different gift. Reopen your chosen gift.'},409);
 await squareReconcile(env,{...r,_key:key});r=await squareRecord(env,key);if(r.status==='paid'){await chatFulfilGift(env,r);return json({paid:true,id:r.clientId,amount:r.plan.amount,cardSaved:r.cardStorage?.state==='saved',cardSaveFailed:r.cardStorage?.state==='failed'});}if(r.status==='refund_review')return json({error:'This gift needs a payment review.'},409);
 const guarded={...env,SQUARE_FETCH:async(endpoint,options)=>{if(options?.method==='POST'&&new URL(endpoint).pathname==='/v2/payments'){const current=await chatStudent(request,env);if(current?.id!==student.id||!await chatConversationEnabled(env,student.id))throw Error('Gift access changed before payment');}return (env.SQUARE_FETCH||fetch)(endpoint,options);}};
 const result=await squareEmbedded(request,guarded,url,body,key,r),data=await result.json();if(path==='purchase/prepare'&&result.ok&&!data.paid){const saved=await squareSavedCard(env,student.user_id);data.savedCard=saved?{...squareCardSummary(saved),id:saved.cardId}:null;data.savedCardsEnabled=squareSavedCardsEnabled(env);}if(data.paid)await chatFulfilGift(env,await squareRecord(env,key));return json({...data,id:r.clientId,amount:r.plan.amount},result.status);
}
