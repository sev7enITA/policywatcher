import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import DiffViewer from '@/components/DiffViewer';
import MemoryPolicyDiff from '@/components/MemoryPolicyDiff';
import { memoryPilotEnabled } from '@/lib/memoryPolicyChange';
import { memoryPolicyPilot } from '@/lib/memoryPolicyPilot';
import styles from '../../change/[id]/change.module.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Agent memory · PolicyWatcher staging',
  robots: { index: false, follow: false },
};

export default async function MemoryPilotPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  if (!memoryPilotEnabled()) notFound();
  const lang = (await searchParams).lang === 'it' ? 'it' : 'en';
  const it = lang === 'it';
  const { diff, signal } = memoryPolicyPilot();
  return (
    <main className={styles.page} lang={lang}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div className={styles.langLinks}><a href="?lang=en">English</a><a href="?lang=it">Italiano</a></div>
          <h1 className={styles.companyName}>{it ? 'Conservazione delle conversazioni' : 'Conversation retention'}</h1>
          <p>{it ? 'Pilota sintetico in staging. Da 30 a 90 giorni nella policy del fornitore fittizio.' : 'Synthetic staging pilot. The fictional provider changes its policy from 30 to 90 days.'}</p>
        </header>
        <section className={styles.section}>
          <DiffViewer diff={diff} lang={lang} title={it ? 'Confronto delle due versioni' : 'Compare policy versions'} />
          <MemoryPolicyDiff result={signal.comparison} lang={lang} />
          <a href="/staging/agent-memory/signal">{it ? 'Segnale per OnToGraPh e PALO (JSON)' : 'Signal for OnToGraPh and PALO (JSON)'}</a>
        </section>
      </div>
    </main>
  );
}
