import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { POLICYWATCHER_VERSION } from '@/lib/release';
import { ArrowDown, ArrowUpRight, Download, FlaskConical, GitBranch, ShieldCheck } from 'lucide-react';
import PublicHeader from '@/components/PublicHeader';
import Footer from '@/components/Footer';
import { languageAlternates, publicLanguage, withSocialMetadata } from '@/lib/seo';
import styles from './preview.module.css';
import PreviewWalkthrough from './PreviewWalkthrough';
import { enginePreviewNotebookUpdatedAt, latestResearchUpdate } from '@/lib/pressKit';
import { PUBLIC_AUTHOR, PUBLIC_PUBLISHER, serializeJsonLd } from '@/lib/structuredData';
import { localizedPublicUrl } from '@/lib/seo';

type Props = { searchParams: Promise<{ lang?: string }> };
const copy = {
  en: {
    status: 'Experimental programme', date: '22 November 2026', kicker: 'Engineering notebook',
    title: 'A clearer path from source to evidence.',
    intro: 'Engine 6 Preview is being developed and tested to make policy retrieval, comparison and validation more traceable. This page opens the design for inspection.',
    boundary: 'Private preview access / staging environment',
    boundaryText: `PolicyWatcher ${POLICYWATCHER_VERSION} includes access to the experimental Engine 6.0 Preview. Engine 6 trials use a separate staging environment with administrator authentication and private observations. Qualification remains open.`,
    hostingStatus: 'Private Engine 6 Preview r3 was deployed on 7 November. Thirteen authenticated checks passed; one bounded Apple run kept all results private. The earlier 47-check result belongs to a previous build and is retained below.',
    access: 'Open private 6.0 Preview', resources: 'Preview access, code and evidence',
    development: 'Engine 6 source on main', wiki: 'GitHub wiki', reports: 'Verification reports',
    isolation: 'The preview uses a dedicated database within the same hosting account. This is logical separation, not independent infrastructure isolation.',
    nav: ['Architecture', 'Decision flow', 'Entity relationships', 'Validation'],
    promiseTitle: 'Three questions guide the experiment.',
    goals: [
      ['01', 'Is this the complete policy?', 'Check the document identity, required sections, language and final passage against a reviewed source contract.'],
      ['02', 'What supports this conclusion?', 'Keep frozen captures, exact quotations and a separate verification step connected to each proposed change.'],
      ['03', 'Can the work recover safely?', 'Save tasks, attempts and checkpoints so interruption does not erase progress or publish a change twice.'],
    ],
    architectureTitle: 'Evidence moves through explicit boundaries.',
    architectureIntro: 'Official sources enter a private working area. This diagram documents the full engine architecture, including its publication boundary. The private preview records observations with publication and delivery disabled. Retrieval, AI analysis and delivery have separate responsibilities.',
    architectureAlt: 'Architecture: official sources enter a persistent queue, retrieval and source checks. Frozen evidence feeds comparison, analysis and verification. Review holds uncertain cases. An atomic commit creates public evidence, followed by a separate notification queue.',
    architectureSteps: [
      ['Official source', 'Direct HTTP, HTTP/2 and a configured browser renderer supply bounded retrieval paths. Archive captures do not attest current live availability.'],
      ['Private work and evidence', 'Durable tasks, per-origin backoff, frozen artifacts and checkpoints preserve the retrieval and reasoning trail. Observation and publication keep separate policy state.'],
      ['Publication boundary', 'Complete, supported changes may commit automatically at lower impact. High impact requires review; missing or uncertain evidence remains held.'],
      ['Public record and delivery', 'The baseline, version, change record and queued notification event commit together. Delivery happens later and checks subscription preferences again.'],
    ],
    flowTitle: 'An HTTP success is the start of the checks.',
    flowIntro: 'The change path requires two fresh captures in distinct runs, separated by at least one hour and no more than seven days. A 304 response can revalidate a stored representation; it cannot confirm a new change.',
    flowAlt: 'Decision flow: check the source contract and captured document; reject incomplete evidence. An unchanged baseline records a verified check. A candidate change needs two independent captures, a comparable baseline, clause comparison, exact claims and verification. Uncertainty stays held; high impact needs review; supported lower impact may publish.',
    flowSteps: [
      ['Check the source', 'Missing contract, source drift, incomplete content or uncertain language → hold and record the reason.'],
      ['Compare with the baseline', 'Unchanged content → record a verified check. Missing or incompatible baseline → review before comparison.'],
      ['Confirm the candidate', 'A matching fresh capture in a different run confirms the candidate. A retry or a conditional 304 response does not count as a second capture.'],
      ['Explain every changed block', 'The analyst must cover the complete delta with exact old/new quotations. A separate verifier assesses every claim and both language versions.'],
      ['Apply the publication gate', 'Unsupported or uncertain claims → hold. Verified high impact → human review. Complete supported lower-impact changes → atomic commit when publication is enabled.'],
    ],
    reviewNote: 'Human approval does not waive missing evidence. Source or extraction-baseline repairs have their own review path. A purely presentational extraction change does not become a provider policy-change alert.',
    modeTitle: 'Stable on the main service. Private preview in staging.',
    modeText: 'Authenticated administrators can select Preview or Compare for isolated trials, with at most 50 policies per batch. Both modes use observe and silent: publication and notifications are disabled, and official baselines and history are preserved. Stable scanning remains on the main service and is unavailable in the preview. Compare applies both extractors to one decoded capture; it does not compare acquisition performance or AI models.',
    erTitle: 'The relationships behind a recorded change.',
    erIntro: 'This is a conceptual map of the implemented preview schema. A solid line is an explicit database foreign key; dashed lines are application-managed references, including identifiers in checkpoints and evidence payloads.',
    erAlt: 'Entity map showing EngineRun and EngineTask connected by an explicit one-to-many foreign key. Dashed logical references connect tasks, attempts, artifacts, source contracts, per-mode policy state, reviews, cache, origin scheduling, public changes and outbox events.',
    entity: 'Entity', responsibility: 'What it records', relationship: 'Relationship / identity',
    entities: [
      ['EngineRun → EngineTask', 'A requested run, immutable channel/configuration metadata and its resumable work.', 'Explicit runId foreign key; one run has many tasks.'],
      ['EngineAttempt', 'Each claimed task stage and its outcome.', 'Logical taskId; attempt history is separate from the current task.'],
      ['EngineArtifact', 'Frozen captured or derived evidence with integrity checks.', 'Content-addressed ID; logical references from checkpoints and evidence payloads.'],
      ['EngineSourceContract', 'Reviewed expectations for one source document.', 'policyId identity; logical relationship to Policy.'],
      ['EnginePolicyState', 'Due time, last verified state and candidate confirmation.', 'Composite identity (policyId, mode); observe and publish are separate.'],
      ['EngineOrigin · EngineHttpCache', 'Per-origin pacing and eligible conditional representations.', 'Origin / cache-key identities; cache logically references an artifact.'],
      ['EngineClaim / EngineClaimEvidence (r3)', 'Proposed claims, verifier verdicts and exact before/after quotation offsets. The bounded hosted run created no rows.', 'claimId is a database FK with cascade deletion; taskId, policyId, reviewId and changeId are application references.'],
      ['EngineReview', 'Frozen evidence, reason, decision and review history.', 'Unique taskId/evidenceKey; logical policy, artifact and change references.'],
      ['Policy · PolicyChange · EngineOutbox', 'Public baseline, committed change and deferred delivery.', 'PolicyChange → Policy is an existing FK; outbox changeId is an application reference.'],
    ],
    ledgerTitle: 'What the evidence currently establishes.',
    ledgerIntro: 'Recorded verification, updated 22 November 2026. Historical regression and campaign results are retained. Local production-mode and generated standalone-server checks are reported separately from hosted verification and production accuracy.',
    check: 'Check', result: 'Recorded result', limit: 'What remains unproven',
    checks: [
      ["22 November · Selective rendering: three representations extracted", "16 predeclared candidates; 11 serial renderer API calls in 31.078 seconds produced three Facebook document captures and extractions.", "Eight calls were rejected by the renderer domain allowlist; five further same-origin candidates were not attempted. The three DOMs and extraction hashes are saved. Independent review found navigation/language-picker text in all three and a catalogue DPA/addendum identity mismatch. 126 scopes still lack a completed extraction; all 129 remain unqualified for source completeness. The remote renderer remains 1.2.0. Challenge and source-drift cases were excluded before execution; no public baseline, notification or service configuration was changed."],
      ["22 November · Fresh verification of the 129 remaining scopes", "All 129 original URLs were processed on the Hostinger account: 228 attempts in 250.760 seconds, 27 accepted HTTP responses and no new extraction success.", "161 response bodies match their saved SHA256 receipts. The outcomes remain 98 transport rejections, 24 extraction-size holds, four origin-backoff holds and three block/soft404 holds. A separate bounded rendering follow-up is recorded in the linked report. Acquisition is not independent source completeness or 500 fully verified daily completions."],
      ["22 November · Contract observability audit", "A rerun on source c7deedb reconfirmed that four of six incomplete synthetic documents still return contract_satisfied.", "The complete control passed; variants without the required heading or terminal were rejected. Missing middle clause, repeated occurrence, table row and section content escaped the declared anchors. These seven document objects test contract sufficiency, not parser accuracy or live-source completeness. Back-office, frontend and main-adaptation suites remain separate; their totals are not one throughput benchmark."],
      ["21 November · Follow-up of 133 remote holds", "Four new extraction successes on the same 133 URLs. The other 129 scopes remain held.", "All baseline cases retain their classification and fresh receipts. The candidate follows bounded same-host HTTPS redirects and closes single-use HTTP2 sessions. Eighty-one focused tests pass offline. The original follow-up process needed termination after saving its report; a separate fixed cleanup probe exited naturally. This is not a new 500-policy completion score."],
      ["16 November · 120 held cases assessed", "13 engine-related cases recovered from identical captures. All 380 earlier extraction successes and 1,060 passage references remain preserved.", "Ten passive CAPTCHA integrations had been mistaken for challenges. Short navigation fragments and body-only clauses needed extraction fixes. All 120 cases are recorded, including 46 transport cases with responsibility still undetermined. 222 focused tests passed with network access denied."],
      ["16 November · Local and target-host execution", "Fixed candidate: 397/500 extractions on the Mac in 459.555 seconds. Hostinger SSH account: 367/500 in 772.602 seconds.", "The 500-scope catalogue is frozen. The target trial is an isolated acquisition/extraction process with 133 unsuccessful or held scopes. Source completeness, semantic verification, supervised-worker throughput and 500 successful daily completions remain open. Qwen supplied a source review. Gemini High and GLM supplied no usable verdict."],
      ["16 November · Google passage recovery", "The candidate recovers all 14 previously unmatched Google passages. The fixed archived references now match 1,060/1,060.", "Adjacent paragraphs in table cells had joined words. All 58 focused tests and independent Python replay passed with network access denied. Two empty reference scopes and two earlier 403 responses remain outside completeness qualification. This candidate is undergoing qualification."],
      ["16 November · 500 real source scopes", "495 endpoint records processed in 463.390 seconds: 413 endpoints recovered, 380 extractions completed, 120 scopes unsuccessful or held.", "578 HTTP attempts from the local Mac, with per-origin pacing. Current catalogue plus public Open Terms Archive metadata. This measures acquisition and extraction. Semantic verification, 500 successful daily completions, recovery under load and VPS capacity remain open."],
      ["16 November · Offline passage replay", "1,046 of 1,060 distinct reference passages matched across six populated static HTML references. Fourteen were missing.", "Two further extracted sources yielded empty references. Two requests returned 403. This is a new comparison from archived responses. The earlier 812/812 used a separate live browser sample."],
      ["16 November · Ten unresolved sources", "Eight direct responses yielded extracted text. Two returned HTTP 403.", "Five browser references contained 812 distinct visible passages in total when counted separately per source. Each matched the corresponding extraction after normalization. Other cases included a missing reference container, an empty fragment reference and a browser 404. Source completeness and capacity for 500 policies a day remain open."],
      ["11 November: independent Fable audit", "29 numbered findings retained with a remediation register", "Read-only model-assisted inspection, not execution or certification. The original report and the subsequent patch review distinguish bounded fixes from open research gates. O2 remains open."],
      ["11 November: r4 remediation candidate", "Assessment reuse, durable failure reviews and consistent backup export", "1,624 local tests passed, 14 skipped. The independent patch review exposed two regressions, reproduced and corrected: SDK compatibility and recovery after an acquisition hold. Sensitive-source routing, bounded provider diagnostics and administrative readiness were strengthened. This is a new candidate, separate from hosted r3; no r4 deployment, live semantic result or 500-policy/day qualification is claimed."],
      ["9 November: real API semantic trial", "6 analyst outputs · 1 table-context hold · 0 verifier verdicts from 11 attempts", "Twelve authored synthetic cases, 17 generation attempts, no retries. Verifier: 8 HTTP 504, 2 HTTP 503 and 1 AbortError. Unavailability is not a correct rejection or a semantic verdict. Applicable-law risk was flagged despite model impact 5; consent wording remains disputed in advisory review."],
      ["9 November: isolated durable-worker diagnostic", "Analyst succeeded; verifier HTTP 504; task queued at verification", "Controlled HTML transport and an explicitly rewound lab timer, not live source acquisition or elapsed observation days. Policy, snapshots and baseline preserved; zero public changes, notifications or claim-ledger rows. The workflow did not complete."],
      ["8 November: dedicated free API access", "Two local SDK connectivity probes passed; Free tier reconfirmed on 9 November", "A dedicated local credential enables bounded experiments. This does not configure hosted r3 or qualify semantics. Observed quotas: analyst 500 requests/day, verifier 20. The latter cannot support 500 changed documents requiring verification per day; 500 unchanged checks are a different workload."],
      ["7 November: O2 assessment started on r3", "120 baseline tests passed · 5 new private-ledger controls passed", "Offline diagnostics and injected model responses, not live semantic accuracy. Unsupported, uncertain, missing-verdict and same-model cases retain private evidence without public effects."],
      ["O2 completeness and semantic counterexamples", "4/6 incomplete document variants pass the contract · 6/6 false interpretations pass structural checks", "An integral linked annex remains outside the acquired parent. Exact quotations do not establish entailment; the live verifier is still unmeasured. Table-span markers and hidden exception text were retained, so those fixtures do not prove text loss."],
      ["O2 hosted capacity prerequisites", "113 policy rows · 1 source contract · no configured API model pair", "Read-only check at 20:58 UTC: no Gemini credential or analyst/verifier model in deployment configuration, zero claim-ledger rows. Browser Gemini/GLM reviews are advisory. General completeness, semantic accuracy and 500 fully processed policies/day remain unqualified; free-only access is required."],

      ['7 November: private r3 deployed', '13 authenticated checks · 47 tables · 22 migrations', 'One bounded Apple run: 8.027 seconds, one HTTP 200 held pending confirmation, three missing source contracts. No inference or claim-ledger rows; publication and notifications disabled. Source completeness and full 500-policy/day operation remain unqualified.'],
      ['6 November: 500 distinct candidate endpoints', '498 attempted · 383 transport accepted · 342 extractions · 584.979 seconds', 'Local Mac acquisition/extraction only, 305 service names and 290 origins from pinned Open Terms Archive metadata. Two endpoints skipped after origin backoff; all failures retained. No models, renderer or reviewed contracts. This does not qualify 500 fully processed policies/day.'],
      ['6 November: independent Apple browser comparison', '12 sections expanded · 81/81 visible leaf occurrences in Preview · 6/81 in the stable extractor replay', 'One document, later independent browser request and occurrence-aware normalized comparison. Stable replay hash matches the hosted receipt. Linked documents and PDF copies are outside this sample; no general completeness approval.'],
      ['6 November: source-contract falsifiers', '4 incomplete synthetic documents pass the boundary contract; 2 missing-heading/terminal controls reject', 'Missing middle clause, repeated occurrence, table row or section body can survive title/heading/tail/length checks. This demonstrates a contract limitation, not a proven live omission or public false alert.'],
      ['6 November: private administrative execution', '4 Apple policies · 1 capture/comparison · 3 missing-contract holds · 12 follow-up checks passed', 'Completed in 7.802 seconds, observe/silent. Eight official/configuration table hashes, release metadata and the previous report were preserved. No AI inference or public policy change. Main candidate separately passed 120 engine tests; 500 injected expired leases recovered in 1.062 seconds.'],
      ['Table-encoding follow-up candidate', '1,569 local tests passed · 14 skipped, including four new table regressions', 'An initial CI failure caught a stale whole-engine manifest; it was regenerated without weakening the guard. The encoding correction is separate from the hosted artifact and requires a new live cohort. No injection exploit was established.'],
      ['Actual private hosted Preview', '47 checks passed; Apple HTTP 200 and a completed private comparison', 'One source contract was eligible; three other policies remained held. Public records and notifications were unchanged. An earlier read timeout is retained; sustained hosting availability and full coverage remain unqualified.'],
      ['Hosted-build candidate regression', '1,565 passed · 14 skipped; 22 generated standalone-server checks passed locally', 'Standalone startup, HTTP/worker identity and missing-flag privacy verified. The first hosted build failure and the corrected local harness failure remain recorded. This row does not establish online availability.'],
      ['Private preview HTTP and worker checks', '44 checks passed in an actual local production-mode Next runtime', 'Authentication boundaries, shared HTTP/worker identity and observe/silent restrictions were checked. Initial HTTP shells do not demonstrate hydrated browser controls; these local checks do not verify hosted deployment.'],
      ['Live Apple privacy capture', 'HTTP 200 · eligible against the reviewed contract · 28,124 preview characters versus 2,089 stable characters', 'Both extractors used the same response. Outcome: confirmation_pending. No AI calls; official policy, baseline, public history and outbox records were unchanged. More characters do not prove completeness or correctness.'],
      ['Recovery after an actual SIGKILL', 'New worker ownership after 91.7 seconds; queued work completed and the earlier report survived', 'The process was killed after the live run had completed. This checks persisted queued work and leadership expiry, not interruption during a network fetch. Official records and notification events remained unchanged.'],
      ['Automated regression suite', '1,469 passed · 14 skipped', 'Synthetic fixtures do not measure retrieval quality on the live catalogue.'],
      ['Engine-specific tests', '120 engine regressions + 16 daily-campaign checks', 'A 500-record scheduling test is not 500 successful Internet retrievals.'],
      ['Build and static checks', 'Production build and TypeScript passed; lint had no errors', '15 pre-existing web lint warnings remain; no independent dynamic security audit is claimed.'],
      ['Administrative workflow', 'Approval and cancellation verified against an isolated database', 'One clearly labelled synthetic policy; no subscriber notifications.'],
      ['Manual scan channels', '14 boundary tests passed; selector, private report and JSON export verified in the browser', 'Two synthetic local policies: one extraction difference and one unavailable comparison. All policy fields preserved; zero official changes, check logs or notification events. Matching text would still leave completeness unqualified.'],
      ['Real catalogue acquisition', '113 configured policies · 104 HTTP endpoints · 107 attempts in 91 seconds', '101 endpoints retrieved; 105 of 109 document scopes extracted. Four scopes failed retrieval/extraction; 79 extracted scopes still have unresolved structural checks. No source completeness is approved. Local Mac, no models or production writes.'],
      ['Current parser daily campaign', '3 valid dates of 3 · 2, 4 and 5 November · 71.894 hours', 'The bounded temporal target is met. Latest capture: 12/12 direct HTTP 200 in 39.631 seconds, no retry, fallback or 304. On 4 November, 12/12 took 46.168 seconds. This is not source completeness, weekly reliability or 500-source capacity.'],
      ['Retained failed window: 3 November', '11/12 sources · excluded from the daily count', 'Meta timed out on direct retrieval and HTTP/2 fallback. All 13 attempts and the 162.566-second failed window remain preserved. Today’s success does not erase that failure or add a retrospective day.'],
      ['Saved source comparison', '11/12 text hashes match 4 November · new AWS difference held', 'The saved AWS text has a new date, AWS Quick naming and AWS assistant Free Tier references in sections 50.10 and 50.13; net increase 52 characters. The earlier section-83 difference remains recorded. Snapshot differences are not legal interpretation, completeness approval or public policy-change notices.'],
      ['Previous parser daily observations', '2 counted windows · 12 sources · 31 October and 1 November, preserved', 'This earlier cohort remains incomplete and belongs to the previous parser. Its minimum observed span is 20.77 hours. At least 3 distinct dates, 20 hours between windows and 48 hours overall are required. PDF language remains unverified.'],
      ['Mass recovery simulation', '500 expired leases · 4 processes · 0.83 seconds', 'Expiry was injected in an isolated local database. A crash could leave a completed run marked as active; two reproduced regressions now pass after the recovery fix. VPS and 500-source live capacity remain unqualified.'],
      ['Model-assisted code review', 'Gemini 4 High and GLM-5.3 Max reviewed frozen candidates', 'Review is not execution or certification. Subsequent fixes were tested locally.'],
    ],
    nextTitle: 'O2 is active; the capacity gate remains closed.',
    nextText: 'The bounded three-date observation is complete. Daily captures for this gate stop here; the failed 3 November window stays excluded and preserved. Work now focuses on independent source-completeness annotation, PDF language and original bytes, origin freshness, realistic capacity, evidence retention and recovery. The target is up to 500 policies per day; this scale is not yet qualified. Future temporal monitoring requires a new stated question and protocol.',
    qualification: ['Source identity and completeness', 'False change alerts and unsupported claims', 'Retrieval coverage, retries and latency', 'Model tokens and cost per changed document', 'Evidence growth, backup and restore'],
    limits: 'OCR for scanned PDFs, general PDF structure recovery, automatic source-contract onboarding and automatic evidence pruning are outside this preview. Ambiguous documents remain in review.',
    downloads: 'Download diagram', textVersion: 'Read the diagram as text', fullSize: 'Open full size', newTab: 'opens in a new tab',
    tableHint: 'Scroll horizontally to read every column. Keyboard: focus the table area and use the arrow keys.',
    diagramLegends: ['Official inputs, private working evidence and the publication boundary.', 'Green: verified outcomes. Amber: waiting or review.', 'Solid: database foreign keys. Dashed: application references.'],
    related: 'Continue exploring', links: ['Method and confidence', 'Trust and quality', 'Product roadmap'],
    relatedLanguage: 'These reference pages open in English. The methodology page also offers an Italian language switch.',
    footerNote: 'A public record of an experiment. Status will change only as new verification evidence is recorded.',
  },
  it: {
    status: 'Programma sperimentale', date: '22 novembre 2026', kicker: 'Quaderno di progetto',
    title: 'Un percorso più chiaro dalla fonte alle prove.',
    intro: 'Engine 6 Preview è in sviluppo e sperimentazione per rendere più tracciabili recupero, confronto e validazione delle policy. Questa pagina rende il progetto consultabile.',
    boundary: 'Accesso alla preview privata / ambiente staging',
    boundaryText: `PolicyWatcher ${POLICYWATCHER_VERSION} include l’accesso al nuovo Engine 6.0 Preview sperimentale. Le prove Engine 6 usano un ambiente staging separato, con autenticazione amministratore e osservazioni private. La qualificazione resta aperta.`,
    hostingStatus: 'Engine 6 Preview r3 privata è stata distribuita il 7 novembre. Superati tredici controlli autenticati; una prova Apple limitata ha mantenuto privati tutti i risultati. I precedenti 47 controlli riguardano una build diversa e restano documentati sotto.',
    access: 'Apri la 6.0 Preview privata', resources: 'Accesso alla preview, codice e prove',
    development: 'Codice Engine 6 su main', wiki: 'Wiki GitHub', reports: 'Rapporti di verifica',
    isolation: 'La preview usa un database dedicato nello stesso account di hosting. La separazione è logica, non equivale a un’infrastruttura indipendente.',
    nav: ['Architettura', 'Flusso decisionale', 'Entità e relazioni', 'Validazione'],
    promiseTitle: 'Tre domande guidano la sperimentazione.',
    goals: [
      ['01', 'È la policy completa?', 'Verificare identità del documento, sezioni richieste, lingua e passaggio finale rispetto a un contratto di fonte revisionato.'],
      ['02', 'Quali prove sostengono la conclusione?', 'Collegare catture congelate, citazioni esatte e una verifica separata a ogni cambiamento proposto.'],
      ['03', 'Il lavoro può riprendere in sicurezza?', 'Salvare attività, tentativi e checkpoint affinché un’interruzione non cancelli i progressi né pubblichi due volte la stessa modifica.'],
    ],
    architectureTitle: 'Le prove attraversano confini espliciti.',
    architectureIntro: 'Le fonti ufficiali entrano in un’area di lavoro privata. Il diagramma descrive l’intera architettura del motore, incluso il confine di pubblicazione. La preview privata registra osservazioni con pubblicazione e invio disabilitati. Recupero, analisi AI e invio hanno responsabilità separate.',
    architectureAlt: 'Architettura: le fonti ufficiali entrano in una coda persistente, nel recupero e nei controlli di fonte. Le prove congelate alimentano confronto, analisi e verifica. La revisione sospende i casi incerti. Un commit atomico crea le evidenze pubbliche, seguito da una coda separata per le notifiche.',
    architectureSteps: [
      ['Fonte ufficiale', 'HTTP diretto, HTTP/2 e un renderer browser configurato offrono percorsi di recupero con limiti. Le catture d’archivio non attestano la disponibilità live attuale.'],
      ['Lavoro e prove private', 'Attività persistenti, attese per origine, artefatti congelati e checkpoint conservano il percorso di recupero e analisi. Osservazione e pubblicazione mantengono stati distinti.'],
      ['Confine di pubblicazione', 'Le modifiche complete e supportate possono essere registrate automaticamente a impatto contenuto. L’alto impatto richiede revisione; prove mancanti o incerte restano sospese.'],
      ['Record pubblico e invio', 'Baseline, versione, modifica ed evento di notifica vengono registrati insieme. L’invio avviene dopo e ricontrolla consenso e preferenze.'],
    ],
    flowTitle: 'Una risposta HTTP riuscita avvia i controlli.',
    flowIntro: 'Il percorso di modifica richiede due catture nuove in run distinti, distanti almeno un’ora e al massimo sette giorni. Una risposta 304 può riconvalidare una rappresentazione conservata; non conferma un nuovo cambiamento.',
    flowAlt: 'Flusso decisionale: verificare contratto di fonte e documento acquisito, sospendendo le prove incomplete. Una baseline invariata registra un controllo verificato. Un candidato richiede due catture indipendenti, una baseline confrontabile, confronto per clausole, citazioni esatte e verifica. L’incertezza resta sospesa; l’alto impatto richiede revisione; l’impatto contenuto supportato può essere pubblicato.',
    flowSteps: [
      ['Verificare la fonte', 'Contratto mancante, deviazione della fonte, contenuto incompleto o lingua incerta → sospendere e registrare il motivo.'],
      ['Confrontare la baseline', 'Contenuto invariato → registrare un controllo verificato. Baseline mancante o incompatibile → revisione prima del confronto.'],
      ['Confermare il candidato', 'Una nuova cattura corrispondente, in un altro run, conferma il candidato. Un retry o una risposta condizionale 304 non valgono come seconda cattura.'],
      ['Spiegare ogni blocco modificato', 'L’analista deve coprire tutti i delta con citazioni esatte prima/dopo. Un verificatore separato controlla ogni affermazione e le due versioni linguistiche.'],
      ['Applicare il controllo di pubblicazione', 'Affermazioni incerte o non supportate → sospensione. Alto impatto verificato → revisione umana. Modifiche complete, supportate e a impatto contenuto → commit atomico se la pubblicazione è abilitata.'],
    ],
    reviewNote: 'L’approvazione umana non sostituisce le prove mancanti. Le riparazioni di fonte o baseline hanno un percorso di revisione dedicato. Una differenza di sola presentazione nell’estrazione non diventa un avviso di modifica della policy del provider.',
    modeTitle: 'Stabile sul servizio principale. Preview privata in staging.',
    modeText: 'Gli amministratori autenticati possono selezionare Preview o Compare per prove isolate, con un massimo di 50 policy per scansione. Entrambe le modalità usano observe e silent: pubblicazione e notifiche sono disabilitate, baseline ufficiali e storico vengono preservati. La scansione Stabile resta sul servizio principale e non è disponibile nella preview. Compare applica i due estrattori a una sola cattura decodificata; non confronta le prestazioni di acquisizione o i modelli AI.',
    erTitle: 'Le relazioni dietro una modifica registrata.',
    erIntro: 'Mappa concettuale dello schema implementato nella preview. La linea continua indica una chiave esterna esplicita nel database; le linee tratteggiate sono riferimenti gestiti dall’applicazione, inclusi gli identificatori nei checkpoint e nelle prove.',
    erAlt: 'Mappa delle entità: EngineRun ed EngineTask sono collegati da una chiave esterna uno-a-molti. Riferimenti logici tratteggiati collegano attività, tentativi, artefatti, contratti di fonte, stato policy per modalità, revisioni, cache, pianificazione per origine, modifiche pubbliche e notifiche.',
    entity: 'Entità', responsibility: 'Che cosa registra', relationship: 'Relazione / identità',
    entities: [
      ['EngineRun → EngineTask', 'Una scansione richiesta, metadati immutabili di canale/configurazione e attività riprendibili.', 'Chiave esterna esplicita runId; un run contiene più attività.'],
      ['EngineAttempt', 'Ogni assegnazione di una fase e il suo esito.', 'taskId logico; lo storico dei tentativi è separato dall’attività corrente.'],
      ['EngineArtifact', 'Prove acquisite o derivate, congelate e controllate per integrità.', 'ID basato sul contenuto; riferimenti logici nei checkpoint e nelle prove.'],
      ['EngineSourceContract', 'Aspettative revisionate per uno specifico documento.', 'Identità policyId; relazione logica con Policy.'],
      ['EnginePolicyState', 'Scadenza, ultima verifica e conferma del candidato.', 'Identità composta (policyId, mode); observe e publish sono separati.'],
      ['EngineOrigin · EngineHttpCache', 'Attese per origine e rappresentazioni condizionali idonee.', 'Identità per origine / chiave cache; riferimento logico della cache a un artefatto.'],
      ['EngineClaim / EngineClaimEvidence (r3)', 'Affermazioni proposte, verdetti e offset esatti delle citazioni prima/dopo. La prova limitata sull’hosting non ha creato righe.', 'claimId è una FK nel database con eliminazione a cascata; taskId, policyId, reviewId e changeId sono riferimenti applicativi.'],
      ['EngineReview', 'Prove congelate, motivo, decisione e storico delle revisioni.', 'taskId/evidenceKey univoci; riferimenti logici a policy, artefatti e modifica.'],
      ['Policy · PolicyChange · EngineOutbox', 'Baseline pubblica, modifica registrata e invio differito.', 'PolicyChange → Policy è una FK esistente; changeId dell’outbox è un riferimento applicativo.'],
    ],
    ledgerTitle: 'Che cosa dimostrano oggi le verifiche.',
    ledgerIntro: 'Verifiche aggiornate al 22 novembre 2026. I risultati storici delle regressioni e della campagna sono conservati. Le verifiche locali in modalità produzione e sul server standalone generato sono distinte dalle prove di hosting e dall’accuratezza in produzione.',
    check: 'Controllo', result: 'Risultato registrato', limit: 'Che cosa resta da dimostrare',
    checks: [
      ["22 novembre · Rendering selettivo: tre rappresentazioni estratte", "16 candidati dichiarati prima della prova; 11 chiamate seriali al renderer in 31,078 secondi hanno prodotto tre catture ed estrazioni di documenti Facebook.", "Otto chiamate respinte dall’allowlist del renderer; altri cinque candidati della stessa origine non sono stati tentati. Conservati i tre DOM e gli hash delle estrazioni. La revisione indipendente rileva navigazione/selettore lingua in tutte e tre e un disallineamento tra DPA e addendum nel catalogo. 126 ambiti restano senza estrazione completata; tutti i 129 sono ancora da qualificare per completezza. Il renderer remoto resta 1.2.0. Challenge e deriva della fonte escluse prima della prova; nessuna modifica a baseline pubbliche, notifiche o configurazione del servizio."],
      ["22 novembre · Nuova verifica dei 129 ambiti residui", "Elaborati tutti i 129 URL originali sull’account Hostinger: 228 tentativi in 250,760 secondi, 27 risposte HTTP accettate e nessuna nuova estrazione riuscita.", "161 corpi ricevuti coincidono con gli hash SHA256 delle ricevute. Restano 98 rifiuti di trasporto, 24 sospensioni per dimensione estratta, quattro backoff dell’origine e tre blocchi/soft404. Una prova separata e circoscritta di rendering è descritta nel rapporto collegato. Acquisizione non equivale a completezza indipendente o a 500 completamenti giornalieri verificati."],
      ["22 novembre · Audit dell’osservabilità dei contratti", "La riesecuzione sul sorgente c7deedb ha riconfermato che quattro documenti sintetici incompleti su sei restituiscono contract_satisfied.", "Il controllo completo è passato; sono state respinte le varianti senza intestazione richiesta o termine atteso. Clausola centrale, occorrenza ripetuta, riga di tabella e contenuto di sezione mancanti conservavano gli ancoraggi dichiarati. Sette documenti strutturati verificano la sufficienza del contratto, non accuratezza del parser o completezza di fonti reali. I test di back office, interfaccia e adattamento su main restano separati; i totali non sono un unico benchmark di capacità."],
      ["21 novembre · Verifica dei 133 casi remoti sospesi", "Quattro nuove estrazioni riuscite sugli stessi 133 URL. Restano sospesi gli altri 129 ambiti.", "Conservati classificazione e nuove ricevute per ogni caso. Il candidato segue redirect HTTPS circoscritti sullo stesso host e chiude le sessioni HTTP2 monouso. Passano 81 test mirati offline. Il primo processo ha richiesto arresto dopo il salvataggio del rapporto; una prova separata con la correzione è terminata spontaneamente. Questa verifica non costituisce un nuovo risultato di 500 policy completate."],
      ["16 novembre · Valutati 120 casi sospesi", "Recuperati 13 casi legati al motore sulle stesse copie. Conservati tutti i 380 successi precedenti e i 1.060 riferimenti ai passaggi.", "Dieci integrazioni CAPTCHA passive erano state scambiate per challenge. Frammenti di navigazione e clausole fuori da contenitori semantici richiedevano correzioni. Registrati tutti i 120 casi, inclusi 46 esiti di trasporto la cui responsabilità resta da chiarire. Passati 222 test mirati con rete disabilitata."],
      ["16 novembre · Esecuzione locale e su host remoto", "Candidato corretto: 397/500 estrazioni sul Mac in 459,555 secondi. Account SSH Hostinger: 367/500 in 772,602 secondi.", "Il catalogo di 500 ambiti è congelato. La prova remota è un processo isolato di acquisizione ed estrazione con 133 esiti falliti o sospesi. Restano aperti completezza, verifica semantica, capacità del worker online e 500 completamenti giornalieri riusciti. Qwen ha fornito una revisione. Gemini High e GLM non hanno prodotto un verdetto utilizzabile."],
      ["16 novembre · Recupero dei passaggi Google", "Il candidato recupera tutti i 14 passaggi Google prima non riconosciuti. Il riferimento archiviato fisso ora coincide per 1.060/1.060 passaggi.", "I paragrafi adiacenti nelle celle saldavano le parole. Passati 58 test mirati e il replay Python indipendente con rete disabilitata. Due riferimenti vuoti e due precedenti risposte 403 restano fuori dalla qualificazione della completezza. Il candidato è in qualificazione."],
      ["16 novembre · 500 ambiti reali", "495 endpoint elaborati in 463,390 secondi: 413 endpoint recuperati, 380 estrazioni completate, 120 ambiti falliti o sospesi.", "578 tentativi HTTP dal Mac locale, con intervalli per origine. Catalogo corrente e metadati pubblici Open Terms Archive. La misura riguarda acquisizione ed estrazione. Restano aperte verifica semantica, 500 completamenti giornalieri riusciti, recupero sotto carico e capacità sul VPS."],
      ["16 novembre · Verifica offline dei passaggi", "1.046 dei 1.060 passaggi distinti in sei riferimenti HTML statici erano presenti nelle estrazioni. Quattordici erano assenti.", "Per altre due fonti estratte il riferimento era vuoto. Due richieste avevano restituito 403. Questo confronto usa risposte archiviate. Il precedente 812/812 riguardava un campione browser live distinto."],
      ["16 novembre · Dieci fonti irrisolte", "Otto risposte dirette hanno prodotto testo estratto. Due hanno restituito HTTP 403.", "Cinque riferimenti del browser contenevano in totale 812 passaggi visibili distinti contando separatamente ogni fonte. Tutti erano presenti nelle rispettive estrazioni dopo la normalizzazione. Negli altri casi sono emersi anche un contenitore di riferimento assente, un frammento senza passaggi e un 404 nel browser. La completezza delle fonti e la capacità di 500 policy al giorno restano da qualificare."],
      ["11 novembre: audit indipendente Fable", "29 rilievi numerati conservati con registro delle correzioni", "Ispezione assistita da un modello in sola lettura, non esecuzione o certificazione. Il rapporto originale e la successiva revisione della patch distinguono correzioni circoscritte e verifiche di ricerca ancora aperte. O2 resta aperta."],
      ["11 novembre: candidato r4 con correzioni", "Riuso delle analisi, errori in revisione e backup coerente", "1.624 test locali passati, 14 esclusi. La revisione indipendente ha rilevato due regressioni, riprodotte e corrette: compatibilità SDK e recupero dopo una sospensione di acquisizione. Rafforzati controlli sensibili, diagnostica e visibilità amministrativa. È un nuovo candidato, distinto dalla r3 online; nessuna distribuzione r4, misura semantica live o qualificazione di 500 policy al giorno viene dichiarata."],
      ["9 novembre: prova semantica con API reali", "6 analisi ricevute · 1 blocco sul contesto tabellare · 0 verdetti su 11 tentativi", "Dodici casi sintetici dichiarati, 17 tentativi di generazione, nessun retry. Verificatore: 8 HTTP 504, 2 HTTP 503 e 1 AbortError. Indisponibilità non significa rifiuto corretto o giudizio semantico. Rischio sulla legge applicabile rilevato anche con impatto 5; formulazione sul consenso controversa nella revisione consultiva."],
      ["9 novembre: prova del worker in database isolato", "Analista riuscito; verificatore HTTP 504; attività in coda alla verifica", "Trasporto HTML controllato e timer di laboratorio modificato esplicitamente, non acquisizione live o giorni di osservazione effettivi. Policy, snapshot e baseline preservati; zero modifiche pubbliche, notifiche o righe nel registro delle affermazioni. Flusso non completato."],
      ["8 novembre: accesso API gratuito dedicato", "Due prove locali di connettività SDK superate; piano gratuito riconfermato il 9 novembre", "Una credenziale locale dedicata consente esperimenti limitati. Non configura r3 online e non qualifica la semantica. Quote osservate: analista 500 richieste/giorno, verificatore 20. Il secondo non può sostenere 500 documenti cambiati da verificare al giorno; 500 controlli senza cambiamenti sono un carico diverso."],
      ["7 novembre: assessment O2 avviato su r3", "120 test di base passati · 5 nuovi controlli del registro privato passati", "Diagnostica offline e risposte sintetiche dei modelli, non accuratezza semantica live. Esiti non supportati, incerti, senza verdetto e con modello non indipendente conservano prove private senza effetti pubblici."],
      ["O2: controesempi di completezza e significato", "4/6 documenti incompleti passano il contratto · 6/6 interpretazioni false passano i controlli strutturali", "Un allegato collegato e dichiarato parte integrante resta fuori dal documento acquisito. Citazioni esatte non dimostrano il significato; il verificatore live resta da misurare. Marcatori di celle unite e clausole nascoste sono conservati: quei casi non provano perdita di testo."],
      ["O2: prerequisiti della capacità hosted", "113 policy · 1 contratto di fonte · coppia di modelli API non configurata", "Controllo in sola lettura alle 20:58 UTC: credenziale Gemini e modelli analista/verificatore assenti dalla configurazione di rilascio, zero righe nel registro delle affermazioni. Revisioni web Gemini/GLM consultive. Completezza generale, accuratezza semantica e 500 policy interamente elaborate al giorno restano da qualificare; solo accessi gratuiti."],

      ['7 novembre: r3 privata distribuita', '13 controlli autenticati · 47 tabelle · 22 migrazioni', 'Una prova Apple limitata: 8,027 secondi, una cattura HTTP 200 in attesa di conferma, tre contratti di fonte mancanti. Nessuna inferenza o riga nel registro; pubblicazione e notifiche disabilitate. Completezza e operatività completa su 500 policy al giorno restano da qualificare.'],
      ['6 novembre: 500 indirizzi candidati distinti', '498 tentati · 383 accettati dal trasporto · 342 estrazioni · 584,979 secondi', 'Solo acquisizione/estrazione sul Mac: 305 servizi e 290 origini da metadati Open Terms Archive congelati. Due indirizzi non tentati dopo la sospensione prudenziale del dominio; fallimenti conservati. Senza modelli, renderer o contratti revisionati. Non qualifica 500 policy elaborate interamente al giorno.'],
      ['6 novembre: confronto Apple indipendente nel browser', '12 sezioni aperte · 81/81 occorrenze visibili nella Preview · 6/81 nel replay dell’estrattore stabile', 'Un documento, richiesta indipendente successiva e confronto normalizzato per occorrenza. Hash del replay stabile uguale alla ricevuta hosted. Documenti collegati e copie PDF esclusi dal campione; nessuna approvazione generale di completezza.'],
      ['6 novembre: controprove dei contratti di fonte', '4 documenti sintetici incompleti superano il contratto; 2 controlli senza titolo di sezione/testo finale respinti', 'Clausola centrale, ripetizione, riga di tabella o corpo di sezione possono mancare pur rispettando titolo, sezioni, coda e lunghezza. È un limite del contratto, non la prova di un’omissione live o di un falso avviso pubblico.'],
      ['6 novembre: esecuzione dalla console privata', '4 policy Apple · 1 cattura/confronto · 3 sospese per contratto mancante · 12 controlli successivi superati', 'Conclusa in 7,802 secondi, observe/silent. Preservati otto hash delle tabelle ufficiali/configurazione, metadati di rilascio e rapporto precedente. Nessuna inferenza AI o modifica pubblica. Il candidato main ha superato separatamente 120 test; 500 assegnazioni scadute artificialmente recuperate in 1,062 secondi.'],
      ['Candidato con correzione delle tabelle', '1.569 test locali superati · 14 esclusi, incluse quattro nuove regressioni sulle tabelle', 'La prima CI ha rilevato un manifest dell’engine non aggiornato, poi rigenerato mantenendo il controllo di integrità. La correzione è separata dal pacchetto online e richiede una nuova coorte live. Nessun exploit di injection dimostrato.'],
      ['Preview privata sul vero hosting', '47 controlli superati; Apple HTTP 200 e confronto privato completato', 'Una fonte idonea rispetto al contratto; altre tre policy sospese. Record pubblici e notifiche invariati. Conservato un precedente timeout di lettura; continuità del servizio e copertura completa restano da qualificare.'],
      ['Regressione del candidato per hosting', '1.565 superati · 14 esclusi; 22 controlli locali sul server standalone generato superati', 'Verificati avvio standalone, identità HTTP/worker e privacy senza flag di attivazione. Conservati il primo errore di build online e il controllo locale corretto. Questa riga non attesta la disponibilità online.'],
      ['Controlli HTTP e worker della preview privata', '44 controlli superati su un runtime Next reale, locale e in modalità produzione', 'Verificati autenticazione, identità condivisa tra HTTP e worker e vincoli observe/silent. Le risposte HTML iniziali non dimostrano i controlli interattivi nel browser; questi controlli locali non verificano il rilascio online.'],
      ['Cattura live della privacy Apple', 'HTTP 200 · idonea rispetto al contratto revisionato · 28.124 caratteri nella preview contro 2.089 nello stabile', 'I due estrattori hanno usato la stessa risposta. Esito: confirmation_pending. Nessuna chiamata AI; policy ufficiali, baseline, storico pubblico e outbox invariati. Un testo più lungo non dimostra completezza o correttezza.'],
      ['Ripresa dopo un SIGKILL reale', 'Nuovo worker operativo dopo 91,7 secondi; attività in coda concluse e rapporto precedente conservato', 'Il processo è stato terminato dopo la conclusione della scansione live. La prova verifica persistenza della coda e scadenza dell’assegnazione al worker, non un’interruzione durante il recupero di rete. Record ufficiali ed eventi di notifica invariati.'],
      ['Suite automatica di regressione', '1.469 superati · 14 esclusi', 'Le fixture sintetiche non misurano la qualità del recupero sul catalogo reale.'],
      ['Test specifici del motore', '120 regressioni del motore + 16 controlli della campagna giornaliera', 'Un test di pianificazione con 500 record non equivale a 500 recuperi Internet riusciti.'],
      ['Build e controlli statici', 'Build di produzione e TypeScript superati; lint senza errori', 'Restano 15 warning web preesistenti; nessun audit dinamico indipendente di sicurezza è attestato.'],
      ['Flusso amministrativo', 'Approvazione e annullamento verificati su DB isolato', 'Una policy sintetica esplicitamente indicata; nessun invio agli iscritti.'],
      ['Canali di scansione manuale', '14 test dei confini superati; selettore, rapporto privato ed esportazione JSON verificati nel browser', 'Due policy sintetiche locali: una differenza di estrazione e un confronto indisponibile. Tutti i campi delle policy preservati; zero modifiche, log di controllo ufficiali o eventi di notifica. Anche testi identici lasciano la completezza da qualificare.'],
      ['Recupero del catalogo reale', '113 policy configurate · 104 indirizzi HTTP · 107 tentativi in 91 secondi', '101 indirizzi recuperati; 105 dei 109 ambiti documentali estratti. Quattro ambiti bloccati nel recupero/estrazione; 79 estrazioni hanno controlli strutturali irrisolti. Nessuna fonte approvata per completezza. Prova sul Mac, senza modelli o scritture in produzione.'],
      ['Campagna giornaliera del parser corrente', '3 date valide su 3 · 2, 4 e 5 novembre · 71,894 ore', 'Raggiunto il criterio temporale circoscritto. Ultima cattura: 12/12 HTTP 200 diretti in 39,631 secondi, senza retry, fallback o 304. Il 4 novembre: 12/12 in 46,168 secondi. Non dimostra completezza, affidabilità settimanale o capacità su 500 fonti.'],
      ['Finestra fallita conservata: 3 novembre', '11/12 fonti · esclusa dal conteggio giornaliero', 'Meta in timeout con recupero diretto e fallback HTTP/2. Restano conservati tutti i 13 tentativi e la finestra fallita di 162,566 secondi. Il successo odierno non cancella quel fallimento né aggiunge un giorno retroattivo.'],
      ['Confronto delle fonti conservate', '11/12 hash uguali al 4 novembre · nuova differenza AWS in revisione', 'Il testo AWS conservato ha una nuova data, denominazioni AWS Quick e riferimenti ad AWS assistant Free Tier nelle sezioni 50.10 e 50.13; aumento netto di 52 caratteri. Resta registrata la precedente differenza nella sezione 83. Non è interpretazione legale, approvazione di completezza o avviso pubblico di modifica.'],
      ['Osservazioni del parser precedente', '2 finestre conteggiate · 12 fonti · 31 ottobre e 1 novembre, conservate', 'Questa coorte precedente resta incompleta e appartiene al vecchio parser. Intervallo minimo osservato: 20,77 ore. Servono almeno 3 date distinte, 20 ore tra finestre e 48 ore complessive. La lingua del PDF resta da verificare.'],
      ['Simulazione del recupero massivo', '500 assegnazioni scadute · 4 processi · 0,83 secondi', 'Scadenza introdotta artificialmente in un database locale isolato. Un crash poteva lasciare attiva una scansione già conclusa: due regressioni riprodotte sono ora corrette. VPS e capacità su 500 fonti live restano da qualificare.'],
      ['Revisione del codice con modelli', 'Gemini 4 High e GLM-5.3 Max hanno revisionato candidati congelati', 'La revisione non è esecuzione né certificazione. Le correzioni successive sono state testate localmente.'],
    ],
    nextTitle: 'O2 è attiva; la prova di capacità resta subordinata ai prerequisiti.',
    nextText: 'La prova circoscritta su tre date è conclusa. Le catture giornaliere per questo criterio si fermano; la finestra fallita del 3 novembre resta esclusa e conservata. Il lavoro prosegue su annotazione indipendente della completezza, lingua e byte originali dei PDF, freschezza alla fonte, capacità reale, conservazione delle prove e recupero. L’obiettivo è fino a 500 policy al giorno; questa scala non è ancora qualificata. Un nuovo monitoraggio temporale richiede una domanda e un protocollo espliciti.',
    qualification: ['Identità e completezza delle fonti', 'Falsi cambiamenti e affermazioni non supportate', 'Copertura, retry e latenza del recupero', 'Token e costo per documento modificato', 'Crescita delle prove, backup e ripristino'],
    limits: 'OCR dei PDF scansiti, ricostruzione generale della struttura PDF, configurazione automatica dei contratti di fonte e cancellazione automatica delle prove sono fuori da questa preview. I documenti ambigui restano in revisione.',
    downloads: 'Scarica il diagramma', textVersion: 'Leggi il diagramma in forma testuale', fullSize: 'Apri a piena dimensione', newTab: 'si apre in una nuova scheda',
    tableHint: 'Scorri in orizzontale per leggere tutte le colonne. Da tastiera: seleziona l’area della tabella e usa le frecce.',
    diagramLegends: ['Fonti ufficiali, prove di lavoro private e confine di pubblicazione.', 'Verde: esiti verificati. Ambra: attesa o revisione.', 'Continua: chiavi esterne nel DB. Tratteggiata: riferimenti applicativi.'],
    related: 'Continua a esplorare', links: ['Metodo e confidence', 'Qualità e fiducia', 'Roadmap del prodotto'],
    relatedLanguage: 'Questi approfondimenti si aprono in inglese. La metodologia offre anche un selettore per la lingua italiana.',
    footerNote: 'Un resoconto pubblico di una sperimentazione. Lo stato cambierà con la registrazione di nuove prove di verifica.',
  },
};

