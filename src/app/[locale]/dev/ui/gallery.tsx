'use client';

import { Inbox, Pencil, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Combobox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  FormField,
  IconButton,
  Input,
  NumberField,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ProgressBar,
  RadioGroup,
  SegmentedControl,
  Select,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  Spinner,
  StatusPill,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  Tooltip,
  TranslatableInput,
  useConfirm,
} from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import type { Names } from '@/modules/masterdata/lib/names';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="border-b border-border pb-2 text-xl font-semibold">{title}</h2>
      <div className="grid gap-4 lg:grid-cols-2">{children}</div>
    </section>
  );
}

function Demo({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-col gap-4 rounded-xl border border-border bg-card p-4', className)}>{children}</div>;
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

export function Gallery({ locale }: { locale: string }) {
  const t = useTranslations('gallery');
  const lang = useTranslations('lang');
  const ui = useTranslations('ui');
  const current = useLocale() || locale;
  const confirm = useConfirm();

  const [dark, setDark] = useState(false);
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [weight, setWeight] = useState('');
  const [material, setMaterial] = useState<string | undefined>(undefined);
  const [picked, setPicked] = useState<string | null>(null);
  const [printTwo, setPrintTwo] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [direction, setDirection] = useState<string | undefined>('buying');
  const [pass, setPass] = useState<string | undefined>('arrival');
  const [names, setNames] = useState<Names>({ en: '' });
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
  }, []);

  function applyTheme(next: string) {
    const isDark = next === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.cookie = `theme=${isDark ? 'dark' : 'light'}; path=/; max-age=31536000; samesite=lax`;
    setDark(isDark);
  }

  const materials = [
    { value: 'scrap', label: t('inputs.scrap') },
    { value: 'billet', label: t('inputs.billet') },
    { value: 'wire', label: t('inputs.wire') },
  ];

  async function askDelete() {
    const yes = await confirm({
      title: t('overlays.confirmTitle'),
      description: t('overlays.confirmText'),
      confirmLabel: t('overlays.confirmYes'),
      tone: 'danger',
    });
    setAnswer(yes);
  }

  function fakeSave() {
    setSaving(true);
    window.setTimeout(() => setSaving(false), 1500);
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="mt-2 max-w-3xl text-muted-foreground">{t('intro')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-6">
          <nav aria-label={t('language')} className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('language')}</span>
            <ul className="flex flex-wrap gap-2">
              {routing.locales.map((code) => (
                <li key={code}>
                  <Link
                    href="/dev/ui"
                    locale={code}
                    lang={code}
                    hrefLang={code}
                    aria-current={code === current ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-touch min-w-touch items-center justify-center rounded-md border px-4 font-medium transition-colors',
                      code === current ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted',
                    )}
                  >
                    {lang(`names.${code}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex flex-col gap-1.5">
            <span id="theme-label" className="text-sm font-semibold">
              {t('theme.label')}
            </span>
            <SegmentedControl
              aria-labelledby="theme-label"
              size="md"
              fullWidth={false}
              value={dark ? 'dark' : 'light'}
              onValueChange={applyTheme}
              options={[
                { value: 'light', label: t('theme.light') },
                { value: 'dark', label: t('theme.dark') },
              ]}
            />
          </div>
        </div>
      </header>

      <Section title={t('sections.buttons')}>
        <Demo>
          <Row>
            <Button>{t('buttons.save')}</Button>
            <Button variant="accent">{t('buttons.weigh')}</Button>
            <Button variant="secondary">{t('buttons.back')}</Button>
            <Button variant="outline">{t('buttons.filter')}</Button>
            <Button variant="ghost">{t('buttons.more')}</Button>
            <Button variant="danger">{t('buttons.delete')}</Button>
          </Row>
          <Row>
            <Button size="sm">{t('buttons.save')}</Button>
            <Button size="md">{t('buttons.save')}</Button>
            <Button size="lg">{t('buttons.save')}</Button>
            <Button disabled>{t('buttons.save')}</Button>
          </Row>
        </Demo>
        <Demo>
          <Row>
            <Button loading={saving} onClick={fakeSave}>
              {saving ? t('buttons.saving') : t('buttons.save')}
            </Button>
            <IconButton label={t('buttons.editRow')} icon={<Pencil className="size-5" />} />
            <IconButton label={t('buttons.delete')} icon={<Trash2 className="size-5" />} variant="outline" />
          </Row>
          <Button fullWidth size="lg" variant="accent">
            {t('buttons.weigh')}
          </Button>
        </Demo>
      </Section>

      <Section title={t('sections.inputs')}>
        <Demo>
          <FormField label={t('inputs.supplier')} hint={t('inputs.supplierHint')} required>
            <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={t('inputs.supplierPlaceholder')} />
          </FormField>
          <FormField label={t('inputs.supplier')} error="ui.validation.required" required>
            <Input value="" readOnly />
          </FormField>
          <FormField label={t('inputs.notes')} showOptional>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </FormField>
          <FormField label={t('inputs.weight')} required>
            <NumberField value={weight} onValueChange={setWeight} unit="kg" decimals={3} />
          </FormField>
        </Demo>
        <Demo>
          <FormField label={t('inputs.material')}>
            <Select value={material} onValueChange={setMaterial} options={materials} placeholder={t('inputs.materialPlaceholder')} />
          </FormField>
          <FormField label={t('inputs.material')}>
            <Combobox value={picked} onValueChange={setPicked} options={materials} placeholder={t('inputs.materialPlaceholder')} />
          </FormField>
          <Checkbox checked={printTwo} onCheckedChange={setPrintTwo} label={t('inputs.printTwo')} />
          <Switch checked={cameraOn} onCheckedChange={setCameraOn} label={t('inputs.cameraOn')} />
          <RadioGroup
            value={direction}
            onValueChange={setDirection}
            orientation="horizontal"
            options={[
              { value: 'buying', label: t('inputs.buying') },
              { value: 'selling', label: t('inputs.selling') },
            ]}
          />
          <SegmentedControl
            aria-label={t('inputs.arrival')}
            value={pass}
            onValueChange={setPass}
            options={[
              { value: 'arrival', label: t('inputs.arrival') },
              { value: 'departure', label: t('inputs.departure') },
            ]}
          />
        </Demo>
        <Demo className="lg:col-span-2">
          <FormField label={t('inputs.productName')} required>
            <TranslatableInput value={names} onChange={setNames} />
          </FormField>
        </Demo>
      </Section>

      <Section title={t('sections.overlays')}>
        <Demo>
          <Row>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">{t('overlays.openDialog')}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('overlays.dialogTitle')}</DialogTitle>
                  <DialogDescription>{t('overlays.dialogText')}</DialogDescription>
                </DialogHeader>
                <DialogBody>
                  <FormField label={t('inputs.supplier')}>
                    <Input defaultValue={supplier} />
                  </FormField>
                </DialogBody>
                <DialogFooter>
                  <Button>{t('buttons.save')}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline">{t('overlays.openSheet')}</Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>{t('overlays.sheetTitle')}</SheetTitle>
                  <SheetDescription>{t('overlays.sheetText')}</SheetDescription>
                </SheetHeader>
                <SheetBody>
                  <FormField label={t('inputs.material')}>
                    <Select value={material} onValueChange={setMaterial} options={materials} placeholder={t('inputs.materialPlaceholder')} />
                  </FormField>
                </SheetBody>
              </SheetContent>
            </Sheet>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">{t('overlays.openPopover')}</Button>
              </PopoverTrigger>
              <PopoverContent>
                <p className="text-base">{t('overlays.popoverText')}</p>
              </PopoverContent>
            </Popover>

            <Tooltip content={t('overlays.tooltipText')}>
              <Button variant="ghost">{t('overlays.tooltipTrigger')}</Button>
            </Tooltip>
          </Row>
          <Row>
            <Button variant="danger" onClick={() => void askDelete()}>
              {t('overlays.askConfirm')}
            </Button>
            {answer === null ? null : <Badge tone={answer ? 'success' : 'neutral'}>{answer ? t('overlays.answerYes') : t('overlays.answerNo')}</Badge>}
          </Row>
        </Demo>
        <Demo>
          <Tabs defaultValue="details">
            <TabsList aria-label={t('sections.overlays')}>
              <TabsTrigger value="details">{t('overlays.tabDetails')}</TabsTrigger>
              <TabsTrigger value="history">{t('overlays.tabHistory')}</TabsTrigger>
              <TabsTrigger value="files">{t('overlays.tabFiles')}</TabsTrigger>
            </TabsList>
            <TabsContent value="details">{t('overlays.tabDetailsBody')}</TabsContent>
            <TabsContent value="history">{t('overlays.tabHistoryBody')}</TabsContent>
            <TabsContent value="files">{t('overlays.tabFilesBody')}</TabsContent>
          </Tabs>
        </Demo>
      </Section>

      <Section title={t('sections.feedback')}>
        <Demo>
          <Row>
            <Button variant="outline" onClick={() => toast({ title: t('feedback.savedTitle'), description: t('feedback.savedBody'), tone: 'success' })}>
              {t('feedback.toastSuccess')}
            </Button>
            <Button variant="outline" onClick={() => toast({ title: t('feedback.warnTitle'), tone: 'warning' })}>
              {t('feedback.toastWarning')}
            </Button>
            <Button
              variant="outline"
              onClick={() => toast({ title: t('feedback.dangerTitle'), tone: 'danger', action: { label: t('feedback.undo'), onClick: () => undefined } })}
            >
              {t('feedback.toastDanger')}
            </Button>
            <Button variant="outline" onClick={() => toast({ title: t('feedback.infoTitle'), tone: 'info' })}>
              {t('feedback.toastInfo')}
            </Button>
          </Row>
          <Row>
            <Spinner size="sm" />
            <Spinner />
            <Spinner size="lg" label={ui('spinner.loading')} />
          </Row>
          <ProgressBar label={t('feedback.uploadProgress')} value={62} showValue />
          <ProgressBar label={t('feedback.uploadProgress')} value={100} tone="success" showValue />
          <ProgressBar label={t('feedback.loadingList')} />
        </Demo>
        <Demo>
          <div aria-busy="true" aria-label={t('feedback.loadingList')} className="flex flex-col gap-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
          <EmptyState
            icon={<Inbox />}
            title={t('feedback.emptyTitle')}
            description={t('feedback.emptyText')}
            action={<Button>{t('feedback.emptyAction')}</Button>}
          />
        </Demo>
      </Section>

      <Section title={t('sections.display')}>
        <Demo>
          <Row>
            <StatusPill tone="success">{t('display.released')}</StatusPill>
            <StatusPill tone="warning">{t('display.onHold')}</StatusPill>
            <StatusPill tone="danger">{t('display.rejected')}</StatusPill>
            <StatusPill tone="info">{t('display.awaiting')}</StatusPill>
            <StatusPill tone="neutral">{t('display.draft')}</StatusPill>
          </Row>
          <Row>
            <Badge>{t('display.badge')}</Badge>
            <Badge tone="primary">{t('display.badge')}</Badge>
            <Badge tone="accent">{t('display.badge')}</Badge>
            <Badge tone="success" size="sm">
              {t('display.badge')}
            </Badge>
            <Badge tone="warning">{t('display.badge')}</Badge>
            <Badge tone="danger">{t('display.badge')}</Badge>
          </Row>
        </Demo>
        <Card>
          <CardHeader>
            <CardTitle>{t('display.cardTitle')}</CardTitle>
            <CardDescription>{t('display.cardText')}</CardDescription>
          </CardHeader>
          <CardContent>
            <StatusPill tone="success">{t('display.released')}</StatusPill>
          </CardContent>
          <CardFooter>
            <Button size="sm" variant="outline">
              {t('display.cardAction')}
            </Button>
          </CardFooter>
        </Card>
      </Section>
    </main>
  );
}
