# Editing regression: manual steps

These steps match `EditingRegressionSpec.cy.ts`. You author one product, then
make each edit to it in turn. Because the product is new in your task, Snomio
edits its concepts in place rather than retiring released content.

## Before you start

1. **Set up a task and ticket** as described in "Before you start" in
   [Authoring.md](Authoring.md).
2. **Author Amoxil 500 mg tablet, 30** by following "Single Ingredient Tablet"
   in [Authoring.md](Authoring.md).
3. **Note the product's concept id.** After you select **Create**, Snomio opens
   the saved product; its id is the last part of the page address
   (`…/product/view/<id>`).

How to open the product for an edit (each AD edit starts here):

1. **Open the ticket** and select **Create and manage product**.
2. **Search filter:** `Sct Id`. Search for the product's id and pick it.
3. **Turn on Update Mode** (the switch next to the preview button). The button
   changes to **Update Existing Product** and a banner reads "Updating existing
   product".

How to save an edit:

1. **Select Update Existing Product.** The preview opens.
2. **Check each changed concept.** It has an **Edit/Retire Concept** panel.
   For a concept that is new in the task, **Edit in place** is on.
3. **Select Update.** Snomio saves the change and opens the product. The id in
   the address may change; use the new one for the next edit.

## AD Edit – BoSS

1. **Open the product for an edit.**
2. **Open the contained product and its ingredient.**
3. **BoSS:** clear it and choose `Amoxicillin trihydrate`.
4. **Save the edit.**

Expected: the preview marks the changed concepts, **Update** is enabled, and the
save succeeds.

## AD Edit – Strength

1. **Open the product for an edit.**
2. **Open the contained product and its ingredient.**
3. **Unit Strength:** change `500` to `437`.
4. **Save the edit.**

Expected: the preview marks the changed concepts, **Update** is enabled, and the
save succeeds.

## AD Edit – Dose Form

1. **Open the product for an edit.**
2. **Open the contained product.**
3. **Generic Dose Form:** clear it and choose `Capsule`.
4. **Save the edit.**

Expected: the preview marks the changed concepts, **Update** is enabled, and the
save succeeds.

## Description Edit

1. **Open the ticket** and select **Create and manage product**.
2. **Select Edit Terms** (the last toggle next to Medication).
3. **Search filter:** `Sct Id`. Search for the product's id and pick it. Snomio
   shows the product model.
4. **Under Branded Container**, select the pencil icon on the product. The
   **Edit Terms** window opens.
5. **Change the preferred term** (the second term, under the FSN): add
   ` e2e edit` to the end.
6. **Select Update.**

Expected: Snomio shows "Product edited successfully." and the product model
shows the new term.

## When you have finished

Delete the ticket, then delete the task, so the test content never reaches the
project.
