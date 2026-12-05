import { getAgentGatewayOpenApi } from '../src/lib/agentGateway';
import { getEnterpriseOpenApiDocument } from '../src/lib/enterpriseOpenApi';

const contracts = [
  getAgentGatewayOpenApi(),
  getEnterpriseOpenApiDocument({ NODE_ENV: 'test' }),
];

for (const contract of contracts) {
  console.log(`## ${contract.info.title}\n`);
  for (const [path, methods] of Object.entries(contract.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (typeof operation === 'object' && operation && 'operationId' in operation) {
        const summary = 'summary' in operation ? operation.summary : operation.operationId;
        console.log(`- **${method.toUpperCase()}** \`${path}\` · ${summary}`);
      }
    }
  }
  console.log();
}
