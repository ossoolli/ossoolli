// ─── Interfaces ───────────────────────────────────────────────────────────────
interface DoubleEntry {
    account: string;
    debit: number | null;
    credit: number | null;
}

interface LedgerEntry {
    id: string;
    date: string;
    type: 'collection' | 'fee' | 'transfer' | 'settlement';
    title: string;
    amount: number;
    related_property: string;
    related_unit: string;
    created_by: string;
    status: 'posted' | 'pending';
    double_entries: DoubleEntry[];
    audit_id: string;
}
export function Ledger({amount}:{amount:number}){
 const entry:LedgerEntry={id:'TEST-J',date:'يوم التجربة',type:'collection',title:'قيد افتراضي غير مرحّل',amount,related_property:'عقار أ',related_unit:'أ',created_by:'محاكاة',status:'pending',audit_id:'TEST-A',
 double_entries:[{account:'ذمم الإيجار',debit:amount,credit:null},{account:'إيراد الإيجار',debit:null,credit:amount}]}
 return <details><summary>{entry.title}</summary><table><thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead>
 <tbody>{entry.double_entries.map(line=><tr key={line.account}><td>{line.account}</td><td>{line.debit??'—'}</td><td>{line.credit??'—'}</td></tr>)}</tbody></table></details>
}
