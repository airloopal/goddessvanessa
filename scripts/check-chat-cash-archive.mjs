import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {request,env} from './check-education.mjs';
const target=await env.DB.prepare("SELECT id,user_id FROM chat_students WHERE user_id='other-test'").first();
const issued=await request('/api/chat/students',{method:'POST',account:'owner',data:{studentId:target.id}}),login=await request('/api/chat/session',{method:'POST',data:{code:issued.data.code}}),cookie=login.headers.get('set-cookie').split(';')[0];
const admin=(path,data,method='POST')=>request('/api/chat/'+path,{method,account:'owner',data});
const sub=(path,data,method='POST')=>request('/api/chat/'+path,{method,cookie,data});
for(const value of [true,false]){assert.equal((await sub('students',{studentId:target.id,archived:value},'PATCH')).status,403);assert.equal((await admin('students',{studentId:target.id,archived:value},'PATCH')).status,200);const list=await admin('students',undefined,'GET');assert.equal(list.data.students.find(s=>s.id===target.id).archived,value);assert.equal((await sub('session',undefined,'GET')).status,200,'Archiving preserves Sub session');}
assert.equal((await admin('students',{studentId:target.id,archived:'true'},'PATCH')).status,400);
assert.equal((await request('/api/chat/students',{method:'PATCH',account:'owner',origin:'https://evil.test',data:{studentId:target.id,archived:true}})).status,403);
const gift={id:crypto.randomUUID(),studentId:target.id,amount:5000};
assert.equal((await sub('gift-request',gift)).status,403);
for(const amount of [0,50,4999,30000,'5000'])assert.equal((await admin('gift-request',{...gift,amount})).status,400);
assert.equal((await admin('gift-request',{...gift,sourceId:'evil'})).status,400);
assert.equal((await admin('gift-request',gift)).status,200);assert.equal((await admin('gift-request',gift)).status,200);
assert.equal((await admin('gift-request',{...gift,amount:10000})).status,409);
let thread=await sub('messages',undefined,'GET');assert.equal(thread.data.messages.filter(m=>m.id===gift.id).length,1);assert.equal(thread.data.messages.find(m=>m.id===gift.id).extra.amount,5000);
for(const amount of [10000,20000])assert.equal((await admin('gift-request',{...gift,id:crypto.randomUUID(),amount})).status,200);
await admin('students',{studentId:target.id,conversationEnabled:false},'PATCH');assert.equal((await admin('gift-request',{...gift,id:crypto.randomUUID()})).status,403);await admin('students',{studentId:target.id,conversationEnabled:true},'PATCH');
Object.assign(env,{SQUARE_ENVIRONMENT:'production',SQUARE_LIVE_ENABLED:'true',SQUARE_ACCESS_TOKEN:'fixture',SQUARE_APPLICATION_ID:'production-fixture',SQUARE_LOCATION_ID:'fixture-location',SQUARE_WEBHOOK_SIGNATURE_KEY:'fixture',SQUARE_WEBHOOK_URL:'https://academy.test/api/education/payments/webhook',SQUARE_SITE_URL:'https://academy.test'});
const orders=new Map(),payments=new Map(),chargeKeys=new Map(),orderKeys=new Map();let calls=0,lastCharge,uncertainGift=false;
env.SQUARE_FETCH=async(url,options)=>{const path=new URL(url).pathname,b=options.body?JSON.parse(options.body):null;
 if(path.endsWith('/orders')){if(!orderKeys.has(b.idempotency_key)){const order={...b.order,id:'gift-order-'+(orders.size+1),tenders:[]};orders.set(order.id,order);orderKeys.set(b.idempotency_key,order);}return Response.json({order:orderKeys.get(b.idempotency_key)});}
 if(path.includes('/orders/'))return Response.json({order:orders.get(path.split('/').at(-1))});
 if(path.endsWith('/payments')){lastCharge=b;if(!chargeKeys.has(b.idempotency_key)){calls++;const p={id:'gift-payment-'+calls,order_id:b.order_id,location_id:'fixture-location',status:'COMPLETED',amount_money:b.amount_money,total_money:b.amount_money,updated_at:new Date().toISOString()};payments.set(p.id,p);chargeKeys.set(b.idempotency_key,p);orders.get(b.order_id).tenders=[{payment_id:p.id}];}if(uncertainGift){uncertainGift=false;return Response.json({errors:[{code:'INTERNAL_SERVER_ERROR'}]},{status:503});}return Response.json({payment:chargeKeys.get(b.idempotency_key)});}
 if(path.includes('/payments/'))return Response.json({payment:payments.get(path.split('/').at(-1))});throw Error('Unexpected provider request');};
