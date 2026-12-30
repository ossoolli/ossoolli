import type {LegalStage,SimUnit,SimContract,SimLegalCase} from './DomainSimulator'
export interface ValidationResult {
    isValid: boolean;
    severity: 'BLOCK' | 'WARNING' | 'INFO' | 'NONE';
    code: string;
    message: string;
}

export class ValidationEngine {
    static validateLeasing(ctx: {unit:Pick<SimUnit,'unit_number'|'status'>, legalCases: SimLegalCase[], activeContract?:Pick<SimContract,'id'|'stage'>} | null):ValidationResult {
        if (!ctx) return { isValid: false, severity: 'BLOCK', code: 'UNIT_NOT_FOUND', message: 'الوحدة غير موجودة في النظام.' };

        const { unit, legalCases, activeContract } = ctx;

        if (unit.status === 'occupied' && activeContract && ['active', 'late'].includes(activeContract.stage)) {
            return { isValid: false, severity: 'BLOCK', code: 'UNIT_OCCUPIED', message: `🛑 الوحدة ${unit.unit_number} مؤجرة حالياً (عقد ${activeContract.id}). لا يمكن إنشاء عقد مزدوج.` };
        }
        if (unit.status === 'legal_hold') {
            return { isValid: false, severity: 'WARNING', code: 'LEGAL_HOLD', message: `⚠️ الوحدة ${unit.unit_number} تحت حجز قانوني (${legalCases.length} قضية مفتوحة). التأجير يتطلب موافقة المالك.` };
        }
        if (unit.status === 'maintenance') {
            return { isValid: false, severity: 'BLOCK', code: 'UNDER_MAINTENANCE', message: `🔧 الوحدة ${unit.unit_number} تحت الصيانة. التأجير محظور حتى انتهاء الأعمال.` };
        }
        if (unit.status === 'reserved') {
            return { isValid: false, severity: 'WARNING', code: 'RESERVED', message: `📌 الوحدة ${unit.unit_number} محجوزة مسبقاً. يرجى التحقق من صلاحية الحجز.` };
        }
        return { isValid: true, severity: 'NONE', code: 'READY', message: `✅ الوحدة ${unit.unit_number} جاهزة للتأجير.` };
    }
}
const STAGE_LABELS: Record<LegalStage, string> = {
    reminder: 'تذكير',
    warning: 'تحذير',
    legal_notice: 'إنذار عدلي',
    grace_period: 'مهلة قانونية',
    case_filed: 'رفع الدعوى',
    court: 'المحكمة',
    judgment: 'حكم',
    execution: 'تنفيذ',
    settlement: 'تسوية',
    closed: 'مغلقة',
};
export { STAGE_LABELS };
