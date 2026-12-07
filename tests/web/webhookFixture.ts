import type { ComponentProps } from 'react';
import type { TestProject } from 'vitest/node';
import type WebhookReadinessClient from '@/app/developers/webhook-readiness/WebhookReadinessClient';
import { getWebhookConformanceSuite, WEBHOOK_SIGNATURE_VERSION, WEBHOOK_TEST_VECTOR } from '@/lib/webhookVerification';

declare module 'vitest' {
  interface ProvidedContext {
    webhookReference: ComponentProps<typeof WebhookReadinessClient>;
  }
}

// The Next server supplies this public example to the browser. The Node HMAC implementation stays server-side.
export default function setup(project: TestProject) {
  project.provide('webhookReference', {
    canonicalVector: WEBHOOK_TEST_VECTOR,
    conformanceSuite: getWebhookConformanceSuite(),
    signatureVersion: WEBHOOK_SIGNATURE_VERSION,
  });
}
