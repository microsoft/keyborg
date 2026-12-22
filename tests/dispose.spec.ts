/*!
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License.
 */

import { test, expect } from "@playwright/test";

import type { createKeyborg, disposeKeyborg } from "../src/index.mts";

interface WindowWithKeyborgFactory extends Window {
  createKeyborg: typeof createKeyborg;
  disposeKeyborg: typeof disposeKeyborg;
  __keyborg?: { core: unknown; refs: Record<string, unknown> };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/iframe.html?id=core-back-compat--default");
  await expect(page.getByTestId("fixture")).toBeVisible();
});

// Listing the keys of `refs` takes longer the more instances there are, so doing
// it on every dispose makes the removal of many components slow.
test("lists the refs once when many instances are disposed", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const win = window as unknown as WindowWithKeyborgFactory;
    const instances = Array.from({ length: 50 }, () =>
      win.createKeyborg(window),
    );
    let listed = 0;
    const slot = win.__keyborg;
    if (!slot) {
      throw new Error("expected createKeyborg to populate window.__keyborg");
    }
    slot.refs = new Proxy(slot.refs, {
      ownKeys(target) {
        listed++;
        return Reflect.ownKeys(target);
      },
    });

    instances.forEach((instance) => win.disposeKeyborg(instance));

    return { listed, slotCleared: !win.__keyborg };
  });

  expect(result).toEqual({ listed: 1, slotCleared: true });
});

test("keeps the slot while another copy has an instance in it", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const win = window as unknown as WindowWithKeyborgFactory;
    const first = win.createKeyborg(window);
    const slot = win.__keyborg;
    if (!slot) {
      throw new Error("expected createKeyborg to populate window.__keyborg");
    }
    slot.refs["foreign"] = { _cb: [] };

    win.disposeKeyborg(first);
    const keptForForeign = win.__keyborg === slot;

    const second = win.createKeyborg(window);
    const third = win.createKeyborg(window);
    delete slot.refs["foreign"];
    win.disposeKeyborg(second);
    const keptForThird = win.__keyborg === slot;
    win.disposeKeyborg(third);

    return { keptForForeign, keptForThird, slotCleared: !win.__keyborg };
  });

  expect(result).toEqual({
    keptForForeign: true,
    keptForThird: true,
    slotCleared: true,
  });
});

// Every copy numbers its instances from 1, so two copies on a page can use the
// same id. Disposing the instance of one then removes the ref of the other.
test("clears the slot when another copy has removed the ref of an instance", async ({
  page,
}) => {
  const result = await page.evaluate(() => {
    const win = window as unknown as WindowWithKeyborgFactory;
    const first = win.createKeyborg(window);
    const slot = win.__keyborg;
    if (!slot) {
      throw new Error("expected createKeyborg to populate window.__keyborg");
    }
    const [firstId] = Object.keys(slot.refs);
    const second = win.createKeyborg(window);
    delete slot.refs[firstId];

    win.disposeKeyborg(first);
    const keptForSecond = win.__keyborg === slot;
    win.disposeKeyborg(second);

    return { keptForSecond, slotCleared: !win.__keyborg };
  });

  expect(result).toEqual({ keptForSecond: true, slotCleared: true });
});
