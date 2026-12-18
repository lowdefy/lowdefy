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
import { getBlock, navigateToTestPage } from '@lowdefy/block-dev-e2e';

const getFileInput = (page, blockId) => getBlock(page, blockId).locator('input[type="file"]');

const pdf = { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') };
const png = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64'
  ),
};

// Each test loads the page cold, so the CallAPI action and _event operator the blocks register
// must come with this page, which names neither itself.
test.describe('Upload blocks with uploadPolicyEndpointId', () => {
  let uploads;

  test.beforeEach(async ({ page }) => {
    uploads = [];
    await page.route('**/e2e-upload-target', (route) => {
      uploads.push(route.request().postData() ?? '');
      return route.fulfill({ status: 204 });
    });
    await navigateToTestPage(page, 'upload-endpoint');
  });

  test('Upload gets its policy from the endpoint, with a payload read when the file is chosen', async ({
    page,
  }) => {
    await getBlock(page, 'choose_record').locator('.ant-btn').click();
    await getFileInput(page, 'upload_endpoint').setInputFiles(pdf);
    const item = getBlock(page, 'upload_endpoint').locator('.ant-upload-list-item');
    await expect(item).toHaveCount(1);
    await expect(item).not.toHaveClass(/ant-upload-list-item-error/);
    await expect(getBlock(page, 'upload_endpoint_key')).toHaveText('Key: records/r1/report.pdf');
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toContain('records/r1/report.pdf');
  });

  test('a refused file is not uploaded, leaves the list, and the endpoint message shows', async ({
    page,
  }) => {
    await getFileInput(page, 'upload_endpoint_locked').setInputFiles(pdf);
    await expect(page.locator('.ant-message')).toContainText(
      'Files cannot be added to a locked record.'
    );
    await expect(
      getBlock(page, 'upload_endpoint_locked').locator('.ant-upload-list-item')
    ).toHaveCount(0);
    expect(uploads).toHaveLength(0);
  });

  test('UploadDragger gets its policy from the endpoint', async ({ page }) => {
    await getFileInput(page, 'upload_dragger_endpoint').setInputFiles(pdf);
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0]).toContain('records/r2/report.pdf');
  });

  test('UploadPhoto gets its policy from the endpoint', async ({ page }) => {
    await getFileInput(page, 'upload_photo_endpoint').setInputFiles(png);
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0]).toContain('records/r3/photo.png');
  });
});
