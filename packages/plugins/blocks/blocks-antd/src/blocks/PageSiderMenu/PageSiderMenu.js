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

import React, { useState, useEffect } from 'react';
import { get, mergeObjects, type } from '@lowdefy/helpers';
import { withBlockDefaults } from '@lowdefy/block-utils';

import Affix from '../Affix/Affix.js';
import Breadcrumb from '../Breadcrumb/Breadcrumb.js';
import Button from '../Button/Button.js';
import Content from '../Content/Content.js';
import Footer from '../Footer/Footer.js';
import Header from '../Header/Header.js';
import Layout from '../Layout/Layout.js';
import Menu from '../Menu/Menu.js';
import MobileMenu from '../MobileMenu/MobileMenu.js';
import Sider from '../Sider/Sider.js';
import {
  getDarkMode,
  renderHeaderActions,
  registerDarkModeMethod,
  registerLocaleMethod,
} from '../headerActions.js';
import getDefaultLogoUrl from '../getDefaultLogoUrl.js';
import getPageSpacing from '../getPageSpacing.js';
import withPageTheme from '../withPageTheme.js';

function getSiderStorageKey({ methods, properties }) {
  return methods.getAppStorageKey(`lf-${properties.siderStorageKey ?? 'sider'}-open`);
}

function getInitialSiderState({ methods, properties }) {
  const storageKey = getSiderStorageKey({ methods, properties });
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // localStorage unavailable (SSR, privacy mode)
  }
  return !properties.sider?.initialCollapsed;
}

function writeSiderState({ methods, properties, open }) {
  const storageKey = getSiderStorageKey({ methods, properties });
  try {
    localStorage.setItem(storageKey, String(open));
  } catch {
    // localStorage unavailable
  }
}

