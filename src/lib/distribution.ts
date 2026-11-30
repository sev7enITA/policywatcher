import distribution from './distribution.json';

// Only the packaging step selects a public candidate. Runtime flags cannot
// convert an existing private archive into a public engine.
function readChannel(channel: string): 'private-preview' | 'public-engine' {
  if (channel === 'private-preview' || channel === 'public-engine') return channel;
  throw new Error('unknown_distribution_channel');
}

export const POLICYWATCHER_DISTRIBUTION_CHANNEL = readChannel(distribution.channel);
