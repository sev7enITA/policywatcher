function optionalDocumentCount(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('invalid_chat_context_count');
  return value;
}

export function parsePolicyChatReply(value: unknown) {
  if (!value || typeof value !== 'object' || !('answer' in value) || typeof value.answer !== 'string' || !value.answer.trim()) {
    throw new Error('invalid_chat_answer');
  }
  return {
    answer: value.answer,
    contextPoliciesCount: optionalDocumentCount('contextPoliciesCount' in value ? value.contextPoliciesCount : undefined),
    availablePoliciesCount: optionalDocumentCount('availablePoliciesCount' in value ? value.availablePoliciesCount : undefined),
  };
}