const validationReceipts = [
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/engine-v6-held129-rendering-2026-11-22.md", en: "22 November · 129 original scopes and selective rendering", it: "22 novembre · 129 ambiti originali e rendering selettivo" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/policywatcher-demo-audit-2026-11-22.md", en: "22 November · Contract blind spots and demonstration audit", it: "22 novembre · Limiti dei contratti e audit della dimostrazione" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/engine-v6-remote133-2026-11-21.md", en: "21 November · Remote holds, redirect and cleanup checks", it: "21 novembre · Casi remoti, redirect e chiusura connessioni" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/engine-v6-failed120-2026-11-16.md", en: "16 November · Held cases and target-host trial", it: "16 novembre · Casi sospesi e prova su host remoto" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/engine-v6-google-passages-2026-11-16.md", en: "16 November · Google recovery and 500-source trial", it: "16 novembre · Recupero Google e prova su 500 fonti" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/engine-v6-evidence-fixes-2026-11-16.md", en: "16 November · Corrected checks and offline replay", it: "16 novembre · Controlli corretti e verifica offline" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/main/docs/reports/engine-v6-reconciliation-2026-11-16.md", en: "16 November · Reconciliation and ten source cases", it: "16 novembre · Riconciliazione e dieci casi per fonte" },
  { href: "https://github.com/sev7enITA/policywatcher/pull/56", en: "11 November: Fable audit, r4 fixes and remaining limits", it: "11 novembre: audit Fable, correzioni r4 e limiti residui" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/c462524d20f5c9d03bac36f7673580f72f09cd74/docs/reports/engine-v6-o2-wave2-2026-11-09.md", en: "9 November: real API results, failures and worker diagnostic", it: "9 novembre: API reali, errori e prova del worker" },
  { href: "https://github.com/sev7enITA/policywatcher/blob/a6ae28a/docs/reports/engine-v6-o2-2026-11-07.md", en: "O2 assessment: evidence, counterexamples and Gemini/GLM reviews (7 November)", it: "Assessment O2: prove, controesempi e revisioni Gemini/GLM (7 novembre)" },
];

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const lang = publicLanguage((await searchParams).lang);
  return withSocialMetadata({ title: lang === 'it' ? 'Engine 6 Preview: ricerca e prove | PolicyWatcher' : 'Engine 6 Preview: research and evidence | PolicyWatcher', description: latestResearchUpdate.summary[lang],
    alternates: languageAlternates('/engine-6-preview', lang) }, lang);
}

