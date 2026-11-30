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

import React, { useCallback, useRef } from 'react';

import { ErrorBoundary } from '@lowdefy/block-utils';
import { IconProvider, useDarkMode, useLocale } from '@lowdefy/client';
import { StyleProvider } from '@ant-design/cssinjs';
import { App as AntdApp, theme as antdTheme } from 'antd';
import { XProvider } from '@ant-design/x';

import { appStorageKey, serializer } from '@lowdefy/helpers';

import antdLocaleLoaders from '../build/i18n/antdLocales.js';
import appMeta from '../build/appMeta.json';
import antdXLocaleLoaders from '../build/i18n/antdXLocales.js';
import dayjsLocaleMap from '../build/i18n/dayjsLocales.js';
import rawLoggerConfig from '../build/logger.json';
import Auth from '../lib/client/auth/Auth.jsx';
import createLogUsage from '../lib/client/createLogUsage.js';
import getCspNonce from '../lib/client/getCspNonce.js';
import initSentryClient from '../lib/client/sentry/initSentryClient.js';
import setSentryUser from '../lib/client/sentry/setSentryUser.js';
import Page from './Page.jsx';

// Deserialize to restore arrays (e.g. sentry.userFields) from ~arr markers.
const loggerConfig = serializer.deserialize(rawLoggerConfig);

// antd and antd X put this nonce on the style tags they add, so the page's
// Content-Security-Policy applies them. Empty (no nonce) when the policy is off.
const csp = { nonce: getCspNonce() };

function ThemeTokenResolver({ lowdefyRef, children }) {
  const { token } = antdTheme.useToken();
  if (!lowdefyRef.current.theme) {
    lowdefyRef.current.theme = {};
  }
  lowdefyRef.current.theme._resolvedAntdToken = token;
  return children;
}

function App({ config }) {
  const { rootConfig, user } = config;

  // Sentry DSN arrives at runtime via the embedded config (the server reads
  // SENTRY_DSN per process) — no build-time env inlining.
  initSentryClient({
    sentryDsn: config.sentryDsn,
    sentryConfig: loggerConfig.sentry,
  });

  const usageDataRef = useRef({});
  const lowdefyRef = useRef({
    // Sent with every request and endpoint call so the server can refuse a call
    // to a request or endpoint the current build no longer has, and the tab
    // knows when to move onto a newer build (@lowdefy/client-core request.js).
    buildId: appMeta.buildId,
    eventCallback: createLogUsage({ basePath: config.basePath ?? '', usageDataRef }),
  });
  if (rootConfig?.theme) {
    lowdefyRef.current.theme = rootConfig.theme;
  }

  // Device preferences, kept per app (the same key the HTML template's dark mode script reads).
  const storageScope = { basePath: config.basePath ?? '', slug: rootConfig.lowdefyApp?.slug };
  const { algorithm, token, components } = useDarkMode({
    antd: lowdefyRef.current.theme?.antd,
    configDarkMode: lowdefyRef.current.theme?.darkMode,
    storageKey: appStorageKey({ ...storageScope, name: 'lowdefy_darkMode' }),
  });

  const {
    active: activeLocale,
    antdLocale,
    antdXLocale,
  } = useLocale({
    i18n: rootConfig?.i18n,
    antdLocaleLoaders,
    antdXLocaleLoaders,
    dayjsLocaleMap,
    storageKey: appStorageKey({ ...storageScope, name: 'lowdefy_locale' }),
  });

  if (rootConfig?.i18n?.defaultLocale) {
    lowdefyRef.current.i18n = { ...rootConfig.i18n, active: activeLocale };
  }

  const {
    lightToken: _lightToken,
    darkToken: _darkToken,
    lightComponents: _lightComponents,
    darkComponents: _darkComponents,
    ...antdConfig
  } = lowdefyRef.current.theme?.antd ?? {};

  const handleError = useCallback((error) => {
    if (lowdefyRef.current?._internal?.handleError) {
      lowdefyRef.current._internal.handleError(error);
    } else {
      console.error(error);
    }
  }, []);

  // XProvider extends antd's ConfigProvider; merging antd + antd-X locale packs
  // gives X components (Bubble, Sender, Conversations, ...) their built-in strings
  // alongside antd's. antd X ships only en_US + zh_CN; other locales fall back
  // to en_US for X-native strings.
  const mergedLocale =
    antdLocale || antdXLocale ? { ...(antdLocale ?? {}), ...(antdXLocale ?? {}) } : undefined;

  return (
    <StyleProvider layer>
      <XProvider
        csp={csp}
        locale={mergedLocale}
        form={
          antdLocale?.Form?.defaultValidateMessages
            ? { validateMessages: antdLocale.Form.defaultValidateMessages }
            : undefined
        }
        theme={{
          ...antdConfig,
          token,
          components,
          cssVar: { key: 'lowdefy' },
          hashed: false,
          algorithm,
        }}
      >
        {/* Message, Notification and ConfirmModal render in the App.useApp()
            holders here, above the Client's icon provider. */}
        <IconProvider icons={rootConfig.theme.icons}>
          <AntdApp>
            <ThemeTokenResolver lowdefyRef={lowdefyRef}>
              <ErrorBoundary fullPage onError={handleError}>
                <Auth user={user}>
                  {(auth) => {
                    usageDataRef.current.user = auth.user?.id;
                    // Set Sentry user context when auth changes
                    setSentryUser({
                      user: auth.user,
                      sentryConfig: loggerConfig.sentry,
                    });
                    return <Page auth={auth} config={config} lowdefy={lowdefyRef.current} />;
                  }}
                </Auth>
              </ErrorBoundary>
            </ThemeTokenResolver>
          </AntdApp>
        </IconProvider>
      </XProvider>
    </StyleProvider>
  );
}

export default App;
