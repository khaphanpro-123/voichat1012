"use client";
import { useState } from "react";
export default function Review() {
  const [age,setAge] = useState("g7_9"), [rows,setRows] = useState<any[]>([]), [message,setMessage] = useState("");
  const [code,setCode] = useState(""), [plan,setPlan] = useState<any>({}), [confirm,setConfirm] = useState<Record<string,boolean>>({});
  const [materials,setMaterials] = useState<any[]>([]);
  const [curriculumConfirmed,setCurriculumConfirmed] = useState(false);
  async function load() { try {
    const response = await fetch(`/api/assessment-review?ageGroup=${age}&participantCode=${encodeURIComponent(code)}`);
    const data = await response.json(); if (!response.ok) throw new Error("Cần tài khoản giáo viên được cấp quyền và môi trường nghiên cứu đã bật.");
    setRows(data.forms); setPlan(data.plan ?? {}); setMaterials(data.materials??[]); setConfirm({}); setCurriculumConfirmed(false); setMessage("");
  } catch(e) { setRows([]); setMessage((e as Error).message); } }
  async function send(body: any) { const r = await fetch("/api/assessment-review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    if(!r.ok) throw new Error("Không lưu được: kiểm tra nhóm tuổi, hash, lịch, múi giờ hoặc tải lại revision."); }
  async function review(row: any,status: string) { try { await send({ action:"form",ageGroup:age,stage:row.form.stage,formHash:row.formHash,revision:row.approval?.revision??0,status,confirmWholeForm:confirm[row.form.formId]===true }); await load(); setMessage("Đã lưu quyết định nguyên đề."); } catch(e){setMessage((e as Error).message);} }
  async function schedule() { try { await send({action:"plan",participantCode:code,ageGroup:age,revision:plan.revision??0,
    baselineClosesAt:plan.baselineClosesAt,trainingCompletedAt:plan.trainingCompletedAt,curriculumLinks:plan.curriculumLinks,confirmCurriculum:curriculumConfirmed,immediateWindowHours:Number(plan.immediateWindowHours),delayedAfterHours:Number(plan.delayedAfterHours),delayedWindowHours:Number(plan.delayedWindowHours),note:plan.note}); await load(); setMessage("Đã lưu lịch và nguồn xác nhận mốc luyện tập; không phải phê duyệt nghiên cứu."); } catch(e){setMessage((e as Error).message);} }
  return <main style={{maxWidth:1050,margin:"auto",padding:30,fontSize:18}}><h1>Duyệt bộ đo theo nhóm tuổi</h1><p>Đọc đủ câu hỏi, đáp án, rubric và cách hỗ trợ trước khi duyệt toàn bộ form. Các đề hiện là bản nháp chưa xác thực.</p>
    <p><a href="/teaching/admissions">Cấp mã pretest trước khi nhập mã để cấu hình lịch</a></p>
    <select value={age} onChange={e=>{setAge(e.target.value);setRows([]);setPlan({});}}>{['g7_9','g11_12','g15_16','g18_19'].map(g=><option key={g}>{g}</option>)}</select>{" "}<input value={code} onChange={e=>setCode(e.target.value)} placeholder="Mã người tham gia đã được cấp"/>{" "}<button onClick={load}>Tải đề và lịch</button><p role="status">{message}</p>
    {rows.map(row=><section key={row.form.formId} style={{border:"1px solid #ccd7e3",padding:22,marginTop:20}}><h2>{row.form.purpose} · {row.approval?.status??"Chưa duyệt"}</h2>
      <details><summary>Xem nguyên đề, đáp án và rubric</summary><p>{row.form.instructions}</p><p>{row.form.support.assistanceRule}</p><p>{row.form.support.responseAccommodation}</p>
        {row.form.items.map((item:any,i:number)=><article key={item.itemId} style={{borderTop:"1px solid #ddd",padding:16}}><h3>Câu {i+1} · {item.targetWord}</h3><p>Nghĩa đích: {item.targetSense} · {item.construct}</p><p>{item.prompt}</p>
          {item.options&&<ol>{item.options.map((o:any)=><li key={o.id}>{o.id}: {o.text}</li>)}</ol>}
          <p>Đáp án cố định: {item.answerKey??item.acceptedResponses?.join(" / ")??"Không tự chấm — cần người chấm độc lập"}</p>
          <p>Rubric {item.rubric.version}: {item.rubric.criteria.join("; ")}</p><p>{item.rubric.anchors.join("; ")}</p><small>{item.itemId} · {item.contextId}</small>
        </article>)}
      </details>
      <label><input type="checkbox" checked={confirm[row.form.formId]??false} onChange={e=>setConfirm(old=>({...old,[row.form.formId]:e.target.checked}))}/> Tôi đã kiểm tra nguyên đề cho nhóm tuổi này</label><p><button disabled={!confirm[row.form.formId]} onClick={()=>review(row,"approved")}>Duyệt nguyên đề</button>{" "}<button onClick={()=>review(row,"rejected")}>Từ chối</button>{" "}<button onClick={()=>review(row,"revoked")}>Thu hồi</button></p></section>)}
    {rows.length>0&&<section><h2>Lịch kiểm tra riêng</h2><p>Không có lịch mặc định. Nhập mốc có múi giờ, ví dụ 2027-01-15T09:00:00+07:00. Mốc kết thúc luyện tập do giáo viên xác nhận và cần ghi nguồn; chỉ nhập sau khi hoạt động đã kết thúc. Tuổi phải được xác minh theo đề cương.</p>
      <h3>Nối từng từ đích với học liệu luyện tập đã duyệt</h3><p>Chọn học liệu đúng từ và xác nhận đúng nghĩa đích. Nếu chưa có học liệu tương ứng, cần xây dựng/duyệt ngân hàng luyện tập trước; hệ thống sẽ chặn lịch thật.</p>
      {rows[0].form.items.map((item:any)=><label key={item.targetId} style={{display:"block",marginTop:12}}>{item.targetWord} · {item.targetSense}
        <select value={(plan.curriculumLinks??[]).find((x:any)=>x.targetId===item.targetId)?.materialItemId??""} onChange={e=>{
          const m=materials.find(x=>x.itemId===e.target.value);setPlan((old:any)=>({...old,curriculumLinks:[...(old.curriculumLinks??[]).filter((x:any)=>x.targetId!==item.targetId),...(m?[{targetId:item.targetId,materialItemId:m.itemId,materialSenseId:m.senseId,materialRevision:m.revision,confirmedSense:item.targetSense}]:[])]}));
        }}><option value="">Chưa nối học liệu đã duyệt</option>{materials.filter(m=>m.word.toLowerCase()===item.targetWord.toLowerCase()).map(m=><option value={m.itemId} key={m.itemId}>{m.word} — {m.definition} · tôi xác nhận đúng nghĩa đích</option>)}</select></label>)}
      {[["baselineClosesAt","Đóng pretest"],["trainingCompletedAt","Kết thúc luyện tập (có thể chưa có)"],["immediateWindowHours","Cửa sổ posttest ngay (giờ)"],["delayedAfterHours","Khoảng trì hoãn từ kết thúc luyện tập (giờ)"],["delayedWindowHours","Cửa sổ delayed test (giờ)"],["note","Nguồn xác nhận mốc/lý do cấu hình"]].map(([field,label])=><label key={field} style={{display:"block",marginTop:12}}>{label}<input value={plan[field]??""} onChange={e=>setPlan((old:any)=>({...old,[field]:e.target.value}))} style={{display:"block",width:"100%",padding:10}}/></label>)}
      <p><label><input type="checkbox" checked={curriculumConfirmed} onChange={e=>setCurriculumConfirmed(e.target.checked)}/> Tôi đã đối chiếu từng nghĩa đích với học liệu nguồn; đây là xác nhận chuyên môn của tôi, không phải hệ thống tự xác minh nghĩa.</label></p>
      <button onClick={schedule} disabled={!code||!curriculumConfirmed}>Lưu lịch có phiên bản</button><p>Việc duyệt này không tự tuyển người học, xác thực tuổi, tạo đồng ý tham gia hoặc cho phép lưu câu trả lời gốc.</p>
    </section>}
  </main>;
}
