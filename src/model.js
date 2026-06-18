const uid=(prefix='id')=>`${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;

export const ROBOT_TYPES=['Code & Go','Botley','Botzees','Mbot2'];
const normalizeRobot=value=>{
 const s=cellText(value);
 if(/botley/i.test(s))return 'Botley';
 if(/botzees/i.test(s))return 'Botzees';
 if(/mbot\s*2/i.test(s))return 'Mbot2';
 if(/code\s*&?\s*go/i.test(s))return 'Code & Go';
 return 'Code & Go';
};

export const sampleSchool={
 id:'school-demo',name:'โรงเรียนอนุบาลเชียงใหม่',year:'2569',term:'1',
 classrooms:[{id:'class-demo',name:'ป.4/1',students:[
  {id:'s1',no:1,name:'เด็กชายภาคิน ศรีสุข'},{id:'s2',no:2,name:'เด็กหญิงปุณณภา ใจดี'},
  {id:'s3',no:3,name:'เด็กชายธนกฤต พูนทรัพย์'},{id:'s4',no:4,name:'เด็กหญิงกัญญาวีร์ แสงทอง'},
  {id:'s5',no:5,name:'เด็กชายณัฐดนัย คงมั่น'},{id:'s6',no:6,name:'เด็กหญิงพิชญาภา วงศ์ดี'},
  {id:'s7',no:7,name:'เด็กชายศุภวิชญ์ มีสุข'},{id:'s8',no:8,name:'เด็กหญิงธัญชนก พิพัฒน์'}]}],
 sessions:[{id:'session-demo',classId:'class-demo',test:'ครั้งที่ 1',date:'2026-06-18',robot:'Code & Go',exam:'Intermediate 1',trainer:'ครูณัฐวุฒิ ใจงาม',feedback:{detail:'นักเรียนทำภารกิจควบคุมหุ่นยนต์เดินลอดอุโมงค์และกลับสู่จุดเริ่มต้น',summary:'นักเรียนส่วนใหญ่ผ่านเกณฑ์และเข้าใจลำดับคำสั่ง แนะนำให้ฝึกการวางแผนก่อนเริ่มภารกิจ'},entries:{s1:{score:'44',time:'02:31'},s2:{score:'47',time:'02:12'},s3:{score:'39',time:'03:05'},s4:{score:'',time:'',absent:true},s5:{score:'42',time:'02:48'},s6:{score:'45',time:'02:26'},s7:{score:'36',time:'03:19'},s8:{score:'49',time:'01:58'}}}]
};

const cellText=v=>String(v??'').trim().replace(/\s+/g,' ');
const isStudentName=v=>{const s=cellText(v);return s.length>3&&(/[ก-๙]/.test(s)||/student|เด็ก/i.test(s))&&!/โรงเรียน|ชั้น|หลักสูตร|คะแนน|เวลา|ครั้งที่|หมายเหตุ|ลำดับ|ชื่อ|สกุล/.test(s)};
const normalizeTime=v=>{if(v==null||v==='')return '';const s=String(v).trim();if(s.includes(':'))return s;const n=Number(v);if(!Number.isFinite(n))return '';const min=Math.trunc(n),sec=Math.round((n-min)*100);return `${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`};
const normalizeExam=(value,n)=>{const s=cellText(value);if(/basic|begin/i.test(s))return `Basic ${n}`;if(/advance/i.test(s))return `Advance ${n}`;return `Intermediate ${n}`};
const parseDate=v=>{const s=cellText(v);if(/^\d{6}$/.test(s)){const y=+s.slice(0,2)+2000,m=+s.slice(2,4),d=+s.slice(4,6);if(m>=1&&m<=12&&d>=1&&d<=31)return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`}return new Date().toISOString().slice(0,10)};

