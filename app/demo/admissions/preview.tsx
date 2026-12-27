"use client";
import {useState} from "react";
import type {AgeVocabularyEntry} from "@/lib/ageVocabularyBank";
import type {PublicAssessmentForm} from "@/lib/ageAssessments";
type Invite={code:string;invitation:string;epoch:number;claimed:boolean;revoked:boolean};
export default function Demo({banks,forms}:{banks:AgeVocabularyEntry[];forms:PublicAssessmentForm[]}){
  const [age,setAge]=useState("g7_9"),[role,setRole]=useState("teacher"),[approved,setApproved]=useState<string[]>([]),[formOK,setFormOK]=useState(false),[evidence,setEvidence]=useState(false);
  const [invite,setInvite]=useState<Invite|null>(null),[entered,setEntered]=useState(""),[tokenEpoch,setTokenEpoch]=useState(0),[started,setStarted]=useState(false),[done,setDone]=useState(false),[message,setMessage]=useState(""),[answers,setAnswers]=useState<Record<string,string>>({});
  const [planOK,setPlanOK]=useState(false);
  const words=banks.filter(w=>w.ageGroup===age),form=forms.find(f=>f.ageGroup===age)!;
  const ready=words.every(w=>approved.includes(w.id))&&formOK&&evidence&&planOK;
  const access=!!invite&&!invite.revoked&&invite.claimed&&tokenEpoch===invite.epoch&&ready&&!done;
  const panel={background:"white",padding:26,borderRadius:18,marginTop:22};
  function group(g:string){setAge(g);setApproved([]);setFormOK(false);setEvidence(false);setPlanOK(false);setInvite(null);setEntered("");setTokenEpoch(0);setStarted(false);setDone(false);setAnswers({});setMessage("");}
  function issue(reissue=false){if(!ready||done)return;const epoch=(invite?.epoch??0)+1;setInvite({code:reissue&&invite?invite.code:`DEMO-${age}-${epoch}`,invitation:`DEMO-${crypto.randomUUID()}`,epoch,claimed:false,revoked:false});setStarted(false);setMessage("Lời mời GIẢ được tạo. Không có điểm, CEFR hoặc nhánh can thiệp.");}
  function claim(){if(!invite||invite.revoked||invite.claimed||entered!==invite.invitation){setMessage("Lời mời giả sai, đã dùng hoặc đã thu hồi.");return;}setInvite({...invite,claimed:true});setTokenEpoch(invite.epoch);setEntered("");setMessage("Đã nhận credential GIẢ chỉ cho baseline A.");}
  return <main style={{background:"#eef4f8",color:"#17354a",minHeight:"100vh",padding:"36px 5%",fontSize:19}}><div style={{maxWidth:1100,margin:"auto"}}>
    <p>VIETTALK · DEMO GIẢ · KHÔNG LƯU HỒ SƠ</p><h1 style={{fontSize:42}}>Giáo viên duyệt → cấp mã → pretest</h1><p>Toàn bộ thao tác chỉ ở bộ nhớ trình duyệt. Vai trò dưới đây là mô phỏng, không thay cho xác thực giáo viên ở luồng thật. Tải lại trang sẽ xóa trạng thái giả.</p>
    <p><a href="/demo/study-cycle">Xem toàn bộ hành trình A → phân nhóm → luyện tập → B/C → xuất</a> · <a href="/demo/assessments">Xem bộ đề A/B/C</a> · <a href="/teaching/admissions">Trang cấp mã thật (cần quyền riêng)</a></p>
    <label>Nhóm tuổi <select value={age} onChange={e=>group(e.target.value)}>{[["g7_9","7–9"],["g11_12","11–12"],["g15_16","15–16"],["g18_19","18–19"]].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>{" "}<button onClick={()=>setRole("teacher")}>Xem vai trò giáo viên</button>{" "}<button onClick={()=>setRole("learner")}>Xem vai trò người học</button>
    <p role="status">{message}</p>
    {role==="teacher"?<><section style={panel}><h2>1. Ngân hàng từ–nghĩa nháp</h2><p>6 mục cho nhóm này; chưa xác thực độ phù hợp tuổi, không gán CEFR. Câu luyện tập khác câu đo A/B/C.</p>
      {words.map(w=><article key={w.id} style={{borderTop:"1px solid #d4e0e8",padding:"18px 0"}}><h3>{w.word} <small>({w.partOfSpeech})</small></h3><p><strong>{w.viDefinition}</strong> · {w.definition}</p><p>{w.sentences[0]}</p><p>{w.sentences[1]}</p><small>{w.id} · {w.senseId} · {w.materialVersion}</small><p><label><input type="checkbox" checked={approved.includes(w.id)} onChange={e=>setApproved(old=>e.target.checked?[...old,w.id]:old.filter(x=>x!==w.id))}/> Mô phỏng giáo viên duyệt mục–nghĩa này</label></p></article>)}
      <label><input type="checkbox" checked={formOK} onChange={e=>setFormOK(e.target.checked)}/> Mô phỏng duyệt nguyên pretest A đúng nhóm tuổi</label><p><label><input type="checkbox" checked={evidence} onChange={e=>setEvidence(e.target.checked)}/> Mô phỏng đã đối chiếu hồ sơ GIẢ về tuổi, quyền địa điểm, đồng ý/chấp thuận phù hợp</label></p>
      <p><label><input type="checkbox" checked={planOK} onChange={e=>setPlanOK(e.target.checked)}/> Mô phỏng đã duyệt lịch mở/đóng baseline và thời hạn credential</label></p>
    </section><section style={panel}><h2>2. Cấp mã trước pretest</h2><p>Lời mời thật chỉ lưu digest, có hạn và dùng một lần. Demo dùng chuỗi có tiền tố DEMO, không hợp lệ ở API thật.</p>
      <button disabled={!ready||done} onClick={()=>issue()}>Tạo hồ sơ và lời mời giả</button>{" "}<button disabled={!invite||!ready||done} onClick={()=>issue(true)}>Cấp lại, vô hiệu credential cũ</button>{" "}<button disabled={!invite} onClick={()=>{setInvite(old=>old?{...old,epoch:old.epoch+1,revoked:true}:null);setStarted(false);setMessage("Đã thu hồi quyền giả.");}}>Thu hồi</button>
      {invite&&<div><p>Mã giả: <strong>{invite.code}</strong> · epoch {invite.epoch} · {invite.revoked?"Đã thu hồi":invite.claimed?"Đã claim":"Chưa claim"}</p><input readOnly value={invite.invitation} style={{width:"100%",padding:12}}/><button onClick={()=>{setEntered(invite.invitation);setRole("learner");}}>Chuyển lời mời GIẢ sang màn hình người học</button></div>}
    </section></>:<section style={panel}><h2>3. Người học nhận quyền baseline</h2><p>Không hiển thị ngân hàng luyện tập ở màn hình pretest này.</p><input value={entered} onChange={e=>setEntered(e.target.value)} placeholder="Lời mời giả từ giáo viên" style={{width:"100%",padding:12}}/><p><button onClick={claim}>Nhận lời mời một lần</button>{" "}<button disabled={!access} onClick={()=>setStarted(true)}>Mở pretest A</button></p>
      <p>Quyền hiện tại: {access?"Chỉ baseline A; chưa phân bổ can thiệp":"Chưa có quyền baseline hợp lệ"}. Không có quyền luyện tập, B hoặc C.</p>
      {started&&access&&<><p>{form.instructions}</p>{form.items.map((item,i)=><article key={item.itemId} style={{borderTop:"1px solid #ddd",padding:16}}><h3>Câu {i+1}</h3><p>{item.prompt}</p>{item.options?item.options.map(o=><label key={o.id} style={{display:"block",padding:6}}><input type="radio" name={item.itemId} checked={answers[item.itemId]===o.id} onChange={()=>setAnswers(a=>({...a,[item.itemId]:o.id}))}/>{o.text}</label>):<textarea value={answers[item.itemId]??""} onChange={e=>setAnswers(a=>({...a,[item.itemId]:e.target.value}))} style={{width:"100%",minHeight:75}}/>}</article>)}<button onClick={()=>{setDone(true);setStarted(false);setAnswers({});setMessage("Đã nộp baseline GIẢ; không tạo CEFR, điểm tổng hoặc nhánh DART/HLR. Sản sinh cần người chấm độc lập.");}}>Nộp giả, giữ câu bỏ trống</button></>}
      {done&&<p>Baseline giả hoàn tất. Bước phân bổ và cấp quyền can thiệp không được tự tạo từ việc làm pretest.</p>}
    </section>}
    <p>Luồng thật giữ gate nghiên cứu tắt trên Preview. Kiểm thử mô phỏng không thay hồ sơ quyền tham gia, thẩm định học liệu hoặc bằng chứng giáo dục.</p>
  </div></main>;
}
