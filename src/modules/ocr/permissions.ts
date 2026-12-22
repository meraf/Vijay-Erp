export const permissions = ['ocr.read', 'ocr.confirm', 'ocr.diagnostics', 'evidence.view'].map((key) => ({ key, group: 'ocr' }));
const all = permissions.map((p) => p.key);
const gate = ['ocr.read', 'ocr.confirm', 'evidence.view'];
export const roleGrants: Record<string, string[]> = {
  admin: all, manager: all, supervisor: gate, weighbridge_operator: gate, store_keeper: [], production: [],
  quality_technician: [], qc_manager: [], hr: [], auditor: ['evidence.view'],
};
