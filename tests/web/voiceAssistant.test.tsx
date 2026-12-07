import { afterEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import LiveAssistant from '@/components/LiveAssistant';
import { renderPage } from './render';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('sends a transcribed question, falls back to local speech after a provider failure and releases the dialog on Escape', async () => {
  const instances: BrowserRecognition[] = [];
  class BrowserRecognition {
    lang = '';
    onstart?: () => void;
    onend?: () => void;
    onresult?: (event: { results: { transcript: string }[][] }) => void;
    constructor() { instances.push(this); }
    start() { this.onstart?.(); }
    stop() { this.onend?.(); }
  }
  vi.stubGlobal('SpeechRecognition', BrowserRecognition);
  const localSpeech = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak: localSpeech, cancel: vi.fn(), getVoices: () => [] });
  const answer = 'Updated retention is thirty days.';
  const request = vi.spyOn(window, 'fetch').mockImplementation(async input =>
    String(input).includes('/tts') ? Response.json({ fallback: true }, { status: 503 }) : Response.json({ answer, contextPoliciesCount: 1, availablePoliciesCount: 2 }));
  const closed = vi.fn();
  renderPage(<LiveAssistant companies={[]} documentTypes={['privacy']} lang="en" onClose={closed} />);
  const mic = page.getByRole('button', { name: 'Record voice question' });
  await mic.click();
  await expect.element(page.getByText('Listening... speak now')).toBeVisible();
  expect(instances[0]?.lang).toBe('en-US');
  instances[0]?.onresult?.({ results: [[{ transcript: 'Which privacy terms changed?' }]] });
  await expect.element(page.getByRole('log')).toHaveTextContent(answer);
  await expect.poll(() => localSpeech.mock.calls.length).toBe(1);
  expect(localSpeech.mock.calls[0][0]).toMatchObject({ text: answer, lang: 'en-US' });
  expect(JSON.parse(String(request.mock.calls[0][1]?.body)).question).toBe('Which privacy terms changed?');
  const input = page.getByPlaceholder('Ask a question about policies...');
  await input.fill('Which source is listed?');
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => localSpeech.mock.calls.length).toBe(2);
  expect(request.mock.calls.filter(([url]) => String(url).includes('/tts'))).toHaveLength(1);
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => closed.mock.calls.length).toBe(1);
});
