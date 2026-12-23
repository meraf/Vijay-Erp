'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Checkbox, DateField, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, FileDropzone, FormField, Input, Select, Textarea, toast, TranslatableInput, cleanNames } from '@/components/ui';
import { fileUrl, uploadFile } from '@/modules/files/components/files-client';
import { encodeJpegUnder } from '@/modules/offline/client/encode-jpeg';
import { employeeInput } from '../lib/schema';
import { get, type EmployeeRow } from './client';
import { OptionalSelect, useAttError, useDepartments, useDesignations, useName, useSave, useShifts, useStaff, useTimes } from './shared';

/** Create (no `employee`) or edit. */
export function EmployeeDialog({ employee, onClose }: { employee: EmployeeRow | null; onClose: () => void }) {
  const t = useTranslations('employees');
  const ui = useTranslations('attendance.ui');
  const statusT = useTranslations('attendance.employeeStatus');
  const payT = useTranslations('attendance.payType');
  const name = useName();
  const times = useTimes();
  const errorText = useAttError();
  const departments = useDepartments();
  const designations = useDesignations();
  const shifts = useShifts();
  const staff = useStaff();
  const [v, setV] = useState(() => ({
    names: employee?.names ?? {}, departmentId: employee?.departmentId ?? '', designationId: employee?.designationId ?? '', supervisorId: employee?.supervisorId ?? '',
    shiftId: employee?.shiftId ?? '', status: employee?.status ?? 'active', joinDate: employee?.joinDate ?? times.today, endDate: employee?.endDate ?? null as string | null,
    phone: employee?.phone ?? '', payType: employee?.payType ?? 'monthly', devicePin: employee?.devicePin ?? '', biometricConsent: employee?.biometricConsent ?? false,
    photoFileId: employee?.photoFileId ?? null as string | null, notes: employee?.notes ?? '',
  }));
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const saved = useQuery({ queryKey: ['attendance', 'employee', employee?.id], queryFn: () => get<{ photoKey: string | null }>(`/api/employees/${employee!.id}`), enabled: !!employee?.photoFileId });
  const shown = preview ?? (v.photoFileId === employee?.photoFileId && saved.data?.photoKey ? fileUrl(saved.data.photoKey) : null);
  const [bad, setBad] = useState<ReadonlySet<string>>(new Set());
  const patch = (p: Partial<typeof v>) => setV((old) => ({ ...old, ...p }));
  const save = useSave<unknown>({
    label: t('title'),
    request: (body) => ({ route: employee ? `/api/employees/${employee.id}` : '/api/employees', method: employee ? 'PUT' : 'POST', body, orderKey: employee ? `employee:${employee.id}` : undefined }),
    onDone: onClose,
  });
  const photo = async (file: File) => {
    setUploading(true);
    try {
      const blob = await encodeJpegUnder(file);
      const stored = await uploadFile('attendance-photo', new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
      patch({ photoFileId: stored.id });
      setPreview(fileUrl(stored.key));
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
    } finally {
      setUploading(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const nil = (s: string) => s || null;
    const parsed = employeeInput.safeParse({
      ...v, names: cleanNames(v.names), departmentId: nil(v.departmentId), designationId: nil(v.designationId), supervisorId: nil(v.supervisorId), shiftId: nil(v.shiftId),
      phone: nil(v.phone), devicePin: nil(v.devicePin), notes: nil(v.notes),
    });
    setBad(new Set(parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0]))));
    if (parsed.success) save.submit(parsed.data);
  };
  const error = (field: string) => (bad.has(field) ? 'employees.invalidField' : null);
  const options = (list: { id: string; names: Record<string, string> }[] | undefined) => (list ?? []).map((u) => ({ value: u.id, label: name(u) }));
  const pick = (key: 'departmentId' | 'designationId' | 'shiftId' | 'supervisorId', label: string, list: { value: string; label: string }[]) => (
    <FormField label={label}><OptionalSelect value={v[key]} onChange={(x) => patch({ [key]: x })} label={label} empty={t('none')} options={list} /></FormField>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{employee ? t('edit', { name: name(employee) }) : t('add')}</DialogTitle></DialogHeader>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
          <DialogBody className="grid max-h-[65vh] gap-3 overflow-y-auto sm:grid-cols-2">
            <FormField label={t('name')} required error={error('names')} className="sm:col-span-2"><TranslatableInput value={v.names} onChange={(names) => patch({ names })} /></FormField>
            {pick('departmentId', t('department'), options(departments.data))}
            {pick('designationId', t('designation'), options(designations.data))}
            {pick('shiftId', t('shift'), options(shifts.data))}
            {pick('supervisorId', t('supervisor'), (staff.data ?? []).filter((s) => s.id !== employee?.id).map((s) => ({ value: s.id, label: `${s.code} ${name(s)}` })))}
            <FormField label={t('status')}><Select value={v.status} onValueChange={(x) => patch({ status: x as EmployeeRow['status'] })} aria-label={t('status')} options={(['active', 'inactive', 'terminated'] as const).map((s) => ({ value: s, label: statusT(s) }))} /></FormField>
            <FormField label={t('payType')}><Select value={v.payType} onValueChange={(x) => patch({ payType: x as EmployeeRow['payType'] })} aria-label={t('payType')} options={(['monthly', 'daily', 'hourly'] as const).map((s) => ({ value: s, label: payT(s) }))} /></FormField>
            <FormField label={t('joinDate')} required error={error('joinDate')}><DateField value={v.joinDate} onChange={(x) => patch({ joinDate: x ?? '' })} required /></FormField>
            <FormField label={t('endDate')} error={error('endDate')}><DateField value={v.endDate} onChange={(x) => patch({ endDate: x })} /></FormField>
            <FormField label={t('phone')} error={error('phone')}><Input type="tel" value={v.phone} onChange={(e) => patch({ phone: e.target.value })} /></FormField>
            <FormField label={t('devicePin')} error={error('devicePin')}><Input value={v.devicePin} onChange={(e) => patch({ devicePin: e.target.value })} /></FormField>
            <div className="sm:col-span-2"><Checkbox label={t('consent')} checked={v.biometricConsent} onCheckedChange={(x) => patch({ biometricConsent: x })} /></div>
            <FormField label={t('photo')} className="sm:col-span-2">
              {v.photoFileId ? (
                <div className="flex items-center gap-3">
                  {shown ? <img src={shown} alt="" className="size-20 rounded-lg object-cover" /> : null}
                  <Button type="button" variant="outline" onClick={() => { patch({ photoFileId: null }); setPreview(null); }}>{t('removePhoto')}</Button>
                </div>
              ) : <FileDropzone accept={['image/*']} maxFiles={1} capture="user" disabled={uploading} onFiles={([f]) => f && void photo(f)} />}
            </FormField>
            <FormField label={t('notes')} className="sm:col-span-2"><Textarea rows={2} maxLength={1000} value={v.notes} onChange={(e) => patch({ notes: e.target.value })} /></FormField>
          </DialogBody>
          {save.errorText ? <p role="alert" className="px-4 text-sm font-medium text-danger">{save.errorText}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{ui('cancel')}</Button>
            <Button type="submit" loading={save.isPending} disabled={uploading}>{ui('save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
