/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

import addNonceToElements from './csp/addNonceToElements.js';
import buildEndpointResult from './response/buildEndpointResult.js';
import callAgent from './routes/agent/callAgent.js';
import callEndpoint from './routes/endpoints/callEndpoint.js';
import getEndpointConfig from './routes/endpoints/getEndpointConfig.js';
import callRequest from './routes/request/callRequest.js';
import createApiContext from './context/createApiContext.js';
import createAppleAppSiteAssociation from './routes/mobile/createAppleAppSiteAssociation.js';
import createAsMetadataHandler from './routes/auth/createAsMetadataHandler.js';
import createAssetLinks from './routes/mobile/createAssetLinks.js';
import createChannelRegistry from './routes/websocket/createChannelRegistry.js';
import createContentSecurityPolicy from './csp/createContentSecurityPolicy.js';
import createInjectedApiContext from './context/createInjectedApiContext.js';
import createMcpServer from './routes/mcp/createMcpServer.js';
import createRequestSignal from './context/createRequestSignal.js';
import createSystemContext from './context/createSystemContext.js';
import createWebSocketConnection from './routes/websocket/createWebSocketConnection.js';
import createWireProjection from './response/createWireProjection.js';
import getAuthStrategies from './routes/auth/strategies/getAuthStrategies.js';
import getBetterAuth from './routes/auth/getBetterAuth.js';
import { MCP_OAUTH_SCOPES } from './routes/auth/getBetterAuthConfig.js';
import handleAuthRequest from './routes/auth/handleAuthRequest.js';
import handleMobileSignIn from './routes/auth/mobile/handleMobileSignIn.js';
import handleMobileSignInCallback from './routes/auth/mobile/handleMobileSignInCallback.js';
import {
  getAsIssuer,
  getMcpResourceMetadataUri,
  getMcpResourceUri,
} from './routes/mcp/getMcpUri.js';
import getMcpResourceBinding, {
  registerMcpResourceBinding,
} from './routes/mcp/getMcpResourceBinding.js';
import { ensureMcpOauthResource } from './routes/mcp/oauthResourceLifecycle.js';
import getHomeAndMenus from './routes/rootConfig/getHomeAndMenus.js';
import getMobileRootConfig from './routes/mobile/getMobileRootConfig.js';
import getPageConfig from './routes/page/getPageConfig.js';
import getRootConfig from './routes/rootConfig/getRootConfig.js';
import getViewHosts from './routes/mcp/getViewHosts.js';
import isSameOriginRequest from './context/isSameOriginRequest.js';
import isWebSocketOriginAllowed from './context/isWebSocketOriginAllowed.js';
import logClientError from './routes/log/logClientError.js';
import mintViewSession from './routes/auth/view/mintViewSession.js';
import normalizeInjectedCaller from './context/normalizeInjectedCaller.js';
import parseRequestBody from './context/parseRequestBody.js';
import redactErrorResponse from './response/redactErrorResponse.js';
import redactResponse from './response/redactResponse.js';
import resolveAuthentication from './context/resolveAuthentication.js';
import resolvePinnedOrganization from './routes/auth/organizations/resolvePinnedOrganization.js';
import resolveTenantPreflight, {
  getTenantIntegrityStatus,
} from './routes/connections/resolveTenantPreflight.js';
import forwardScheduledEndpoint from './routes/endpoints/forwardScheduledEndpoint.js';
import acceptDetachedEndpoint from './routes/endpoints/acceptDetachedEndpoint.js';
import resolveDetachedSigningKey from './routes/endpoints/resolveDetachedSigningKey.js';
import runDetachedEndpoint from './routes/endpoints/runDetachedEndpoint.js';
import runLinkEndpoint from './routes/endpoints/runLinkEndpoint.js';
import runWebhookEndpoint from './routes/endpoints/runWebhookEndpoint.js';
import runScheduledEndpoint from './routes/endpoints/runScheduledEndpoint.js';
import darkModeScript from './html/darkModeScript.js';
import layerOrderScript from './html/layerOrderScript.js';
import logMcpViews from './routes/mcp/logMcpViews.js';

export {
  addNonceToElements,
  buildEndpointResult,
  callAgent,
  callEndpoint,
  getEndpointConfig,
  callRequest,
  createApiContext,
  createAppleAppSiteAssociation,
  createAsMetadataHandler,
  createAssetLinks,
  createChannelRegistry,
  createContentSecurityPolicy,
  createInjectedApiContext,
  createMcpServer,
  createRequestSignal,
  createSystemContext,
  createWebSocketConnection,
  createWireProjection,
  ensureMcpOauthResource,
  getAsIssuer,
  getAuthStrategies,
  getBetterAuth,
  MCP_OAUTH_SCOPES,
  getHomeAndMenus,
  getMobileRootConfig,
  handleAuthRequest,
  handleMobileSignIn,
  handleMobileSignInCallback,
  getMcpResourceBinding,
  getMcpResourceMetadataUri,
  getMcpResourceUri,
  registerMcpResourceBinding,
  getPageConfig,
  getRootConfig,
  getViewHosts,
  isSameOriginRequest,
  isWebSocketOriginAllowed,
  logClientError,
  mintViewSession,
  normalizeInjectedCaller,
  parseRequestBody,
  redactErrorResponse,
  redactResponse,
  resolveAuthentication,
  resolvePinnedOrganization,
  getTenantIntegrityStatus,
  resolveTenantPreflight,
  forwardScheduledEndpoint,
  acceptDetachedEndpoint,
  resolveDetachedSigningKey,
  runDetachedEndpoint,
  runLinkEndpoint,
  runWebhookEndpoint,
  runScheduledEndpoint,
  darkModeScript,
  layerOrderScript,
  logMcpViews,
};
