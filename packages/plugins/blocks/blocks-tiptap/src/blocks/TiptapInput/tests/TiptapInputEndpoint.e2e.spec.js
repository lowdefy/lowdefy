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

import { test, expect } from '@playwright/test';
import { navigateToTestPage } from '@lowdefy/block-dev-e2e';

const editorLocator = (page, blockId) => page.locator(`#${blockId}_input .ProseMirror`).first();

// The page is loaded cold and the endpoint is real: only the upload itself is answered here.
test.describe('TiptapInput with uploadPolicyEndpointId', () => {
  let uploads;

  test.beforeEach(async ({ page }) => {
    uploads = [];
    await page.route('**/e2e-upload', (route) => {
      uploads.push(route.request().method());
      return route.fulfill({ status: 200 });
    });
    await page.route('**/e2e-image/**', (route) => route.fulfill({ status: 404 }));
    await navigateToTestPage(page, 'tiptap-input-endpoint');
  });

  test('a pasted image uploads through the endpoint and imageSrc receives its key', async ({
    page,
  }) => {
    const editor = editorLocator(page, 'tiptap_endpoint');
    await editor.click();
    await editor.evaluate(async (element) => {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 40;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([blob], 'pasted.png', { type: 'image/png' }));
      element.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
      );
    });

    await expect(page.locator('#tiptap_endpoint_html')).toContainText(
      'src="/e2e-image/notes/n1/pasted.png"'
    );
    expect(uploads).toEqual(['PUT']);
  });
});