assert.equal((await admin('gift/prepare',{requestId:gift.id})).status,403);
assert.equal((await sub('gift/prepare',{requestId:gift.id,amount:1})).status,400);
const second={id:crypto.randomUUID()};await env.DB.prepare("INSERT INTO chat_students(id,user_id,name,email,status,created_at) VALUES(?,'extra-other','Other fixture','other@example.test','active',?)").bind(second.id,Date.now()).run();
const foreignGift={id:crypto.randomUUID(),studentId:second.id,amount:5000};await admin('gift-request',foreignGift);assert.equal((await sub('gift/prepare',{requestId:foreignGift.id})).status,404);
const prepared=await sub('gift/prepare',{requestId:gift.id});assert.equal(prepared.status,200,JSON.stringify(prepared.data));assert.equal(prepared.data.plan.amount,5000);assert.equal(prepared.data.mode,'production');await sub('gift/prepare',{requestId:gift.id});assert.equal(orders.size,1);
const attempt={requestId:gift.id,attemptId:crypto.randomUUID(),sourceId:'cnon:fixture'};
const charged=await sub('gift/charge',attempt);assert.equal(charged.status,200,JSON.stringify(charged.data));assert.equal(charged.data.paid,true);assert.equal(lastCharge.amount_money.amount,5000);assert.equal(lastCharge.amount_money.currency,'GBP');assert.equal(lastCharge.autocomplete,true);
assert.equal((await sub('gift/charge',{...attempt,attemptId:crypto.randomUUID()})).data.paid,true);assert.equal(calls,1,'Paid request cannot be paid twice');assert.equal((await sub('gift/prepare',{requestId:gift.id})).data.paid,true);assert.equal((await sub('session',undefined,'GET')).status,200);

