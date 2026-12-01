import Link from 'next/link';
import styles from './preview.module.css';

const youtube = 'https://youtu.be/KOdZn7LG2aU';
const chapters = [
  [0, 'Why the details matter', 'Perché contano i dettagli'],
  [11, 'What PolicyWatcher Stable does today', 'Cosa fa oggi PolicyWatcher Stable'],
  [25, 'Capture the source and verify the bytes', 'Acquisire la fonte e verificare i byte'],
  [35, 'Check clauses, tables, links and attachments', 'Controllare clausole, tabelle, link e allegati'],
  [48, 'Confirm the change and review the evidence', 'Confermare la modifica e verificare le evidenze'],
  [60, 'How OntoGraph connects the evidence', 'Come OntoGraph collega le evidenze'],
  [72, 'The planned analyst workspace', 'Lo spazio di lavoro previsto per gli analisti'],
  [85, 'Where to follow the research', 'Dove seguire la ricerca'],
] as const;

export default function PreviewWalkthrough({ lang }: { lang: 'en' | 'it' }) {
  const italian = lang === 'it';
  return (
    <section className={styles.section} id="walkthrough" aria-labelledby="walkthrough-title">
      <div className={styles.sectionHeading}>
        <p className={styles.eyebrow}>{italian ? 'Video · 1 min 42 s' : 'Video · 1 min 42 sec'}</p>
        <h2 id="walkthrough-title">{italian ? 'Dalla modifica alla fonte' : 'From policy change to evidence'}</h2>
        <p>{italian
          ? 'Il video parte da ciò che offre oggi PolicyWatcher Stable e mostra come Engine 6 Preview conserva le fonti, verifica l’estrazione e collega le evidenze ai concetti di OntoGraph. Il finale illustra lo spazio di lavoro previsto per gli analisti.'
          : 'The walkthrough starts with what PolicyWatcher Stable does today and shows how Engine 6 Preview preserves sources, checks extraction and connects evidence to concepts through OntoGraph. It ends with a concept demonstration of the planned analyst workspace.'}</p>
      </div>
      <div className={styles.walkthrough}>
        <figure>
          <video
            controls
            playsInline
            preload="none"
            width={1920}
            height={1080}
            poster="/engine-6-preview/engine-6-walkthrough-poster.jpg"
            src="/engine-6-preview/engine-6-walkthrough-en.mp4"
            aria-labelledby="walkthrough-title"
          />
          <figcaption>{italian ? 'Audio e sottotitoli in inglese.' : 'English audio and on-screen captions.'} <a href={youtube}>{italian ? 'Guarda su YouTube' : 'Watch on YouTube'}</a></figcaption>
        </figure>
        <nav className={styles.walkthroughChapters} aria-labelledby="walkthrough-chapters">
          <h3 id="walkthrough-chapters">{italian ? 'Capitoli su YouTube' : 'Chapters on YouTube'}</h3>
          <ol>
            {chapters.map(([seconds, en, it]) => (
              <li key={seconds}>
                <a href={seconds ? `${youtube}?t=${seconds}` : youtube}>
                  <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
                  {italian ? it : en}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      <nav className={styles.sectionNav} aria-label={italian ? 'Risorse del video' : 'Video resources'}>
        <Link href={italian ? '/?lang=it' : '/'}>PolicyWatcher Stable</Link>
        <Link href={italian ? '/methodology/confidence?lang=it' : '/methodology/confidence'}>{italian ? 'Metodologia delle evidenze' : 'Evidence methodology'}</Link>
        <a href="https://github.com/sev7enITA/policywatcher">{italian ? 'Codice di PolicyWatcher' : 'PolicyWatcher source code'}</a>
        <a href="https://github.com/sev7enITA/OntoGraph">OntoGraph</a>
      </nav>
    </section>
  );
}
