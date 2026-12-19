import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import type { StartStep } from '../lib/getting-started';

/** The checklist a role sees until widgets exist: real links to the screens it may open, in a sensible order. */
export async function GettingStarted({ steps, roleLabel }: { steps: StartStep[]; roleLabel: string }) {
  const [t, all] = await Promise.all([getTranslations('dashboard.start'), getTranslations()]);
  return (
    <section aria-labelledby="start-title" className="flex flex-col gap-4">
      <div>
        <h2 id="start-title" className="text-xl font-semibold">{t('title')}</h2>
        <p className="text-muted-foreground">{t('intro', { role: roleLabel })}</p>
        {steps.length === 1 ? <p className="mt-1 text-muted-foreground">{t('none')}</p> : null}
      </div>
      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.id}>
            <Card className="h-full">
              <CardHeader>
                <p className="text-sm font-medium text-muted-foreground">{t('step', { n: index + 1 })}</p>
                <CardTitle as="h3" className="break-words">{all(step.titleKey as never)}</CardTitle>
                {step.descriptionKey ? <CardDescription>{all(step.descriptionKey as never)}</CardDescription> : null}
              </CardHeader>
              <CardContent>
                <Link href={step.href} className={cn(buttonVariants({ variant: 'secondary', size: 'md' }), 'w-full sm:w-auto')}>
                  {t('open')}
                  <ArrowRight className="size-5 rtl:rotate-180" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
    </section>
  );
}