export async function parseSchoolWorkbook(arrayBuffer,fileName){
 const XLSX=await import('xlsx');
 const wb=XLSX.read(arrayBuffer,{type:'array'});
 const sheets=wb.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:null})}));
 const top=(sheets[0]?.rows||[]).slice(0,10).flat().map(cellText).find(v=>/^โรงเรียน/.test(v));
 const cleanSchoolName = (top || fileName).replace(/\.(xlsx|xls)$/i,'').replace(/^คะแนนทดสอบ\s*/,'').replace(/^โรงเรียน\s*/,'').trim();
 const school={id:uid('school'),name:cleanSchoolName,year:'2568',term:'1',classrooms:[],sessions:[]};

 for(const sheet of sheets){
  const students=[];let firstStudentRow=Infinity;
  sheet.rows.forEach((row,ri)=>{for(let c=0;c<Math.min(row.length, 5);c++){const no=Number(row[c]);if(Number.isInteger(no)&&no>0&&no<300&&isStudentName(row[c+1])){students.push({id:uid('student'),no,name:cellText(row[c+1])});firstStudentRow=Math.min(firstStudentRow,ri);break}}});
  if(!students.length)continue;
  const classId=uid('class');
  const className=sheet.name.replace(/^(.*)\.(\d+)$/,'$1/$2').replace(/Sheet\d+/i, `ห้อง ${school.classrooms.length + 1}`);
  school.classrooms.push({id:classId,name:className,students});
  const scoreCols=[];
  for(let r=0;r<Math.min(firstStudentRow,20);r++) {
    for(let c=0;c<(sheet.rows[r]?.length||0)-1;c++) {
      const val = cellText(sheet.rows[r][c]);
      if((val==='50' || val.includes('คะแนน')) && /เวลา|วินาที/i.test(cellText(sheet.rows[r][c+1]))) scoreCols.push(c);
    }
  }
  [...new Set(scoreCols)].forEach((col,index)=>{
   const metaRows=sheet.rows.slice(0,firstStudentRow);const testNo=metaRows.map(r=>r[col]).find(v=>Number.isInteger(Number(v))&&Number(v)>0&&Number(v)<10);
   const robot=normalizeRobot(metaRows.map(r=>cellText(r[col+1])).find(v=>/code|botley|botzees|mbot\s*2/i.test(v)));
   const exam=normalizeExam(metaRows.map(r=>cellText(r[col+1])).find(v=>/inter|advance|begin|basic/i.test(v)),testNo||index+1);
   const dateRaw=metaRows.map(r=>r[col+1]).find(v=>/^\d{6}$/.test(cellText(v)));
   const entries={};students.forEach((student,si)=>{const source=sheet.rows[firstStudentRow+si]||[],score=source[col],time=source[col+1];entries[student.id]={score:typeof score==='number'?String(score):'',time:normalizeTime(time),absent:String(score).toLowerCase()==='x'}});
   school.sessions.push({id:uid('session'),classId,test:`ครั้งที่ ${testNo||index+1}`,date:parseDate(dateRaw),robot,exam,trainer:'',feedback:{detail:'',summary:''},entries});
  });
  if(!scoreCols.length)school.sessions.push({id:uid('session'),classId,test:'ครั้งที่ 1',date:new Date().toISOString().slice(0,10),robot:'Code & Go',exam:'Intermediate 1',trainer:'',feedback:{detail:'',summary:''},entries:{}});
 }
 return school;
}

export const calcStats=students=>{const present=students.filter(s=>!s.absent),scores=present.map(s=>Number(s.score)).filter(v=>Number.isFinite(v)&&v>=0),passed=scores.filter(v=>v>=35).length;return {all:students.length,absent:students.length-present.length,present:present.length,avg:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:0,rate:scores.length?passed/scores.length*100:0}};

const timeToSeconds=value=>{
 const text=String(value??'').trim();
 if(!text)return Number.NaN;
 const parts=text.split(/[:.]/).map(Number);
 if(parts.length===2&&parts.every(Number.isFinite))return parts[0]*60+parts[1];
 const seconds=Number(text);
 return Number.isFinite(seconds)?seconds:Number.NaN;
};

export const calcRanks=students=>{
 const ranked=students
  .filter(student=>!student.absent&&student.score!==''&&student.score!=null&&Number.isFinite(Number(student.score)))
  .map(student=>{
   const timeValue=timeToSeconds(student.time);
   return {...student,scoreValue:Number(student.score),timeValue:Number.isFinite(timeValue)?timeValue:Number.POSITIVE_INFINITY};
  })
  .sort((a,b)=>b.scoreValue-a.scoreValue||a.timeValue-b.timeValue||Number(a.no)-Number(b.no));
 const ranks={};
 ranked.forEach((student,index)=>{
  const previous=ranked[index-1];
  ranks[student.id]=previous&&student.scoreValue===previous.scoreValue&&student.timeValue===previous.timeValue?ranks[previous.id]:index+1;
 });
 return ranks;
};
