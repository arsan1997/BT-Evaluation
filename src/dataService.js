import {supabase} from './supabase';

const must=({data,error})=>{if(error)throw error;return data};
const chunks=a=>a.length?a:null;
export async function loadSchools(){
 const schools=must(await supabase.from('schools').select('*').eq('is_deleted',false).order('created_at'))||[];if(!schools.length)return [];
 const ids=schools.map(s=>s.id),classrooms=must(await supabase.from('classrooms').select('*').in('school_id',ids).order('created_at'))||[];
 const classIds=classrooms.map(c=>c.id),students=classIds.length?must(await supabase.from('students').select('*').in('classroom_id',classIds).order('student_no')):[];
 const sessions=classIds.length?must(await supabase.from('test_sessions').select('*').in('classroom_id',classIds).order('created_at')):[];
 const sessionIds=sessions.map(s=>s.id),results=sessionIds.length?must(await supabase.from('test_results').select('*').in('session_id',sessionIds)):[];
 return schools.map(s=>({id:s.id,name:s.name,year:s.academic_year,term:s.term,classrooms:classrooms.filter(c=>c.school_id===s.id).map(c=>({id:c.id,name:c.name,students:students.filter(st=>st.classroom_id===c.id).map(st=>({id:st.id,no:st.student_no,prefix:st.prefix||'',firstName:st.first_name||'',lastName:st.last_name||'',name:st.full_name}))})),sessions:sessions.filter(x=>classrooms.some(c=>c.school_id===s.id&&c.id===x.classroom_id)).map(x=>({id:x.id,classId:x.classroom_id,test:x.test_name,date:x.test_date,robot:x.robot_type,exam:x.exam_set,trainer:x.trainer,feedback:{detail:x.detail||'',summary:x.summary||''},entries:Object.fromEntries(results.filter(r=>r.session_id===x.id).map(r=>[r.student_id,{score:r.score==null?'':String(r.score),time:r.time_value||'',absent:r.absent}]))}))}));
}

export async function saveSchools(schools,userId){
 const schoolRows=schools.map(s=>({id:String(s.id),name:s.name,academic_year:String(s.year),term:String(s.term),created_by:userId,updated_at:new Date().toISOString()}));
 must(await supabase.from('schools').upsert(schoolRows,{onConflict:'id'}));
 must(await supabase.from('school_members').upsert(schools.map(s=>({school_id:String(s.id),user_id:userId,role:'admin'})),{onConflict:'school_id,user_id'}));
 const classroomRows=schools.flatMap(s=>s.classrooms.map(c=>({id:String(c.id),school_id:String(s.id),name:c.name})));
 if(chunks(classroomRows))must(await supabase.from('classrooms').upsert(classroomRows,{onConflict:'id'}));
 const studentRows=schools.flatMap(s=>s.classrooms.flatMap(c=>c.students.map(st=>({id:String(st.id),classroom_id:String(c.id),student_no:Number(st.no),prefix:st.prefix||null,first_name:st.firstName||null,last_name:st.lastName||null,full_name:st.name,active:true}))));
 if(chunks(studentRows))must(await supabase.from('students').upsert(studentRows,{onConflict:'id'}));
 const sessionRows=schools.flatMap(s=>s.sessions.map(x=>({id:String(x.id),classroom_id:String(x.classId),test_name:x.test,test_date:x.date||null,robot_type:x.robot,exam_set:x.exam,trainer:x.trainer||'',detail:x.feedback?.detail||'',summary:x.feedback?.summary||''})));
 if(chunks(sessionRows))must(await supabase.from('test_sessions').upsert(sessionRows,{onConflict:'id'}));
 const resultRows=schools.flatMap(s=>s.sessions.flatMap(x=>Object.entries(x.entries||{}).map(([studentId,r])=>({session_id:String(x.id),student_id:String(studentId),score:r.score===''||r.score==null?null:Number(r.score),time_value:r.time||'',absent:Boolean(r.absent),updated_by:userId}))));
 if(chunks(resultRows))must(await supabase.from('test_results').upsert(resultRows,{onConflict:'session_id,student_id'}));
}

export async function deleteSchool(schoolId){
 must(await supabase.from('schools').update({is_deleted:true}).eq('id',String(schoolId)));
}
