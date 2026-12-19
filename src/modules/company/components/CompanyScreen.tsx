'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, FormField, Input, PageHeader, Skeleton, TranslatableInput, toast } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { allows, useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { MAX_PHONES, MAX_TAX_IDS, cleanCompany, companySchema, sameCompany, type CompanyData, type StoredImage } from '../lib/company';
import { companyKey, fetchCompany, saveCompanyApi } from './company-client';
import { ImagePicker } from './ImagePicker';

type Errors = Record<string, string>;
const IMAGE_FIELDS = ['logoLight', 'logoPrint', 'stamp', 'signature'] as const;

/** Maps schema issues to message keys under `company.errors`, one per top-level field. */
function validate(draft: CompanyData): Errors {
  const result = companySchema.safeParse(cleanCompany(draft));
  if (result.success) return {};
  const out: Errors = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0] ?? '');
    if (out[field]) continue;
    out[field] = field === 'legalName' ? 'company.errors.legalNameRequired'
      : field === 'email' ? 'company.errors.emailInvalid'
      : field === 'website' ? 'company.errors.websiteInvalid'
      : field === 'phones' ? 'company.errors.phoneInvalid'
      : field === 'taxIds' ? 'company.errors.taxIdInvalid'
      : 'company.errors.fieldInvalid';
  }
  return out;
}

