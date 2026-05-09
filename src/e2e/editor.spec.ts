import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("vidlt-local-editor");
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => resolve();
    });
  });
});

test("loads the editor shell", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Untitled canvas film")).toBeVisible();
  await expect(page.getByText("Assets")).toBeVisible();
  await expect(page.getByText("Editor")).toBeVisible();
  await expect(page.getByTitle("Add text")).toBeVisible();
});

test("creates a text item", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();
  await expect(page.getByText("Double click to edit").first()).toBeVisible();

  const node = page.locator("[data-testid^='canvas-node-']").filter({ hasText: "Double click to edit" });
  await expect.poll(() => node.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
});

test("resizes canvas items from visible corner handles", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  const node = page.locator("[data-testid^='canvas-node-']").filter({ hasText: "Double click to edit" });
  await node.click();

  await expect(page.locator("[data-testid^='resize-handle-']")).toHaveCount(4);

  const before = await node.boundingBox();
  const handle = page.getByTestId("resize-handle-nw");
  const handleBox = await handle.boundingBox();
  expect(before).not.toBeNull();
  expect(handleBox).not.toBeNull();

  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox!.x + handleBox!.width / 2 - 30, handleBox!.y + handleBox!.height / 2 - 20);
  await page.mouse.up();

  const after = await node.boundingBox();
  expect(after).not.toBeNull();
  expect(after!.x).toBeLessThan(before!.x);
  expect(after!.y).toBeLessThan(before!.y);
  expect(after!.width).toBeGreaterThan(before!.width);
  expect(after!.height).toBeGreaterThan(before!.height);
});

test("edits canvas text inline on double click", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  let dialogOpened = false;
  page.on("dialog", async (dialog) => {
    dialogOpened = true;
    await dialog.dismiss();
  });

  const node = page.locator("[data-testid^='canvas-node-']").filter({ hasText: "Double click to edit" });
  await node.dblclick();

  const editor = page.getByRole("textbox", { name: "Canvas text" });
  await expect(editor).toBeFocused();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
  await page.keyboard.type("Edited inline");
  await page.keyboard.press("Tab");

  expect(dialogOpened).toBe(false);
  await expect(page.getByText("Edited inline").first()).toBeVisible();
  await expect(page.getByText("Double click to edit")).toHaveCount(0);
});

test("uses left, middle, and right mouse buttons on the canvas", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  const node = page.locator("[data-testid^='canvas-node-']").first();
  await node.click();
  await expect(node).toHaveClass(/border-sky-400/);

  const stage = page.getByTestId("canvas-stage");
  const world = page.getByTestId("canvas-world");
  const transformBefore = await world.evaluate((element) => getComputedStyle(element).transform);
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();

  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(box!.x + box!.width / 2 + 60, box!.y + box!.height / 2 + 40);
  await page.mouse.up({ button: "middle" });

  await expect
    .poll(() => world.evaluate((element) => getComputedStyle(element).transform))
    .not.toBe(transformBefore);

  await page.locator("main").click({ button: "right", position: { x: 420, y: 120 } });
  await expect(page.getByRole("menu", { name: "Editor context menu" })).toBeVisible();
});

test("selects multiple canvas items with left mouse drag", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();
  await page.getByTitle("Shape").click();

  const stage = page.getByTestId("canvas-stage");
  const box = await stage.boundingBox();
  expect(box).not.toBeNull();

  await page.mouse.move(box!.x + 270, box!.y + 130);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(box!.x + 620, box!.y + 360);
  await page.mouse.up({ button: "left" });

  await expect.poll(async () =>
    page.locator("[data-testid^='canvas-node-']").evaluateAll((nodes) =>
      nodes.filter((node) => node.classList.contains("ring-sky-400")).length,
    ),
  ).toBe(2);
});

test("zooms the canvas with ctrl wheel", async ({ page }) => {
  await page.goto("/");

  const stage = page.getByTestId("canvas-stage");
  const world = page.getByTestId("canvas-world");
  const transformBefore = await world.evaluate((element) => getComputedStyle(element).transform);

  const wasCanceled = await stage.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      deltaY: -120,
    });
    return !element.dispatchEvent(event);
  });

  expect(wasCanceled).toBe(true);
  await expect
    .poll(() => world.evaluate((element) => getComputedStyle(element).transform))
    .not.toBe(transformBefore);

  await expect
    .poll(() =>
      world.evaluate((element) => {
        const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
        return transform.a;
      }),
    )
    .toBeGreaterThan(0.55);
});

test("supports delete, undo, and redo shortcuts", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await expect(page.getByText("Double click to edit")).toHaveCount(0);

  await page.keyboard.press("Control+Z");
  await expect(page.getByText("Double click to edit").first()).toBeVisible();

  await page.keyboard.press("Control+Y");
  await expect(page.getByText("Double click to edit")).toHaveCount(0);
});

