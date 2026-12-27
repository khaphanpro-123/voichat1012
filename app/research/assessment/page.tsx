"use client";
import { useState } from "react";
import type { PublicAssessmentForm, AssessmentStage } from "@/lib/ageAssessments";
export default function Assessment() {
  const [stage,setStage] = useState<AssessmentStage>("A"), [form,setForm] = useState<PublicAssessmentForm|null>(null);
  const [receipt,setReceipt] = useState(""), [answers,setAnswers] = useState<Record<string,string>>({}), [support,setSupport] = useState("none");
  const [message,setMessage] = useState(""), [ready,setReady] = useState(false), [busy,setBusy] = useState(false);
  async function request(body: any) {
    const token = sessionStorage.getItem("studyToken")??sessionStorage.getItem("baselineToken")??localStorage.getItem("participantToken");
    if (!token) throw new Error("Nhận lời mời pretest ở trang /research/access trước khi mở bài.");
    const r=await fetch("/api/research/assessments",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify(body)});
    const data=await r.json();if(!r.ok)throw new Error(data.message??"Không mở được bài đo");return data;
  }
  async function start() {setBusy(true);setReady(false);setForm(null);try{
    const data=await request({action:"issue",stage});setReceipt(data.receiptId);setForm(data.form);setAnswers({});setMessage("");
    requestAnimationFrame(()=>requestAnimationFrame(async()=>{try{await request({action:"display",receiptId:data.receiptId});setReady(true);}catch(e){setMessage((e as Error).message);}}));
  }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
  async function submit(){if(!form)return;setBusy(true);try{await request({action:"submit",receiptId:receipt,supportUsed:support,
    responses:form.items.map(i=>({itemId:i.itemId,response:answers[i.itemId]?.trim()?answers[i.itemId]:null}))});setForm(null);setReady(false);setAnswers({});setMessage("Đã nộp. Bài có câu sản sinh cần người chấm độc lập; không cung cấp đáp án giữa các lần đo.");
  }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
  async function withdraw(){const token=sessionStorage.getItem("baselineToken");if(!token)return;const r=await fetch("/api/research/admission/withdraw",{method:"POST",headers:{Authorization:`Bearer ${token}`}});if(r.ok){sessionStorage.removeItem("baselineToken");setForm(null);setReady(false);setMessage("Đã gửi yêu cầu rút quyền baseline. Liên hệ giáo viên theo quy trình hồ sơ nếu cần xử lý dữ liệu đã nộp.");}}
  return <main style={{maxWidth:900,margin:"auto",padding:30,fontSize:18}}><h1>Bài đo từ vựng</h1><p><a href="/research/access">Nhận quyền pretest từ lời mời của giáo viên</a> · <button onClick={withdraw}>Rút quyền baseline</button></p><p>Credential baseline chỉ mở pretest A. Luyện tập và các bài sau cần bước phân bổ được cho phép riêng.</p>
    <p><a href="/research/journey">Xem hành trình sau pretest và nhận quyền can thiệp từ giáo viên</a></p><select disabled={busy||!!form} value={stage} onChange={e=>setStage(e.target.value as AssessmentStage)}><option value="A">Pretest</option><option value="B">Posttest ngay</option><option value="C">Kiểm tra trì hoãn</option></select>{" "}<button disabled={busy||!!form} onClick={start}>Mở bài được phép</button><p role="status">{message}</p>
    {form&&<><p>{form.instructions}</p><p>{form.support.assistanceRule}</p>{form.items.map((item,i)=><section key={item.itemId} style={{padding:16,borderBottom:"1px solid #ddd"}}><h2 style={{fontSize:21}}>Câu {i+1}</h2><p>{item.prompt}</p>
      {item.options?item.options.map(o=><label key={o.id} style={{display:"block",padding:6}}><input type="radio" disabled={!ready||busy} name={item.itemId} checked={answers[item.itemId]===o.id} onChange={()=>setAnswers(a=>({...a,[item.itemId]:o.id}))}/>{o.text}</label>):<textarea disabled={!ready||busy} maxLength={4000} value={answers[item.itemId]??""} onChange={e=>setAnswers(a=>({...a,[item.itemId]:e.target.value}))} style={{width:"100%",minHeight:90}}/>}
      <button disabled={!ready||busy} onClick={()=>setAnswers(a=>({...a,[item.itemId]:""}))}>Để trống câu này</button></section>)}
      <p>Hỗ trợ đã nhận <select value={support} onChange={e=>setSupport(e.target.value)}><option value="none">Không có</option><option value="interface-only">Chỉ thao tác giao diện</option></select></p><button disabled={!ready||busy} onClick={submit}>Nộp nguyên bài, ghi rõ câu bỏ trống</button></>}
  </main>;
}