function PageSiderMenu({
  apiBase,
  basePath,
  blockId,
  classNames = {},
  components: { Icon, Link, ShortcutBadge },
  events,
  content,
  menus,
  methods,
  pageId,
  properties,
  styles = {},
}) {
  const spacing = getPageSpacing({ padding: properties.padding });
  const [openSiderState, setSiderOpen] = useState(() =>
    getInitialSiderState({ methods, properties })
  );
  useEffect(() => {
    registerDarkModeMethod(methods);
    registerLocaleMethod(methods);
    methods.registerMethod('toggleSiderOpen', () => {
      const next = !openSiderState;
      methods._setSiderOpen({ open: next });
      setSiderOpen(next);
      writeSiderState({ methods, properties, open: next });
    });
    methods.registerMethod('setSiderOpen', ({ open }) => {
      methods._setSiderOpen({ open });
      setSiderOpen(open);
      writeSiderState({ methods, properties, open });
    });
  });

  return (
    <Layout
      blockId={blockId}
      components={{ Icon, Link, ShortcutBadge }}
      events={events}
      properties={{}}
      styles={{
        element: mergeObjects([{ minHeight: '100vh' }, styles.element]),
      }}
      content={{
        content: () => (
          <>
            <Header
              blockId={`${blockId}_header`}
              components={{ Icon, Link, ShortcutBadge }}
              classNames={{ element: classNames.header }}
              events={events}
              properties={{}}
              styles={{
                element: mergeObjects([
                  {
                    background: 'var(--ant-color-bg-container)',
                    flexDirection: 'row-reverse',
                    borderBottom: '1px solid var(--ant-color-border)',
                  },
                  styles.header,
                ]),
              }}
              content={{
                content: () => (
                  <>
                    <div className="flex flex-auto items-center justify-end">
                      {content.header &&
                        content.header(
                          mergeObjects([
                            { width: 'auto', alignItems: 'center', flexWrap: 'nowrap' },
                            styles.headerContent,
                          ])
                        )}
                      {renderHeaderActions({
                        blockId,
                        classNames,
                        styles,
                        properties,
                        methods,
                        events,
                        components: { Icon, Link, ShortcutBadge },
                        iconsColor: properties.iconsColor,
                      })}
                      <MobileMenu
                        classNames={{ element: classNames.mobileMenu ?? 'block lg:hidden pl-4' }}
                        styles={{ element: styles.mobileMenu }}
                        blockId={`${blockId}_mobile_menu`}
                        components={{ Icon, Link, ShortcutBadge }}
                        apiBase={apiBase}
                        basePath={basePath}
                        events={events}
                        methods={methods}
                        menus={menus}
                        pageId={pageId}
                        properties={mergeObjects([
                          { mode: 'inline' },
                          properties.menu,
                          properties.menuMd,
                        ])}
                        rename={{
                          methods: {
                            toggleOpen: 'toggleMobileMenuOpen',
                            setOpen: 'setMobileMenuOpen',
                          },
                          events: {
                            onClose: 'onMobileMenuClose',
                            onOpen: 'onMobileMenuOpen',
                          },
                        }}
                      />
                    </div>
                    <Link home={true}>
                      <picture>
                        <source
                          media={`(min-width:${properties.logo?.breakpoint ?? 577}px)`}
                          srcSet={
                            properties.logo?.src ??
                            getDefaultLogoUrl({ apiBase, darkMode: getDarkMode(), square: false })
                          }
                        />
                        <img
                          src={
                            properties.logo?.srcMobile ??
                            properties.logo?.src ??
                            getDefaultLogoUrl({ apiBase, darkMode: getDarkMode(), square: true })
                          }
                          alt={properties.logo?.alt ?? 'Lowdefy'}
                          className={
                            classNames.logo ??
                            'shrink w-10 max-w-none min-[577px]:w-[130px] mx-1.5 sm:mx-2.5 md:mx-4'
                          }
                          style={styles.logo}
                        />
                      </picture>
                    </Link>
                  </>
                ),
              }}
            />
            <Layout
              blockId={`${blockId}_layout`}
              components={{ Icon, Link, ShortcutBadge }}
              events={events}
              properties={{ hasSider: true, ...properties.layout }}
              styles={{ element: styles.layout }}
              classNames={{ element: classNames.layout }}
              content={{
                content: () => (
                  <>
                    <Sider
                      blockId={`${blockId}_sider`}
                      components={{ Icon, Link, ShortcutBadge }}
                      events={events}
                      methods={methods}
                      properties={{
                        ...(properties.sider ?? {}),
                        initialCollapsed: !openSiderState,
                      }}
                      classNames={{
                        element: classNames.sider ?? 'hidden lg:block',
                        body: classNames.siderBody,
                      }}
                      styles={{
                        element: mergeObjects([
                          { borderInlineEnd: '1px solid var(--ant-color-border)' },
                          styles.sider,
                        ]),
                        body: styles.siderBody,
                      }}
                      onCollapse={() => methods.toggleSiderOpen()}
                      rename={{
                        methods: {
                          toggleOpen: '_toggleSiderOpen',
                          setOpen: '_setSiderOpen',
                        },
                      }}
                      content={{
                        content: () => (
                          <div
                            style={{
                              display: 'flex',
                              height: '100%',
                              flexDirection: 'column',
                            }}
                          >
                            <Menu
                              blockId={`${blockId}_menu`}
                              journeyMarks={false}
                              components={{ Icon, Link, ShortcutBadge }}
                              apiBase={apiBase}
                              basePath={basePath}
                              classNames={{ element: classNames.menu ?? 'hidden lg:block' }}
                              events={events}
                              methods={methods}
                              menus={menus}
                              pageId={pageId}
                              properties={mergeObjects([
                                { mode: 'inline' },
                                properties.menu,
                                properties.menuLg,
                              ])}
                              styles={{ element: styles.menu }}
                              rename={{
                                events: {
                                  onClick: 'onMenuItemClick',
                                  onSelect: 'onMenuItemSelect',
                                  onToggleMenuGroup: 'onToggleMenuGroup',
                                },
                              }}
                            />
                            <div style={{ flex: '1 0 auto' }}>
                              {content.sider && content.sider()}
                            </div>
                            {!get(properties, 'sider.hideToggleButton') && (
                              <Affix
                                blockId={`${blockId}_toggle_sider_affix`}
                                components={{ Icon, Link, ShortcutBadge }}
                                events={events}
                                properties={{ offsetBottom: 0 }}
                                methods={methods}
                                rename={{
                                  events: {
                                    onChange: 'onChangeToggleSiderAffix',
                                  },
                                }}
                                content={{
                                  content: () => (
                                    <Button
                                      blockId={`${blockId}_toggle_sider`}
                                      components={{ Icon, Link, ShortcutBadge }}
                                      events={events}
                                      properties={{
                                        hideTitle: true,
                                        color: 'default',
                                        variant: 'filled',
                                        block: true,
                                        icon: {
                                          name: openSiderState
                                            ? 'sidebar-collapse'
                                            : 'sidebar-expand',
                                        },
                                        ...(properties.toggleSiderButton ?? {}),
                                      }}
                                      methods={methods}
                                      onClick={() => methods.toggleSiderOpen()}
                                      rename={{
                                        events: {
                                          onClick: 'onToggleSider',
                                        },
                                      }}
                                    />
                                  ),
                                }}
                              />
                            )}
                          </div>
                        ),
                      }}
                    />
                    {/* The footer is a sibling of the content, as in PageHeaderMenu, so it sits below the
                        page padding and the content grows to push it to the bottom of the viewport. */}
                    <Layout
                      blockId={`${blockId}_main`}
                      components={{ Icon, Link, ShortcutBadge }}
                      events={events}
                      properties={{}}
                      styles={{ element: { minWidth: 0 } }}
                      content={{
                        content: () => (
                          <>
                            <Content
                              blockId={`${blockId}_content`}
                              components={{ Icon, Link, ShortcutBadge }}
                              classNames={{ element: classNames.content }}
                              events={events}
                              properties={properties.content ?? {}}
                              styles={{
                                element: mergeObjects([
                                  {
                                    padding: spacing.content,
                                    minWidth: 0,
                                  },
                                  styles.content,
                                ]),
                              }}
                              content={{
                                content: () => (
                                  <>
                                    {!type.isNone(properties.breadcrumb) ? (
                                      <Breadcrumb
                                        blockId={`${blockId}_breadcrumb`}
                                        apiBase={apiBase}
                                        basePath={basePath}
                                        components={{ Icon, Link, ShortcutBadge }}
                                        classNames={{ element: classNames.breadcrumb }}
                                        events={events}
                                        methods={methods}
                                        properties={properties.breadcrumb}
                                        styles={{
                                          element: mergeObjects([
                                            spacing.breadcrumb,
                                            styles.breadcrumb,
                                          ]),
                                        }}
                                        rename={{
                                          events: {
                                            onClick: 'onBreadcrumbClick',
                                          },
                                        }}
                                      />
                                    ) : (
                                      spacing.spacerClassName && (
                                        <div className={spacing.spacerClassName} />
                                      )
                                    )}
                                    {content.content && content.content()}
                                  </>
                                ),
                              }}
                            />
                            {content.footer && (
                              <Footer
                                blockId={`${blockId}_footer`}
                                components={{ Icon, Link, ShortcutBadge }}
                                classNames={{ element: classNames.footer }}
                                events={events}
                                properties={properties.footer}
                                styles={{
                                  element: styles.footer,
                                }}
                                content={{
                                  content: () => content.footer(),
                                }}
                              />
                            )}
                          </>
                        ),
                      }}
                    />
                  </>
                ),
              }}
            />
          </>
        ),
      }}
    />
  );
}

export default withBlockDefaults(withPageTheme(PageSiderMenu));