test("scrubs the timeline playhead without selecting ruler text", async ({ page }) => {
  await page.goto("/");

  const playhead = page.getByTestId("timeline-playhead");
  const ruler = page.getByTestId("timeline-ruler");
  const rulerBox = await ruler.boundingBox();
  const playheadBox = await playhead.boundingBox();
  expect(rulerBox).not.toBeNull();
  expect(playheadBox).not.toBeNull();

  await page.mouse.move(playheadBox!.x + playheadBox!.width / 2, playheadBox!.y + 18);
  await page.mouse.down();
  await page.mouse.move(rulerBox!.x + 520, rulerBox!.y + 18, { steps: 18 });
  await page.mouse.up();

  await expect
    .poll(() => playhead.evaluate((element) => Number.parseFloat(getComputedStyle(element).left)))
    .toBeGreaterThan(500);
  await expect.poll(() => page.evaluate(() => getSelection()?.toString() ?? "")).toBe("");
});

test("duplicates a timeline clip when alt dragging", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  const textClips = page.getByTestId(/^timeline-clip-/).filter({ hasText: "Double click to edit" });
  await expect(textClips).toHaveCount(1);
  const clipBox = await textClips.first().boundingBox();
  expect(clipBox).not.toBeNull();

  await page.mouse.move(clipBox!.x + clipBox!.width / 2, clipBox!.y + clipBox!.height / 2);
  await page.keyboard.down("Alt");
  await page.mouse.down();
  await page.mouse.move(clipBox!.x + clipBox!.width / 2 + 140, clipBox!.y + clipBox!.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");

  await expect(textClips).toHaveCount(2);
  await expect.poll(() =>
    textClips.evaluateAll((clips) =>
      clips.map((clip) => Number.parseFloat(getComputedStyle(clip).left)).sort((a, b) => a - b),
    ),
  ).toHaveLength(2);
  const starts = await textClips.evaluateAll((clips) =>
    clips.map((clip) => Number.parseFloat(getComputedStyle(clip).left)).sort((a, b) => a - b),
  );
  expect(starts[0]).toBe(0);
  expect(starts[1]).toBeGreaterThan(100);
});

test("supports duplicate and copy paste shortcuts", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();
  await expect(page.getByText("Double click to edit").first()).toBeVisible();

  await page.keyboard.press("Control+D");
  await expect.poll(() => page.getByText("Double click to edit").count()).toBeGreaterThanOrEqual(5);

  await page.keyboard.press("Control+C");
  await page.keyboard.press("Control+V");
  await expect.poll(() => page.getByText("Double click to edit").count()).toBeGreaterThanOrEqual(7);
});

test("copies and pastes a selected shape with keyboard shortcuts", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Shape").click();

  await expect(page.locator("[data-testid^='canvas-node-']")).toHaveCount(2);
  await page.keyboard.press("Control+C");
  await page.keyboard.press("Control+V");

  await expect(page.locator("[data-testid^='canvas-node-']")).toHaveCount(3);
  await expect
    .poll(() =>
      page.locator("[data-testid^='canvas-node-']").evaluateAll((nodes) =>
        nodes.filter((node) => node.classList.contains("ring-sky-400")).length,
      ),
    )
    .toBe(1);
});

test("imports pasted clipboard images", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Untitled canvas film")).toBeVisible();

  const canceled = await page.evaluate(() => {
    const base64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const file = new File([bytes], "pasted-image.png", { type: "image/png" });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    const event = new Event("paste", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(event, "clipboardData", {
      value: dataTransfer,
    });

    return !window.dispatchEvent(event);
  });

  expect(canceled).toBe(true);
  const assetPanel = page.locator("section").filter({ hasText: "Assets" });
  await expect(assetPanel.getByText("pasted-image.png")).toBeVisible();
  await expect(page.locator("[data-testid^='canvas-node-']")).toHaveCount(2);

  await page.getByTitle("Delete pasted-image.png").click();
  await expect(assetPanel.getByText("pasted-image.png")).toHaveCount(0);
  await expect(page.locator("[data-testid^='canvas-node-']")).toHaveCount(1);
});

test("opens editor commands from the right click menu", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();
  await page.getByTitle("Shape").click();

  await page.locator("main").click({ button: "right", position: { x: 420, y: 120 } });
  await expect(page.getByRole("menu", { name: "Editor context menu" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Undo/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Union/ })).toHaveCount(0);

  await page.getByRole("menuitem", { name: /Select All/ }).click();
  await page.locator("main").click({ button: "right", position: { x: 420, y: 120 } });
  await expect(page.getByRole("menuitem", { name: /Union/ })).toBeVisible();
  await page.getByRole("menuitem", { name: /Copy/ }).click();
  await page.locator("main").click({ button: "right", position: { x: 420, y: 120 } });
  await page.getByRole("menuitem", { name: /Paste/ }).click();

  await expect.poll(() => page.getByText("Double click to edit").count()).toBeGreaterThanOrEqual(2);
});