// Request/payment data remains scoped to its recipient and private metadata.
let paidThread=await sub('messages',undefined,'GET');const paidGift=paidThread.data.messages.find(m=>m.id===gift.id);assert.equal(paidGift.extra.paymentStatus,'paid');assert(!JSON.stringify(paidGift).includes('cnon:'));assert(!JSON.stringify(paidGift).includes('gift-payment-'));
assert([401,403].includes((await request('/api/chat/gift-request',{method:'POST',account:'learner',data:{...gift,id:crypto.randomUUID()}})).status));
assert.equal((await request('/api/chat/gift/prepare',{method:'POST',cookie,origin:'https://evil.test',data:{requestId:gift.id}})).status,403);
assert.equal((await sub('gift/charge',{requestId:foreignGift.id,attemptId:crypto.randomUUID(),sourceId:'cnon:fixture'})).status,404);
// Concurrent preparation/charge and unknown provider reply reconcile the same immutable request.
await env.DB.prepare('DELETE FROM chat_limits').run();
const raceGift={id:crypto.randomUUID(),studentId:target.id,amount:10000};await admin('gift-request',raceGift);
const beforeOrders=orders.size;const ready=await Promise.all([sub('gift/prepare',{requestId:raceGift.id}),sub('gift/prepare',{requestId:raceGift.id})]);assert(ready.every(x=>x.status===200));assert.equal(orders.size,beforeOrders+1);
uncertainGift=true;const beforeCharges=calls;const firstAttempt={requestId:raceGift.id,attemptId:crypto.randomUUID(),sourceId:'cnon:fixture'};assert.equal((await sub('gift/charge',firstAttempt)).status,503);assert.equal((await sub('gift/prepare',{requestId:raceGift.id})).data.paid,true);assert.equal(calls,beforeCharges+1);
const untouched=await env.DB.prepare('SELECT code_hash,code_expires,status FROM chat_students WHERE id=?').bind(target.id).first();
await admin('students',{studentId:target.id,archived:true},'PATCH');assert.equal((await sub('session',undefined,'GET')).status,200);assert.deepEqual(await env.DB.prepare('SELECT code_hash,code_expires,status FROM chat_students WHERE id=?').bind(target.id).first(),untouched);assert((await sub('messages',undefined,'GET')).data.messages.some(m=>m.id===gift.id));
// Paused and revoked access cannot start a charge, including during a provider await.
const pausedGift={id:crypto.randomUUID(),studentId:target.id,amount:20000};await admin('gift-request',pausedGift);await sub('gift/prepare',{requestId:pausedGift.id});const beforePause=calls;
await admin('students',{studentId:target.id,conversationEnabled:false},'PATCH');assert.equal((await sub('gift/charge',{requestId:pausedGift.id,attemptId:crypto.randomUUID(),sourceId:'cnon:fixture'})).status,403);assert.equal(calls,beforePause);await admin('students',{studentId:target.id,conversationEnabled:true},'PATCH');
const transport=env.SQUARE_FETCH;let revoked=false;env.SQUARE_FETCH=async(url,options)=>{if(!revoked&&new URL(url).pathname.startsWith('/v2/orders/')){revoked=true;await env.DB.prepare('DELETE FROM chat_sessions WHERE student_id=?').bind(target.id).run();}return transport(url,options);};
const denial=await sub('gift/charge',{requestId:pausedGift.id,attemptId:crypto.randomUUID(),sourceId:'cnon:fixture'});assert([401,403,503].includes(denial.status));assert.equal(calls,beforePause,'Revoked payer cannot charge after asynchronous reconciliation');
const c={window:{},document:{addEventListener(){}},eduEscape:s=>String(s).replaceAll('<','&lt;').replaceAll('"','&quot;')};vm.createContext(c);vm.runInContext(fs.readFileSync('public/chat-extras.js','utf8'),c);
const fixture={id:crypto.randomUUID(),from:'admin',extra:{kind:'gift',amount:5000,paymentStatus:'pending'}};assert.match(c.window.ChatExtras.message(fixture,'client'),/Review gift/);assert.doesNotMatch(c.window.ChatExtras.message(fixture,'admin'),/data-review-gift/);assert.doesNotMatch(c.window.ChatExtras.message({...fixture,from:'client'},'client'),/data-review-gift/);assert.match(c.window.ChatExtras.message({...fixture,extra:{...fixture.extra,paymentStatus:'paid'}},'client'),/Gift received/);assert.doesNotMatch(c.window.ChatExtras.message({...fixture,extra:{...fixture.extra,paymentStatus:'paid'}},'client'),/data-review-gift/);
assert.match(fs.readFileSync('public/chat-gift-checkout.js','utf8'),/squarePrepareWallets/);assert.match(fs.readFileSync('public/chat-extras.css','utf8'),/prefers-reduced-motion/);assert.doesNotMatch(fs.readFileSync('public/education-dashboard.js','utf8'),/data-media-request/);assert.doesNotMatch(fs.readFileSync('scripts/build.mjs','utf8'),/chat-paid-gifts/);
console.log('Live cash requests and archive passed: owner-only reversible archive, preserved code/session/history, fixed optional gifts, private recipient-bound metadata, CSRF/role/paused/revoked denial, review before charge, authoritative paid cards, exact retry/concurrency and uncertain-payment recovery, unchanged gift prices and no paid scenes. All accounts/providers synthetic.');
