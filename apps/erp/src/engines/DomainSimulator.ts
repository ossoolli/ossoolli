export interface SimOwner {
    id: string;
    owner_type: 'individual' | 'company';
    full_name: string;
    national_id: string;
    phone: string;
    email: string;
    bank_iban: string;
    company_name?: string;
    commercial_register?: string;
    // Business Rules
    approval_threshold: number;       // Above this → needs owner approval (JOD)
    commission_rate: number;           // e.g. 0.10 = 10%
    leasing_policy: 'flexible' | 'strict' | 'corporate';
    created_at: string;
}

export interface SimProperty {
    id: string;
    owner_id: string;
    name: string;
    property_type: 'residential' | 'commercial' | 'mixed';
    city: string;
    region: string;
    street: string;
    total_units: number;
    occupancy_rate: number;           // calculated
    legal_flags: string[];            // e.g. ['active_case', 'pending_notice']
    created_at: string;
}

export interface SimUnit {
    id: string;
    property_id: string;
    unit_number: string;
    unit_type: 'apartment' | 'shop' | 'office' | 'villa' | 'warehouse';
    floor: number;
    area_sqm: number;
    rooms: number;
    bathrooms: number;
    furnished: boolean;
    parking: boolean;
    electricity_meter: string;
    water_meter: string;
    status: 'vacant' | 'occupied' | 'maintenance' | 'legal_hold' | 'reserved';
    base_rent: number;               // Standard monthly rent (JOD)
    current_contract_id: string | null;
    outstanding_balance: number;      // Unpaid rent (JOD)
    open_cases_count: number;
    risk_level: 'low' | 'medium' | 'high' | 'critical';
}

export interface SimTenant {
    id: string;
    name: string;
    national_id: string;
    phone: string;
    workplace: string;
    tenant_type: 'individual' | 'company';
    // Behavioral Intelligence
    delay_history: number;            // Number of late payments
    risk_score: number;               // 0-100 (higher = riskier)
    payment_ratio: number;            // 0.0-1.0 (% of payments made on time)
    legal_history: number;            // Number of past legal cases
    guarantor_name?: string;
    guarantor_phone?: string;
    created_at: string;
}

export type ContractStage = 'draft' | 'active' | 'late' | 'defaulted' | 'legal_notice' | 'court' | 'terminated' | 'expired' | 'closed';

export interface SimContract {
    id: string;
    unit_id: string;
    tenant_id: string;
    owner_id: string;                 // Denormalized for quick access
    start_date: string;
    end_date: string;
    rent_amount: number;
    deposit_amount: number;
    stage: ContractStage;
    total_paid: number;
    total_due: number;
    months_late: number;
    renewal_count: number;
    documents_complete: boolean;      // All mandatory docs uploaded?
    created_at: string;
}

export interface SimPayment {
    id: string;
    contract_id: string;
    tenant_id: string;
    amount: number;
    due_date: string;
    paid_date: string | null;
    status: 'paid' | 'late' | 'unpaid' | 'partial';
    method: 'bank_transfer' | 'cash' | 'online' | 'cheque';
    commission_deducted: number;
    net_to_owner: number;
}

export type LegalStage = 'reminder' | 'warning' | 'legal_notice' | 'grace_period' | 'case_filed' | 'court' | 'judgment' | 'execution' | 'settlement' | 'closed';

export const LEGAL_STAGE_ORDER: LegalStage[] = ['reminder','warning','legal_notice','grace_period','case_filed','court','judgment','execution','settlement','closed'];

export interface SimLegalCase {
    id: string;
    contract_id: string;
    unit_id: string;
    tenant_id: string;
    owner_id: string;
    stage: LegalStage;
    // Lawyer & Court
    lawyer: string;
    law_firm: string;
    power_of_attorney: boolean;
    lawyer_fees: number;
    court: string;
    // Financial Exposure
    claim_amount: number;
    court_fees: number;
    expected_recovery: number;
    total_exposure: number;           // claim + fees + lawyer
    // Dates & Deadlines
    filed_date: string;
    last_update: string;
    next_deadline: string;
    next_deadline_label: string;
    // Settlement
    settlement_offered: boolean;
    settlement_amount?: number;
    // Meta
    priority: 'routine' | 'urgent' | 'critical';
    notes: string;
}

export interface SimLegalEvent {
    id: string;
    case_id: string;
    stage: LegalStage;
    date: string;
    action: string;
    performed_by: string;
    role: 'employee' | 'lawyer' | 'court' | 'system';
    document_generated?: string;
    notes?: string;
}

export interface SimCommunication {
    id: string;
    case_id: string;
    tenant_id: string;
    channel: 'whatsapp' | 'sms' | 'email' | 'phone_call' | 'visit' | 'legal_post';
    date: string;
    summary: string;
    performed_by: string;
    evidence_attached: boolean;
}

export interface SimApproval {
    id: string;
    owner_id: string;
    type: 'financial_discount' | 'legal_action' | 'tenant_acceptance' | 'rent_reduction' | 'contract_termination';
    reference_id: string;            // Contract or Case ID
    description: string;
    amount?: number;
    status: 'pending' | 'approved' | 'rejected';
    ai_recommendation: 'approve' | 'reject' | 'review_required';
    ai_risk_score: 'Low' | 'Medium' | 'High';
    created_at: string;
    resolved_at?: string;
}

export interface SimAuditEntry {
    id: string;
    action: string;
    entity_type: string;
    entity_id: string;
    performed_by: string;
    role: 'admin' | 'employee' | 'owner' | 'system';
    timestamp: string;
    before?: string;
    after?: string;
    reason?: string;
}