test("does not intercept shortcuts while editing inspector text", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  const textarea = page.locator("aside textarea");
  await textarea.fill("Alpha");
  await textarea.focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Beta");

  await expect(textarea).toHaveValue("Beta");
  await expect(page.getByText("Beta").first()).toBeVisible();
  await expect(page.getByText("Alpha")).toHaveCount(0);
});

test("repairs planted top bar, asset, canvas, and timeline controls", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Project menu").click();
  await expect(page.getByText("Rename project")).toBeVisible();
  await page.mouse.click(1000, 850);
  await expect(page.getByText("Rename project")).toBeHidden();

  await page.getByTitle("Asset filters").click();
  await expect(page.getByText("Video")).toBeVisible();
  await page.getByText("Image").click();

  const chooser = page.waitForEvent("filechooser");
  await page.getByTitle("Add asset").click();
  await (await chooser).setFiles({
    name: "red.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  const assetPanel = page.locator("section").filter({ hasText: "Assets" });
  await expect(assetPanel.getByText("red.png")).toBeVisible();

  await page.getByPlaceholder("Search").fill("missing");
  await expect(page.getByText("No assets match this search.")).toBeVisible();
  await page.getByPlaceholder("Search").fill("red");
  await assetPanel.getByText("red.png").click();

  await page.getByTitle("Grid").click();
  await page.getByTitle("Crop").click();
  await page.getByText("Contain").click();
  await page.getByTitle("Shape").click();
  await expect(page.getByText("shape").first()).toBeVisible();

  await page.getByTitle("Timeline menu").click();
  await expect(page.getByText("Jump to end")).toBeVisible();
  await page.getByText("Clear selection").click();

  await page.getByTitle("Track settings").click();
  await expect(page.getByText("Visible")).toBeVisible();
  await page.getByText("Locked").click();
  await expect(page.getByTitle("Track settings")).toBeVisible();
});

test("repairs inspector controls", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();

  await page.getByTitle("Canvas zoom").click();
  await page.getByText("150%").click();
  await expect(page.getByTitle("Canvas zoom")).toContainText("150%");

  const numbers = page.locator("aside input[type='number']");
  const xPosition = numbers.first();
  const initialX = Number(await xPosition.inputValue());
  await page.getByTitle("X up").click();
  await expect(xPosition).toHaveValue(String(initialX + 1));

  const xBox = await xPosition.boundingBox();
  expect(xBox).not.toBeNull();
  await page.mouse.move(xBox!.x + xBox!.width / 2, xBox!.y + xBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(xBox!.x + xBox!.width / 2 + 32, xBox!.y + xBox!.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await xPosition.inputValue())).toBeGreaterThan(initialX + 1);

  const duration = numbers.nth(3);
  await expect(duration).toHaveValue("5");
  await page.getByTitle("Faster").click();
  await expect(duration).toHaveValue("4");

  await page.getByText("Fixed").first().click();
  await expect(page.getByText("Fixed").first()).toHaveClass(/bg-sky-500/);

  const radius = numbers.nth(6);
  await radius.fill("24");
  await expect(radius).toHaveValue("24");

  await page.getByTitle("Toggle visible").click();
  await expect(page.getByTestId(/canvas-node-/)).toHaveCount(1);
});

test("uses the right sidebar layers tab", async ({ page }) => {
  await page.goto("/");
  await page.getByTitle("Add text").click();
  await page.getByTitle("Shape").click();

  await page.getByRole("button", { name: "Layers" }).click();
  const layerPanel = page.locator("aside").filter({ hasText: "Collapse" });
  await expect(layerPanel.getByText("Double click to edit")).toBeVisible();
  await expect(layerPanel.getByText("Shape")).toBeVisible();

  const textRow = layerPanel.locator("[data-testid^='layer-row-']").filter({ hasText: "Double click to edit" });
  await textRow.getByTitle("Double click to edit").press("Enter");
  await layerPanel.getByRole("textbox").fill("Layer title");
  await page.keyboard.press("Enter");
  await expect(layerPanel.getByText("Layer title")).toBeVisible();
  await expect(page.locator("[data-testid^='canvas-node-']").filter({ hasText: "Layer title" })).toHaveCount(1);

  const renamedTextRow = layerPanel.locator("[data-testid^='layer-row-']").filter({ hasText: "Layer title" });
  await renamedTextRow.getByTitle("Hide layer").click();
  await expect(layerPanel.getByText("Layer title")).toBeVisible();
  await expect(page.locator("[data-testid^='canvas-node-']").filter({ hasText: "Layer title" })).toHaveCount(0);

  await renamedTextRow.getByTitle("Lock layer").click();
  await expect(renamedTextRow.getByTitle("Unlock layer")).toBeVisible();

  const frameRow = layerPanel.locator("[data-testid^='layer-row-']").filter({ hasText: "Frame" });
  await frameRow.getByTitle("Frame").click();
  await layerPanel.getByTitle("Collapse layers").click();
  await expect(layerPanel.getByText("Shape")).toHaveCount(0);
});