/** Company profile editor: names in four languages, contact, tax IDs, plant location, pictures and footer text. */
export function CompanyScreen() {
  const t = useTranslations('company');
  const all = useTranslations();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const user = useSessionUser();
  const canManage = allows(user, { permission: 'settings.manage' });
  const [draft, setDraft] = useState<CompanyData | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const query = useQuery({ queryKey: companyKey, queryFn: fetchCompany });
  const saved = query.data?.company;
  const current = draft ?? saved;
  const dirty = Boolean(saved && draft && !sameCompany(cleanCompany(draft), cleanCompany(saved)));
  const set = <K extends keyof CompanyData>(key: K, value: CompanyData[K]) => {
    if (!current) return;
    setDraft({ ...current, [key]: value });
    setErrors((e) => { const { [key as string]: _removed, ...rest } = e; return rest; });
  };
  const disabled = !canManage || busy;
  const phones = useMemo(() => current?.phones ?? [], [current]);

  const failure = (error: unknown) => {
    if (error instanceof ApiError) {
      for (const ns of ['company', 'settings']) {
        const key = `${ns}.errors.${error.code}`;
        if (all.has(key as never)) return all(key as never, error.params as never);
      }
    }
    return errorText(error).message;
  };

  const save = async () => {
    if (!current || !query.data) return;
    const found = validate(current);
    if (Object.keys(found).length > 0) { setErrors(found); toast({ tone: 'danger', title: t('toast.fix') }); return; }
    setBusy(true);
    try {
      const result = await saveCompanyApi(cleanCompany(current), query.data.version);
      client.setQueryData(companyKey, { company: result.company, version: result.version });
      setDraft(null);
      toast({ tone: 'success', title: result.changed ? t('toast.saved') : t('toast.unchanged') });
    } catch (error) {
      toast({ tone: 'danger', title: failure(error) });
      if (error instanceof ApiError && error.code === 'version_conflict') void query.refetch();
    } finally {
      setBusy(false);
    }
  };

  const header = <PageHeader title={t('title')} description={t('description')} />;
  if (query.isPending) {
    return (<div className="flex flex-col gap-4">{header}<Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /></div>);
  }
  if (query.isError || !current) {
    return (<div className="flex flex-col gap-4">{header}<EmptyState title={t('loadError')} action={<Button onClick={() => void query.refetch()}>{t('retry')}</Button>} /></div>);
  }

  const imageError = (code: 'notImage' | 'tooLarge') => toast({ tone: 'danger', title: t(`images.${code}` as never) });
  const setImage = (key: (typeof IMAGE_FIELDS)[number]) => (value: StoredImage) => set(key, value);

  return (
    <div className="flex flex-col gap-6 pb-28">
      {header}
      {!canManage ? <p role="status" className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">{t('readOnly')}</p> : null}

      <Card>
        <CardHeader><CardTitle>{t('sections.identity')}</CardTitle><CardDescription>{t('sections.identityHint')}</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FormField label={t('fields.legalName')} hint={t('fields.legalNameHint')} required error={errors.legalName}>
            <TranslatableInput value={current.legalName} onChange={(v) => set('legalName', v)} disabled={disabled} invalid={Boolean(errors.legalName)} />
          </FormField>
          <FormField label={t('fields.tradeName')} hint={t('fields.tradeNameHint')}>
            <TranslatableInput value={current.tradeName} onChange={(v) => set('tradeName', v)} disabled={disabled} />
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('sections.contact')}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FormField label={t('fields.address')}>
            <TranslatableInput value={current.address} onChange={(v) => set('address', v)} disabled={disabled} />
          </FormField>
          <FormField label={t('fields.plantLocation')} hint={t('fields.plantLocationHint')}>
            <TranslatableInput value={current.plantLocation} onChange={(v) => set('plantLocation', v)} disabled={disabled} />
          </FormField>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label={t('fields.email')} error={errors.email}>
              <Input type="email" inputMode="email" autoComplete="off" value={current.email} onChange={(e) => set('email', e.target.value)} disabled={disabled} />
            </FormField>
            <FormField label={t('fields.website')} hint={t('fields.websiteHint')} error={errors.website}>
              <Input type="url" inputMode="url" autoComplete="off" value={current.website} onChange={(e) => set('website', e.target.value)} disabled={disabled} />
            </FormField>
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="text-sm font-semibold">{t('fields.phones')}</legend>
            {errors.phones ? <p role="alert" className="text-sm text-danger">{all(errors.phones as never)}</p> : null}
            {phones.map((phone, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input type="tel" inputMode="tel" aria-label={t('fields.phoneN', { n: index + 1 })} value={phone} disabled={disabled}
                  onChange={(e) => set('phones', phones.map((p, i) => (i === index ? e.target.value : p)))} />
                <Button type="button" variant="ghost" disabled={disabled} aria-label={t('fields.phoneRemove', { n: index + 1 })} onClick={() => set('phones', phones.filter((_, i) => i !== index))}>
                  <Trash2 className="size-5" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <div>
              <Button type="button" variant="outline" disabled={disabled || phones.length >= MAX_PHONES} onClick={() => set('phones', [...phones, ''])}>
                <Plus className="size-5" aria-hidden="true" />{t('fields.phoneAdd')}
              </Button>
            </div>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('sections.tax')}</CardTitle><CardDescription>{t('sections.taxHint')}</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {errors.taxIds ? <p role="alert" className="text-sm text-danger">{all(errors.taxIds as never)}</p> : null}
          {current.taxIds.map((tax, index) => (
            <div key={index} className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <FormField label={t('fields.taxLabel')}>
                <Input value={tax.label} maxLength={60} disabled={disabled} placeholder={t('fields.taxLabelPlaceholder')}
                  onChange={(e) => set('taxIds', current.taxIds.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)))} />
              </FormField>
              <FormField label={t('fields.taxValue')} className="col-start-1 sm:col-start-auto">
                <Input value={tax.value} maxLength={60} disabled={disabled} autoComplete="off"
                  onChange={(e) => set('taxIds', current.taxIds.map((x, i) => (i === index ? { ...x, value: e.target.value } : x)))} />
              </FormField>
              <Button type="button" variant="ghost" disabled={disabled} aria-label={t('fields.taxRemove', { n: index + 1 })} className="row-start-1 col-start-2 sm:row-start-auto sm:col-start-auto"
                onClick={() => set('taxIds', current.taxIds.filter((_, i) => i !== index))}>
                <Trash2 className="size-5" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <div>
            <Button type="button" variant="outline" disabled={disabled || current.taxIds.length >= MAX_TAX_IDS} onClick={() => set('taxIds', [...current.taxIds, { label: '', value: '' }])}>
              <Plus className="size-5" aria-hidden="true" />{t('fields.taxAdd')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('sections.images')}</CardTitle><CardDescription>{t('sections.imagesHint')}</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {IMAGE_FIELDS.map((key) => (
            <ImagePicker key={key} label={t(`images.${key}.label` as never)} hint={t(`images.${key}.hint` as never)} value={current[key]} onChange={setImage(key)} onError={imageError}
              disabled={disabled} paper={key !== 'logoLight'} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t('sections.footer')}</CardTitle></CardHeader>
        <CardContent>
          <FormField label={t('fields.footerText')} hint={t('fields.footerTextHint')}>
            <TranslatableInput value={current.footerText} onChange={(v) => set('footerText', v)} disabled={disabled} />
          </FormField>
        </CardContent>
      </Card>

      {canManage ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 px-4 py-3 backdrop-blur max-lg:bottom-16 lg:start-[var(--sidebar-width,0px)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-3">
            <p className="me-auto text-sm text-muted-foreground" role="status">{dirty ? t('unsaved') : t('upToDate')}</p>
            <Button type="button" variant="outline" disabled={!dirty || busy} onClick={() => { setDraft(null); setErrors({}); }}>
              <Undo2 className="size-5" aria-hidden="true" />{t('actions.discard')}
            </Button>
            <Button type="button" loading={busy} disabled={!dirty} onClick={() => void save()}>
              <Save className="size-5" aria-hidden="true" />{t('actions.save')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
