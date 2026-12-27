"use client";
import {useState} from "react";
import {createStudySimulation,simulateStudy,exportStudySimulation,type SimAssets} from "@/lib/studySimulation";
import type {StudyAgeGroup} from "@/lib/studyProtocol";
export default function Preview({assets}:{assets:SimAssets}){
 const [s,setS]=useState(()=>createStudySimulation(assets,"g7_9")),[role,setRole]=useState("teacher"),[confirm,setConfirm]=useState(false),[invitation,setInvitation]=useState(""),[arm,setArm]=useState("dart"),[message,setMessage]=useState(""),[answers,setAnswers]=useState<Record<string,string>>({}),[test,setTest]=useState<"A"|"B"|"C"|null>(null);
 const card={background:"white",border:"1px solid #d8e4ed",borderRadius:22,padding:28,marginTop:22};
 const button={padding:"13px 20px",background:"#123e61",color:"white",borderRadius:12,border:"none",margin:"7px 9px 7px 0",fontSize:18,cursor:"pointer"};
 const words=assets.banks.filter(w=>w.ageGroup===s.ageGroup), f=test?assets.forms.find(x=>x.ageGroup===s.ageGroup&&x.stage===test):null;
 const stages=["Duyệt","Cấp mã","Pretest A","Phân nhóm","Luyện tập","Posttest B","Trì hoãn C","Xuất dữ liệu"];
 const index=s.phase==="review"?0:["invite","claim"].includes(s.phase)?1:s.phase==="A"?2:s.phase==="allocate"?3:s.phase==="practice"?4:s.phase==="B"?5:s.phase==="wait-C"?6:s.phase==="complete"?7:-1;
 // Validate before updating React state; rejected actions leave the snapshot intact.
 function run(action:string,payload:any={}){try{const next=simulateStudy(s,action,assets,payload);setS(next);setMessage("Đã thực hiện thao tác GIẢ.");return true;}catch(e){setMessage((e as Error).message==="Outside protocol assessment window"?"Chưa đến hoặc đã quá thời gian làm bài theo protocol GIẢ. Dữ liệu đang nhập được giữ nguyên.":(e as Error).message);return false;}}
 function openTest(stage:"A"|"B"|"C"){if(test)return;setTest(stage);setAnswers({});setRole("learner");setMessage("Bộ đề nháp công khai trong demo, không phải bài đo mù.");}
 function submit(){if(!f)return; if(run("submit-test",{stage:f.stage,responses:f.items.map(i=>({itemId:i.itemId,response:answers[i.itemId]?.trim()||null}))})){setTest(null);setAnswers({});}}
 function training(){try{let next=s;for(let i=0;i<12;i++)next=simulateStudy(next,"practice",assets,{recall:i%5===0?0:1});setS(next);setMessage("Đã tạo 12 lượt GIẢ, gồm phản hồi đúng/sai cố định để kiểm luồng; không phải dữ liệu người học.");}catch(e){setMessage((e as Error).message);}}
 function download(){try{const output=exportStudySimulation(s),url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="SYNTHETIC-study-cycle.json";a.click();URL.revokeObjectURL(url);setMessage("Đã xuất JSON dữ liệu GIẢ. Không có token, hồ sơ quyền tham gia hoặc câu trả lời thô trong bản xuất.");}catch(e){setMessage((e as Error).message);}}
 function reset(g:StudyAgeGroup){setS(createStudySimulation(assets,g));setConfirm(false);setInvitation("");setTest(null);setAnswers({});setMessage("");setRole("teacher");}
 return <main style={{minHeight:"100vh",background:"#edf4f8",color:"#17374e",padding:"35px 5%",fontSize:19,lineHeight:1.6}}><div style={{maxWidth:1200,margin:"auto"}}>
  <p style={{fontWeight:800,color:"#a45113"}}>VIETTALK · PREVIEW · CHỈ DỮ LIỆU GIẢ</p><h1 style={{fontSize:44,lineHeight:1.2,margin:"12px 0"}}>Một hành trình nghiên cứu, từ đầu đến cuối</h1>
  <p>Chọn vai giáo viên hoặc người học để thử. Mọi thao tác ở bộ nhớ trang; tải lại sẽ xóa phiên. Đồng hồ, phê duyệt và phân nhóm bên dưới đều là mô phỏng, không gọi API nghiên cứu hay AI.</p>
  <p><a href="/demo/admissions">Demo cấp mã riêng</a> · <a href="/research/journey">Luồng thật có khóa truy cập</a></p>
  <label>Nhóm tuổi <select style={{fontSize:21,padding:10}} value={s.ageGroup} onChange={e=>reset(e.target.value as StudyAgeGroup)}><option value="g7_9">7–9</option><option value="g11_12">11–12</option><option value="g15_16">15–16</option><option value="g18_19">18–19</option></select></label>{" "}<button style={button} onClick={()=>setRole("teacher")}>Vai giáo viên</button><button style={button} onClick={()=>setRole("learner")}>Vai người học</button><button style={{...button,background:"#596c79"}} onClick={()=>reset(s.ageGroup)}>Bắt đầu lại</button>
  <ol style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(125px,1fr))",gap:10,padding:0,listStyle:"none",marginTop:24}}>{stages.map((x,i)=><li key={x} style={{padding:15,borderRadius:14,background:i===index?"#123e61":i<index?"#d5eee2":"white",color:i===index?"white":"#17374e",fontWeight:700}}>{i+1}. {x}</li>)}</ol>
  <div role="status" style={{background:"#fff4d4",padding:17,borderRadius:12}}>{message||"Bắt đầu bằng việc mô phỏng giáo viên duyệt học liệu và protocol."}</div>
  <p><strong>Đồng hồ GIẢ:</strong> {s.now} · <strong>Vai đang xem:</strong> {role==="teacher"?"Giáo viên":"Người học"}</p>
  {s.withdrawn?<section style={card}><h2>Đã rút hồ sơ GIẢ</h2><p>Mọi chuyển giai đoạn đã bị khóa. Chọn “Bắt đầu lại” để tạo phiên mô phỏng khác.</p><button style={button} onClick={download}>Xuất dấu vết giả hiện có</button></section>:<>
  {role==="teacher"&&<section style={card}><h2>Giáo viên kiểm soát điều kiện</h2>
   <p>6 mục từ–nghĩa, ba form A/B/C và protocol minh họa. Các tham số 24 giờ luyện tập, 72 giờ trì hoãn, hai lượt/mục chỉ để xem demo; chưa phải lịch nghiên cứu được duyệt.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>{words.map(w=><article key={w.id} style={{background:"#f0f6fa",borderRadius:12,padding:16}}><strong style={{fontSize:24}}>{w.word}</strong><p>{w.viDefinition}</p><small>{w.senseId}</small></article>)}</div>
   {s.phase==="review"&&<><label style={{display:"block",marginTop:18}}><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Tôi đang mô phỏng duyệt học liệu, nghĩa đích, bộ đo và protocol GIẢ; đây không phải phê duyệt thật.</label><button style={{...button,opacity:confirm?1:.4}} disabled={!confirm} onClick={()=>run("review")}>Ghi duyệt GIẢ</button></>}
   {s.phase==="invite"&&<button style={button} onClick={()=>run("invite")}>Tạo lời mời GIẢ</button>}
   {s.phase==="claim"&&<><p>Lời mời giả: <code>{s.invitation}</code></p><button style={button} onClick={()=>{setInvitation(s.invitation!);setRole("learner");}}>Chuyển sang người học</button></>}
   {s.phase==="allocate"&&<><p>Pretest A đã được giữ nguyên. Chọn nhánh chỉ để thử giao diện; không gọi lựa chọn này là phân bổ ngẫu nhiên.</p><select value={arm} onChange={e=>setArm(e.target.value)} style={{padding:10,fontSize:20}}><option value="dart">DART giả</option><option value="hlr">HLR giả</option></select><button style={button} onClick={()=>run("allocate",{condition:arm})}>Phân nhóm GIẢ sau pretest</button></>}
   {s.phase==="practice"&&<><p>HLR và DART cùng quy tắc WHAT/HOW; chỉ WHEN khác. Chưa tự gán CEFR hoặc điểm tổng.</p><button style={button} onClick={training}>Chạy 12 lượt dữ liệu GIẢ</button><button style={button} onClick={()=>run("advance",{to:"practice-close"})}>Đồng hồ GIẢ → đóng luyện tập</button><button style={button} onClick={()=>run("complete-practice")}>Xác nhận kết thúc luyện tập GIẢ</button></>}
   {["B","wait-C"].includes(s.phase)&&<button style={button} onClick={()=>run("advance",{to:"delayed-open"})}>Đồng hồ GIẢ → mở kiểm tra trì hoãn</button>}
   <details><summary>Xem cấu hình minh họa, chưa được duyệt</summary><pre style={{fontSize:14,whiteSpace:"pre-wrap"}}>{JSON.stringify(s.protocol,null,2)}</pre></details>
  </section>}
  <section style={card}><h2>Người học · giai đoạn hiện tại</h2>
   {s.phase==="claim"&&<><label>Lời mời giả <input style={{display:"block",padding:12,fontSize:20,width:"100%"}} value={invitation} onChange={e=>setInvitation(e.target.value)}/></label><button style={button} onClick={()=>run("claim",{invitation})}>Nhận mã một lần</button></>}
   {s.phase==="A"&&<button style={{...button,opacity:test ? 0.4 : 1}} disabled={test!==null} onClick={()=>openTest("A")}>Làm pretest A</button>}
   {s.phase==="allocate"&&<p>Đã nộp pretest; chờ giáo viên phân nhóm. Không tự suy CEFR từ sáu câu nháp.</p>}
   {s.phase==="practice"&&<><p><strong>{s.reviews.length} lượt giả đã hoàn tất.</strong> Mục đích là kiểm nhật ký và cách lấy d_prev; không suy hiệu quả ghi nhớ.</p><button style={button} onClick={()=>run("practice",{recall:1})}>Thêm một lượt nhớ GIẢ</button><button style={button} onClick={()=>run("practice",{recall:0})}>Thêm một lượt chưa nhớ GIẢ</button>{s.current&&<p>Mục vừa dùng: <strong>{s.current.word}</strong> · dạng {s.current.type} · d_prev: {String(s.current.dPrev)}</p>}</>}
   {s.phase==="B"&&<button style={{...button,opacity:test ? 0.4 : 1}} disabled={test!==null} onClick={()=>openTest("B")}>Làm posttest B</button>}
   {["B","wait-C"].includes(s.phase)&&<><p>Bài C chỉ nộp được khi đồng hồ giả tới cửa sổ đã định. Thiếu B không tự xóa cơ hội làm C.</p><button style={{...button,opacity:test ? 0.4 : 1}} disabled={test!==null} onClick={()=>openTest("C")}>Thử kiểm tra trì hoãn C</button></>}
   {s.phase==="complete"&&<><h3>Đã hoàn tất chuỗi dữ liệu GIẢ</h3><p>A gốc vẫn mang nhãn unallocated, B/C nối với phân bổ; câu sản sinh vẫn chờ chấm, không tạo điểm tổng hay kết quả nghiên cứu.</p><button style={button} onClick={download}>Tải dữ liệu GIẢ JSON</button></>}
   {!s.allocation&&!["A","claim","allocate"].includes(s.phase)&&<p>Chờ bước giáo viên duyệt và cấp mã giả.</p>}
   {s.allocation&&s.phase!=="complete"&&<button style={{...button,background:"#596c79"}} onClick={download}>Xuất dấu vết giả hiện có</button>}
   <button style={{...button,background:"#934b40"}} onClick={()=>run("withdraw")}>Rút hồ sơ GIẢ</button>
  </section>
  {f&&<section style={card}><h2>{f.purpose} · form {f.stage} · bản nháp</h2><p>{f.instructions}</p>{f.items.map((i,n)=><article key={i.itemId} style={{borderTop:"1px solid #dbe4eb",padding:"18px 0"}}><h3>Câu {n+1}</h3><p>{i.prompt}</p>{i.options?i.options.map(o=><label key={o.id} style={{display:"block",padding:8}}><input type="radio" name={i.itemId} checked={answers[i.itemId]===o.id} onChange={()=>setAnswers(old=>({...old,[i.itemId]:o.id}))}/>{" "}{o.text}</label>):<textarea aria-label={`Trả lời câu ${n+1}`} style={{width:"100%",minHeight:80,fontSize:20,padding:12}} maxLength={4000} value={answers[i.itemId]??""} onChange={e=>setAnswers(old=>({...old,[i.itemId]:e.target.value}))}/>}</article>)}<button style={button} onClick={submit}>Nộp bài GIẢ, ghi nhận câu bỏ trống</button><button style={{...button,background:"#596c79"}} onClick={()=>setTest(null)}>Đóng bản xem bài</button></section>}
  </>}
  <section style={card}><h2>Dấu vết kiểm thử</h2><p>{s.events.length} sự kiện · {s.reviews.length} lượt luyện tập · {s.assessments.length} bài đo. Không có tài khoản hoặc hồ sơ thật.</p><ol>{s.events.slice(-12).map((e,i)=><li key={i}><strong>{e.kind}</strong> · {e.at}</li>)}</ol></section>
 </div></main>;
}
