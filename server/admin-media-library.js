// Owner-only, read-only index of files already shared in conversations.
async function adminMediaLibrary(request,env,url){
 const owner=!!request.headers.get('oai-authenticated-user-id')&&request.headers.get('oai-authenticated-user-email')?.toLowerCase()===EDUCATION_OWNER&&request.headers.get('x-chat-role')!=='student';
 if(!owner)return json({error:'Goddess access required.'},403);
 if(request.method!=='GET')return json({error:'Method not allowed.'},405);
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 for(const key of url.searchParams.keys())if(!['student','type','cursor'].includes(key)||url.searchParams.getAll(key).length!==1)return json({error:'Invalid library filters.'},400);
 const student=url.searchParams.get('student')||'',type=url.searchParams.get('type')||'all',cursor=url.searchParams.get('cursor');
 if(student&&!uuid.test(student)||!['all','photo','video','voice'].includes(type))return json({error:'Invalid library filters.'},400);
 let beforeSeq=Number.MAX_SAFE_INTEGER,beforeId='ffffffff-ffff-ffff-ffff-ffffffffffff';
 if(cursor){const parts=cursor.split(':');beforeSeq=Number(parts[0]);beforeId=parts[1];if(parts.length!==2||!/^\d+$/.test(parts[0])||!Number.isSafeInteger(beforeSeq)||beforeSeq<1||!uuid.test(beforeId||''))return json({error:'Invalid library cursor.'},400);}
 const mime={all:'%',photo:'image/%',video:'video/%',voice:'audio/%'}[type];
 // Always join through an actual message; uploads alone are never library items.
 // The composite cursor keeps every asset when a page ends inside an album.
 const rows=await db(env).prepare(`WITH shared AS (
 SELECT DISTINCT m.seq,m.id AS message_id,m.student_id,s.name AS student_name,m.sender,m.created_at AS at,f.id,f.name,f.mime,f.size,f.storage_key
 FROM chat_messages m JOIN chat_students s ON s.id=m.student_id
 LEFT JOIN prototype_settings a ON a.id='chat-album:'||m.id
 CROSS JOIN LATERAL (
  SELECT m.attachment_id AS id
  UNION
  SELECT value FROM jsonb_array_elements_text(CASE WHEN a.content::jsonb->>'studentId'=m.student_id AND a.content::jsonb->>'role'=m.sender AND jsonb_typeof(a.content::jsonb->'attachmentIds')='array' THEN a.content::jsonb->'attachmentIds' ELSE '[]'::jsonb END) WITH ORDINALITY AS album(value,position) WHERE position<=10
 ) attachments
 JOIN media_files f ON f.id=attachments.id AND f.role=m.sender AND ((f.scope='chat' AND f.student_id=m.student_id) OR (f.scope='feed' AND f.user_id='goddess-broadcast'))
 WHERE m.attachment_id IS NOT NULL ${student?'AND m.student_id=?':''}
 AND (f.mime LIKE 'image/%' OR f.mime LIKE 'video/%' OR f.mime LIKE 'audio/%') AND f.mime LIKE ?
 AND (m.seq<? OR (m.seq=? AND f.id<?))
 ) SELECT * FROM shared ORDER BY seq DESC,id DESC LIMIT 49`).bind(...(student?[student]:[]),mime,beforeSeq,beforeSeq,beforeId).all();
 const files=rows.results.slice(0,48).map(f=>({...mediaDescriptor(f),seq:f.seq,messageId:f.message_id,studentId:f.student_id,studentName:f.student_name,from:f.sender,at:f.at,galleryKey:f.seq+':'+f.id})),last=files.at(-1);
 const students=!cursor?(await db(env).prepare('SELECT id,name FROM chat_students ORDER BY lower(name),id').all()).results:undefined;
 return json({files,hasMore:rows.results.length>48,nextCursor:rows.results.length>48&&last?last.seq+':'+last.id:null,...(students?{students}:{})});
}
