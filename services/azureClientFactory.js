// services/azureClientFactory.js
//
// Returns a configured AzureOpenAI client honoring AZURE_AUTH_MODE.
//   - 'entra' / 'aad' / 'azuread' → bearer token via DefaultAzureCredential
//                                   (auto-picks Workload Identity → Managed Identity →
//                                    Env / ClientSecret → AzureCli, etc.)
//   - anything else (default)     → API key (legacy behavior)
//
// The token-provider path is what the OpenAI SDK calls `azureADTokenProvider`.

const { AzureOpenAI } = require('openai');
const config = require('../config/config');

let cachedTokenProvider = null;

function isEntraMode() {
  const mode = String(process.env.AZURE_AUTH_MODE || '').trim().toLowerCase();
  return mode === 'entra' || mode === 'aad' || mode === 'azuread';
}

function getScope() {
  return (
    process.env.AZURE_ENTRA_SCOPE ||
    'https://cognitiveservices.azure.com/.default'
  );
}

function buildTokenProvider() {
  if (cachedTokenProvider) return cachedTokenProvider;

  // Lazy require so installs without @azure/identity (key-mode only) still work.
  const { DefaultAzureCredential, getBearerTokenProvider } = require('@azure/identity');

  const credential = new DefaultAzureCredential();
  cachedTokenProvider = getBearerTokenProvider(credential, getScope());
  return cachedTokenProvider;
}

/**
 * Create an AzureOpenAI client. In Entra mode no apiKey is sent.
 * Throws if required Azure config (endpoint, deployment, apiVersion) is missing.
 */
function createAzureOpenAIClient() {
  const endpoint = config.azure.endpoint;
  const deployment = config.azure.deploymentName;
  const apiVersion = config.azure.apiVersion;

  if (!endpoint || !deployment || !apiVersion) {
    throw new Error(
      'Azure OpenAI configuration incomplete: endpoint, deploymentName, and apiVersion are required'
    );
  }

  if (isEntraMode()) {
    return new AzureOpenAI({
      endpoint,
      deployment,
      apiVersion,
      azureADTokenProvider: buildTokenProvider(),
    });
  }

  return new AzureOpenAI({
    apiKey: config.azure.apiKey,
    endpoint,
    deployment,
    apiVersion,
  });
}

/**
 * Acquire a bearer token directly (used by health checks that bypass the SDK).
 * Returns null when not in Entra mode.
 */
async function getBearerToken() {
  if (!isEntraMode()) return null;
  const provider = buildTokenProvider();
  return provider();
}

module.exports = {
  isEntraMode,
  getScope,
  createAzureOpenAIClient,
  getBearerToken,
};