export default async function EnginePreviewPage({ searchParams }: Props) {
  const lang = publicLanguage((await searchParams).lang);
  const t = copy[lang];
  const sections = ['architecture', 'decision-flow', 'entities', 'validation'];
  const diagram = (name: string, alt: string, width: number, height: number) => (
    <figure className={styles.diagram}>
      <Image src={`/engine-6-preview/${name}-${lang}.svg`} alt={alt} width={width} height={height} unoptimized />
      <figcaption>
        <span>{t.diagramLegends[['architecture', 'decision-flow', 'entities'].indexOf(name)]}</span>
        <div className={styles.diagramActions}>
          <a href={`/engine-6-preview/${name}-${lang}.svg`} target="_blank" rel="noopener noreferrer" aria-label={`${t.fullSize} (${t.newTab})`}>{t.fullSize}<ArrowUpRight size={15} aria-hidden="true" /></a>
          <a href={`/engine-6-preview/${name}-${lang}.svg`} download><Download size={15} aria-hidden="true" />{t.downloads} <span className={styles.format}>SVG</span></a>
        </div>
      </figcaption>
    </figure>
  );
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd({
      '@context': 'https://schema.org', '@type': 'TechArticle',
      headline: lang === 'it' ? 'Engine 6 Preview: architettura, prove e limiti' : 'Engine 6 Preview: architecture, evidence and limits',
      description: latestResearchUpdate.summary[lang], datePublished: '2026-11-01', dateModified: latestResearchUpdate.dateModified > enginePreviewNotebookUpdatedAt ? latestResearchUpdate.dateModified : enginePreviewNotebookUpdatedAt,
      inLanguage: lang, mainEntityOfPage: localizedPublicUrl('/engine-6-preview', lang),
      author: PUBLIC_AUTHOR, publisher: PUBLIC_PUBLISHER,
      citation: [...latestResearchUpdate.evidenceLinks.filter(link => link.href.startsWith('https://github.com/')).map(link => link.href), 'https://github.com/sev7enITA/policywatcher/blob/c462524d20f5c9d03bac36f7673580f72f09cd74/docs/reports/engine-v6-o2-wave2-2026-11-09.md'],
      image: 'https://policywatcher.online/engine-6-preview/architecture-en.svg',
    }) }} />
    <PublicHeader current="roadmap" lang={lang} lockLang />
    <main className={styles.page} id="engine-preview-main">
      <div className={styles.masthead}>
        <span><FlaskConical size={16} aria-hidden="true" />{t.status}</span>
        <time dateTime={enginePreviewNotebookUpdatedAt}>{new Intl.DateTimeFormat(lang === 'it' ? 'it-IT' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(enginePreviewNotebookUpdatedAt))}</time>
        <nav aria-label={lang === 'it' ? 'Lingua della pagina' : 'Page language'}><Link href="/engine-6-preview" hrefLang="en" aria-current={lang === 'en' ? 'page' : undefined}>EN</Link><Link href="/engine-6-preview?lang=it" hrefLang="it" aria-current={lang === 'it' ? 'page' : undefined}>IT</Link></nav>
      </div>
      <header className={styles.hero}>
        <div><p className={styles.eyebrow}>{t.kicker}</p><h1>Engine <span>6</span><small>Preview</small></h1></div>
        <div className={styles.heroCopy}><h2>{t.title}</h2><p>{t.intro}</p><a href="#validation" className={styles.explore}>{lang === 'it' ? 'Leggi le ultime verifiche' : 'Read the latest verification'} <ArrowDown size={18} aria-hidden="true" /></a></div>
      </header>
      <PreviewWalkthrough lang={lang} />
      <aside className={styles.boundary}><FlaskConical size={22} aria-hidden="true" /><div><strong>{t.boundary}</strong><p>{t.boundaryText}</p><p>{t.hostingStatus}</p><a className={styles.explore} href="https://staging.policywatcher.online/admin/engine">{t.access}<ArrowUpRight size={18} aria-hidden="true" /></a><p>{t.isolation}</p></div></aside>
      <section className={styles.section} id="latest-research" aria-labelledby="latest-research-title">
        <div className={styles.sectionHeading}><p className={styles.eyebrow}>{lang === 'it' ? 'Ultimo aggiornamento di ricerca' : 'Latest research update'} / {latestResearchUpdate.datePublished}</p><h2 id="latest-research-title">{latestResearchUpdate.title[lang]}</h2><p>{latestResearchUpdate.summary[lang]}</p></div>
        <div className={styles.ledger}>{latestResearchUpdate.changes.slice(0, 3).map((item, i) => <article key={item.en}><h3>{lang === 'it' ? 'Osservazione' : 'Observation'} {i + 1}</h3><p>{item[lang]}</p></article>)}</div>
        <p className={styles.limits}>{latestResearchUpdate.boundaries[1][lang]}</p>
        <nav className={styles.sectionNav} aria-label={lang === 'it' ? 'Fonti dell’aggiornamento' : 'Research update sources'}><Link href={`/press-kit/releases/${latestResearchUpdate.slug}${lang === 'it' ? '?lang=it' : ''}`}>{lang === 'it' ? 'Leggi tutte le novità e le prove' : 'Read all progress and evidence'}</Link><a href={latestResearchUpdate.evidenceLinks[1].href}>{latestResearchUpdate.evidenceLinks[1].label[lang]}</a></nav>
      </section>
      <section className={styles.goals} aria-labelledby="preview-answers"><h2 id="preview-answers">{lang === 'it' ? 'Stabile e Preview: cosa puoi usare oggi?' : 'Stable and Preview: what can you use today?'}</h2><div>
        {(lang === 'it' ? [
          ['01', 'Quale versione è pubblica?', `PolicyWatcher ${POLICYWATCHER_VERSION} è il servizio stabile pubblico, pubblicato il 22 novembre. Mantiene lo scanner consolidato. r3 identifica la revisione della Preview privata, non una nuova release stabile.`],
          ['02', 'Posso provare Engine 6?', 'La Preview r3 richiede l’accesso amministratore nell’ambiente separato. Chiunque può consultare qui architettura, prove e limiti. Scansioni, rapporti e risultati sperimentali restano privati.'],
          ['03', 'Sono già qualificate 500 policy al giorno?', 'No. La prova locale su 500 endpoint candidati ha tentato 498 recuperi, ottenuto 383 risposte accettate e prodotto 342 estrazioni. Non includeva l’intera pipeline AI e non qualifica l’operatività completa sull’hosting.'],
        ] : [
          ['01', 'Which version is public?', `PolicyWatcher ${POLICYWATCHER_VERSION} is the stable public service, released on 22 November. It retains the established scanner. r3 identifies a private Preview revision, not a new stable release.`],
          ['02', 'Can I try Engine 6?', 'Preview r3 requires administrator access in the separate environment. Anyone can inspect the architecture, evidence and limits here. Experimental scans, reports and results remain private.'],
          ['03', 'Are 500 policies per day qualified?', 'No. The local trial on 500 candidate endpoints attempted 498 retrievals, accepted 383 responses and produced 342 extractions. It did not include the full AI pipeline and does not qualify complete hosted operation.'],
        ]).map(([n, question, answer]) => <article key={n}><span>{n}</span><h3>{question}</h3><p>{answer}</p></article>)}
      </div></section>
      <nav className={styles.sectionNav} aria-label={t.resources}><a href="https://github.com/sev7enITA/policywatcher/tree/main">{t.development}<ArrowUpRight size={16} aria-hidden="true" /></a><a href="https://github.com/sev7enITA/policywatcher/wiki">{t.wiki}<ArrowUpRight size={16} aria-hidden="true" /></a><a href="https://github.com/sev7enITA/policywatcher/tree/main/docs/reports">{t.reports}<ArrowUpRight size={16} aria-hidden="true" /></a></nav>
      <nav className={styles.sectionNav} aria-label={lang === 'it' ? 'Indice del progetto' : 'Notebook contents'}>{sections.map((id, i) => <a href={`#${id}`} key={id}><span>0{i + 1}</span>{t.nav[i]}</a>)}</nav>
      <section className={styles.goals} aria-labelledby="preview-goals"><h2 id="preview-goals">{t.promiseTitle}</h2><div>{t.goals.map(([n, title, body]) => <article key={n}><span>{n}</span><h3>{title}</h3><p>{body}</p></article>)}</div></section>
      <section className={styles.section} id="architecture" aria-labelledby="architecture-title"><div className={styles.sectionHeading}><p className={styles.eyebrow}>01 / {t.nav[0]}</p><h2 id="architecture-title">{t.architectureTitle}</h2><p>{t.architectureIntro}</p></div>
        {diagram('architecture', t.architectureAlt, 1200, 600)}
        <details className={styles.textAlternative}><summary>{t.textVersion}</summary><ol>{t.architectureSteps.map(([title, body]) => <li key={title}><strong>{title}</strong><p>{body}</p></li>)}</ol></details>
      </section>
      <section className={styles.section} id="decision-flow" aria-labelledby="flow-title"><div className={styles.sectionHeading}><p className={styles.eyebrow}>02 / {t.nav[1]}</p><h2 id="flow-title">{t.flowTitle}</h2><p>{t.flowIntro}</p></div>
        {diagram('decision-flow', t.flowAlt, 1200, 940)}
        <ol className={styles.flowText}>{t.flowSteps.map(([title, body], i) => <li key={title}><span>{i + 1}</span><div><h3>{title}</h3><p>{body}</p></div></li>)}</ol>
        <p className={styles.reviewNote}><ShieldCheck size={21} aria-hidden="true" />{t.reviewNote}</p>
        <aside className={styles.modeNote}><GitBranch size={24} aria-hidden="true" /><div><h3>{t.modeTitle}</h3><p>{t.modeText}</p></div></aside>
      </section>
      <section className={styles.section} id="entities" aria-labelledby="entities-title"><div className={styles.sectionHeading}><p className={styles.eyebrow}>03 / {t.nav[2]}</p><h2 id="entities-title">{t.erTitle}</h2><p>{t.erIntro}</p></div>
        {diagram('entities', t.erAlt, 1200, 840)}
        <figure className={styles.diagram}><Image src={`/engine-6-preview/claim-ledger-r3-${lang}.svg`} alt={lang === 'it' ? 'Schema r3: EngineClaimEvidence punta a EngineClaim con una chiave esterna; gli altri riferimenti sono applicativi. Nessuna riga creata dalla prova limitata.' : 'r3 schema: EngineClaimEvidence references EngineClaim with a foreign key; other references are application-managed. The bounded run created no rows.'} width={1200} height={430} unoptimized /><figcaption><span>{lang === 'it' ? 'Estensione r3: schema distribuito, scrittura sull’hosting ancora da qualificare.' : 'r3 extension: deployed schema, hosted writes still unqualified.'}</span><a href={`/engine-6-preview/claim-ledger-r3-${lang}.svg`} download>{t.downloads} SVG</a></figcaption></figure>
        <p className={styles.tableHint} id="entities-scroll-hint">{t.tableHint} <span aria-hidden="true">↔</span></p>
        <div className={styles.tableWrap} role="region" aria-labelledby="entities-title" aria-describedby="entities-scroll-hint" tabIndex={0}><table><caption>{t.erTitle}</caption><thead><tr><th scope="col">{t.entity}</th><th scope="col">{t.responsibility}</th><th scope="col">{t.relationship}</th></tr></thead><tbody>{t.entities.map(([entity, responsibility, relationship]) => <tr key={entity}><th scope="row">{entity}</th><td>{responsibility}</td><td>{relationship}</td></tr>)}</tbody></table></div>
      </section>
      <section className={styles.section} id="validation" aria-labelledby="validation-title">
        <nav aria-label={lang === 'it' ? 'Ricevute di verifica' : 'Verification receipts'}>
          <ul className={styles.receipts}>
            {validationReceipts.map(receipt => <li key={receipt.href}><a href={receipt.href}>{receipt[lang]}</a></li>)}
          </ul>
        </nav>
        <div className={styles.sectionHeading}><p className={styles.eyebrow}>04 / {t.nav[3]}</p><h2 id="validation-title">{t.ledgerTitle}</h2><p>{t.ledgerIntro}</p></div>
        <div className={styles.ledger}>{t.checks.map(([check, result, limit]) => <article key={check}><h3>{check}</h3><div><strong>{result}</strong><p>{limit}</p></div></article>)}</div>
        <div className={styles.qualification}><div><span className={styles.pendingLabel}>{lang === 'it' ? 'Da qualificare' : 'Qualification pending'}</span><h3>{t.nextTitle}</h3><p>{t.nextText}</p></div><ul>{t.qualification.map(item => <li key={item}>{item}</li>)}</ul></div><p className={styles.limits}>{t.limits}</p>
      </section>
      <footer className={styles.notebookFooter}><p>{t.footerNote}</p><div><nav aria-label={t.related}>{['/methodology/confidence', '/trust', '/roadmap'].map((href, i) => <Link key={href} href={href} hrefLang="en">{t.links[i]}<span className={styles.languageBadge}>EN</span><ArrowUpRight size={16} aria-hidden="true" /></Link>)}</nav><p className={styles.relatedLanguage}>{t.relatedLanguage}</p></div></footer>
    </main>
    <Footer lang={lang} lockLang />
  </>;
}
