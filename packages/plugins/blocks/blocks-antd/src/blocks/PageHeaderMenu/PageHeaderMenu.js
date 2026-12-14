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

import React, { useEffect } from 'react';
import { mergeObjects, type } from '@lowdefy/helpers';
import { withBlockDefaults } from '@lowdefy/block-utils';

import Breadcrumb from '../Breadcrumb/Breadcrumb.js';
import Content from '../Content/Content.js';
import Footer from '../Footer/Footer.js';
import Header from '../Header/Header.js';
import Layout from '../Layout/Layout.js';
import Menu from '../Menu/Menu.js';
import MobileMenu from '../MobileMenu/MobileMenu.js';
import {
  getDarkMode,
  renderHeaderActions,
  registerDarkModeMethod,
  registerLocaleMethod,
} from '../headerActions.js';
import getDefaultLogoUrl from '../getDefaultLogoUrl.js';
import getPageSpacing from '../getPageSpacing.js';
import withPageTheme from '../withPageTheme.js';

function PageHeaderMenu({
  apiBase,
  basePath,
  blockId,
  classNames = {},
  components: { Icon, Link, ShortcutBadge },
  content,
  events,
  menus,
  methods,
  pageId,
  properties,
  styles = {},
}) {
  const spacing = getPageSpacing({ padding: properties.padding });
  useEffect(() => {
    registerDarkModeMethod(methods);
    registerLocaleMethod(methods);
  });

  return (
    <Layout
      blockId={blockId}
      events={events}
      components={{ Icon, Link, ShortcutBadge }}
      properties={{}}
      styles={{
        element: mergeObjects([{ minHeight: '100vh' }, styles.element]),
      }}
      content={{
        content: () => (
          <>
            <Header
              blockId={`${blockId}_header`}
              events={events}
              components={{ Icon, Link, ShortcutBadge }}
              classNames={{ element: classNames.header }}
              properties={{}}
              styles={{
                element: mergeObjects([
                  {
                    background: 'var(--ant-color-bg-container)',
                    borderBottom: '1px solid var(--ant-color-border)',
                  },
                  styles.header,
                ]),
              }}
              content={{
                content: () => (
                  <>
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
                            'mx-1.5 sm:mx-2.5 md:mx-4 lg:mx-[30px] shrink w-10 max-w-none min-[577px]:w-[130px]'
                          }
                          style={styles.logo}
                        />
                      </picture>
                    </Link>
                    <div className="flex flex-auto items-center justify-end">
                      <div className="hidden lg:flex flex-auto">
                        <Menu
                          blockId={`${blockId}_menu`}
                          journeyMarks={false}
                          apiBase={apiBase}
                          basePath={basePath}
                          components={{ Icon, Link, ShortcutBadge }}
                          classNames={{ element: classNames.menu }}
                          events={events}
                          methods={methods}
                          menus={menus}
                          pageId={pageId}
                          properties={mergeObjects([
                            {
                              mode: 'horizontal',
                              collapsed: false,
                            },
                            properties.menu,
                            properties.menuLg,
                          ])}
                          styles={{
                            // Size the menu's line box to the header height minus its 1px bottom
                            // border, so the active item's underline lands exactly on that border
                            // (antd offsets horizontal items down by 1px expecting the menu's own
                            // border below them; reserving the border's 1px here makes the underline
                            // and the header divider coincide as a single line). borderBottom is left
                            // to the Header so the divider spans the full width, including the logo.
                            element: mergeObjects([
                              {
                                borderBottom: 'none',
                                lineHeight: 'calc(var(--ant-layout-header-height, 64px) - 1px)',
                              },
                              styles.menu,
                            ]),
                          }}
                          rename={{
                            events: {
                              onClick: 'onMenuItemClick',
                              onSelect: 'onMenuItemSelect',
                              onToggleMenuGroup: 'onToggleMenuGroup',
                            },
                          }}
                        />
                      </div>
                      {content.header &&
                        content.header(
                          mergeObjects([
                            {
                              width: 'auto',
                              flex: '0 1 auto',
                              alignItems: 'center',
                              flexWrap: 'nowrap',
                            },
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
                        classNames={{
                          element: classNames.mobileMenu ?? 'flex lg:hidden shrink pl-4',
                        }}
                        styles={{ element: styles.mobileMenu }}
                        blockId={`${blockId}_mobile_menu`}
                        apiBase={apiBase}
                        basePath={basePath}
                        components={{ Icon, Link, ShortcutBadge }}
                        events={events}
                        methods={methods}
                        menus={menus}
                        pageId={pageId}
                        properties={mergeObjects([properties.menu, properties.menuMd])}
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
                  </>
                ),
              }}
            />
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
                          element: mergeObjects([spacing.breadcrumb, styles.breadcrumb]),
                        }}
                        rename={{
                          events: {
                            onClick: 'onBreadcrumbClick',
                          },
                        }}
                      />
                    ) : (
                      spacing.spacerClassName && <div className={spacing.spacerClassName} />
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
  );
}

export default withBlockDefaults(withPageTheme(PageHeaderMenu));
