import type { MemoryFacet, MemoryPolicyChange } from '@/lib/memoryPolicyChange';
import type { Lang } from '@/types';

const facets: Record<MemoryFacet, Record<Lang, string>> = {
  retention: { en: 'Retention', it: 'Conservazione' },
  deletion: { en: 'Deletion', it: 'Cancellazione' },
  personalization: { en: 'Personalization', it: 'Personalizzazione' },
  training: { en: 'Training', it: 'Addestramento' },
  access: { en: 'Access and sharing', it: 'Accesso e condivisione' },
};

export default function MemoryPolicyDiff({ result, lang }: { result: MemoryPolicyChange; lang: Lang }) {
  const it = lang === 'it';
  return (
    <section aria-label={it ? 'Modifiche alle policy sulla memoria' : 'Memory policy changes'} data-memory-diff={result.status}>
      <h3>{it ? 'Modifiche alle policy sulla memoria' : 'Memory policy changes'}</h3>
      {result.status === 'candidate' ? (
        <>
          <p>{it
            ? 'Passaggi modificati da rivedere. Ambito, decorrenza e comportamento effettivo richiedono riscontri separati.'
            : 'Changed passages for review. Scope, effective date and actual behavior require separate evidence.'}</p>
          <ul>
            {result.findings.map(({ side, start, text, facets: matched }) => (
              <li key={`${side}-${start}`}>
                <strong>{side === 'before' ? (it ? 'Prima' : 'Before') : (it ? 'Dopo' : 'After')} · {matched.map(facet => facets[facet][lang]).join(', ')}</strong>
                <blockquote>{text}</blockquote>
              </li>
            ))}
          </ul>
        </>
      ) : <p>{result.status === 'no-match'
        ? (it ? 'Nessuna corrispondenza nei passaggi confrontati.' : 'No matches in the compared passages.')
        : (it ? 'Confronto sulla memoria indisponibile.' : 'Memory comparison unavailable.')}</p>}
    </section>
  );
}
