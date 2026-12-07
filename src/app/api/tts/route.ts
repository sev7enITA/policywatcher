import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { cleanTextForSpeech, MAX_TTS_INPUT_CHARS } from '@/lib/ttsText';
import { readBoundedJsonObject } from '@/lib/requestBody';

export const TTS_MAX_BODY_BYTES = 32 * 1024;
// The speech request contains at most 5,000 spoken characters. Bound the encoded provider response.
const MAX_PROVIDER_AUDIO_JSON_BYTES = 32 * 1024 * 1024;

/**
 * PolicyWatcher - Text-to-Speech API
 *
 * @route POST /api/tts
 *
 * Converts text to natural-sounding speech using Google Cloud Text-to-Speech API.
 * Strips markdown formatting for clean spoken output. Supports English and Italian
 * with Google Neural2 voices.
 *
 * @auth    None (public endpoint).
 * @rateLimit 10 requests / hour per IP (TTS incurs API cost).
 *
 * @body {{ text: string, lang?: 'en' | 'it' }}
 * @returns Binary `audio/mpeg` stream, or a JSON error object.
 */
export async function POST(request: NextRequest) {
  // Rate limit: TTS costs API money. 10/hour per IP.
  const limited = rateLimit(request, {
    intervalMs: 60 * 60 * 1000,
    max: 10,
    name: 'tts',
  });
  if (limited) return limited;

  try {
    const parsedBody = await readBoundedJsonObject(request, TTS_MAX_BODY_BYTES, { allowedFields: ['text', 'lang'] });
    if (!parsedBody.ok) {
      return NextResponse.json(
        { error: parsedBody.reason === 'body_too_large' ? 'Payload too large.' : 'Invalid JSON body.' },
        { status: parsedBody.reason === 'body_too_large' ? 413 : 400 },
      );
    }

    const { text, lang = 'en' } = parsedBody.value;

    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'Missing "text" parameter.' }, { status: 400 });
    }
    if (text.length > MAX_TTS_INPUT_CHARS) {
      return NextResponse.json(
        { error: `Text must not exceed ${MAX_TTS_INPUT_CHARS} characters.` },
        { status: 400 },
      );
    }
    if (lang !== 'en' && lang !== 'it') {
      return NextResponse.json({ error: 'Unsupported language.' }, { status: 400 });
    }

    const apiKey = process.env.GOOGLE_TTS_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Text-to-speech is not configured.' },
        { status: 503 }
      );
    }

    // Clean markdown artifacts using a bounded linear parser.
    const cleanText = cleanTextForSpeech(text);

    // Select natural-sounding Neural2 voices
    const voiceConfig = lang === 'it'
      ? { languageCode: 'it-IT', name: 'it-IT-Neural2-A' }
      : { languageCode: 'en-US', name: 'en-US-Neural2-F' };

    const ttsPayload = {
      input: { text: cleanText },
      voice: {
        ...voiceConfig,
        ssmlGender: 'FEMALE',
      },
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate: 1.0,
        pitch: 0,
        effectsProfileId: ['small-bluetooth-speaker-class-device'],
      },
    };

    const ttsResponse = await fetch(
      `https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ttsPayload),
      }
    );

    if (!ttsResponse.ok) {
      console.error('Google TTS API error:', ttsResponse.status);

      // If TTS API is not enabled or key doesn't have permission, return a clear message
      if (ttsResponse.status === 403 || ttsResponse.status === 401) {
        return NextResponse.json(
          {
            error: 'TTS API not enabled or key lacks permission. Enable "Cloud Text-to-Speech API" in Google Cloud Console.',
            fallback: true,
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: `TTS API error: ${ttsResponse.status}` },
        { status: 502 }
      );
    }

    const data = await readBoundedJsonObject(ttsResponse, MAX_PROVIDER_AUDIO_JSON_BYTES);
    const audio = data.ok ? data.value.audioContent : null;
    if (typeof audio !== 'string' || !audio.length || audio.length % 4 !== 0) {
      return NextResponse.json({ error: 'Invalid audio response.' }, { status: 502 });
    }
    const audioBuffer = Buffer.from(audio, 'base64');
    if (!audioBuffer.length || audioBuffer.toString('base64') !== audio) {
      return NextResponse.json({ error: 'Invalid audio response.' }, { status: 502 });
    }

    return new Response(audioBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': audioBuffer.length.toString(),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('TTS route error:', error instanceof Error ? error.message : 'unknown_error');
    return NextResponse.json(
      { error: 'TTS processing failed.' },
      { status: 500 }
    );
  }
}
