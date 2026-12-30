import {useState} from 'react'
type DocumentStatus = 'Pending' | 'Verified' | 'Rejected' | 'Archived';
type ContractStage = 'Draft' | 'Signed' | 'Activated' | 'Late Payment' | 'Warning' | 'Legal Notice' | 'Court' | 'Execution' | 'Closed';

interface DocumentMeta {
    doc_id: string; // e.g. DOC-CTR-2026-000154
    title: string;
    type: 'Contract' | 'Addendum' | 'Warning' | 'Legal Notice' | 'Court Ruling' | 'ID' | 'Deed';
    version: string;
    uploaded_by: string;
    verified_by?: string;
    upload_date: string;
    status: DocumentStatus;
    hash_signature: string;
}

interface ContractLifecycleEvent {
    id: string;
    stage: ContractStage;
    date: string;
    description: string;
    triggered_by: string; // System or User
    linked_doc_id?: string;
}
type ApprovalCategory = 'financial' | 'legal' | 'operational';
type AIRecommendation = 'approve' | 'reject' | 'review_required';

interface Attachment {
    name: string;
    type: 'pdf' | 'doc' | 'image';
    url: string;
}

interface ApprovalRequest {
    id: string;
    category: ApprovalCategory;
    title: string;
    requested_by: string;
    role: string;
    date: string;
    property_name: string;
    unit_number: string;
    tenant_name: string;
    reason: string;
    financial_impact: string;
    legal_impact: string;
    ai_recommendation: AIRecommendation;
    ai_risk_score: 'Low' | 'Medium' | 'High';
    ai_notes: string;
    status: 'pending' | 'approved' | 'rejected';
    attachments: Attachment[];
}

import {LEGAL_STAGE_ORDER} from './engines/DomainSimulator'
import {STAGE_LABELS} from './engines/OssoolliERP'
export function CaseReview(){
 const [step,set]=useState(0)
 return <details><summary>مراحل القضية المحتملة</summary>
 <p>استعراض توعوي فقط، بلا تصعيد أو مهلة ملزمة.</p>
 <select aria-label="مرحلة القضية" value={step} onChange={e=>set(Number(e.target.value))}>
 {LEGAL_STAGE_ORDER.map((key,i)=><option key={key} value={i}>{STAGE_LABELS[key]}</option>)}</select>
 <p>المرحلة المختارة · {STAGE_LABELS[LEGAL_STAGE_ORDER[step]]}</p></details>
}
export function Documents({id}:{id:string}){
 const doc:Pick<DocumentMeta,'doc_id'|'title'|'status'|'version'>={doc_id:'DOC-'+id,title:'مسودة عقد الإيجار',status:'Pending',version:'v1'}
 return <article><h2>{doc.title}</h2><p>{doc.doc_id} · {doc.version} · قيد المراجعة</p>
 <details><summary>سجل النسخة</summary>أُنشئت نسخة اصطناعية للعرض. لا توقيع أو تحميل مستندات شخصية.</details></article>
}
export type Decision=ApprovalRequest['status']
export function Approvals({id,value,decide}:{id:string,value:Decision,decide:(d:Decision)=>void}){
 const request:Pick<ApprovalRequest,'title'|'category'|'status'|'id'>={title:'مراجعة مسودة عقد',category:'operational',status:value,id:'REQ-'+id}
 return <article><h2>{request.title} · {request.id}</h2>
 <p role="status">{{pending:'بانتظار المراجعة',approved:'قبول تجريبي',rejected:'أُعيدت للتعديل'}[value]}</p>
 <p>قرار محلي لا ينشئ عقداً أو تفويضاً.</p>
 {value==='pending'?<><button onClick={()=>decide('approved')}>محاكاة القبول</button> <button onClick={()=>decide('rejected')}>إعادة للتعديل</button></>:<button onClick={()=>decide('pending')}>إعادة التجربة</button>}</article>
}
