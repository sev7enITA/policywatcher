import { memoryPilotEnabled } from '@/lib/memoryPolicyChange';
import { memoryPolicyPilot } from '@/lib/memoryPolicyPilot';

export const dynamic = 'force-dynamic';

export function GET() {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
  return memoryPilotEnabled()
    ? Response.json(memoryPolicyPilot().signal, { headers })
    : new Response(null, { status: 404, headers });
}
