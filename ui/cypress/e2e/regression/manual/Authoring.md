# Authoring regression: manual steps

These steps match `AuthoringRegressionSpec.cy.ts`. Each scenario authors one
new product and checks that Snomio previews and creates it.

## Before you start

1. **Log in** to Snomio.
2. **Create a task.** Go to **Tasks**, select **Create Task**, give it a title
   (for example `Regression 20261002`), choose the **AUAMT** project and select
   **Create Task**. Snomio opens the task and creates its branch.
3. **Create a ticket** for the regression (for example from the Backlog) and
   **associate it with the task**: on the task page, select **Tickets**, then
   **Add ticket**, find the ticket and select **Add**.
4. **Open the ticket** from the task. Each scenario starts here.

To start a scenario, select **Create and manage product** (the + icon above
the ticket's product list). The **Manage Product** screen opens with the
**Medication** toggle selected.

How to fill a field:

- **Search fields:** type the term, wait for the list, then pick the exact
  match.
- **Contained products, ingredients and packages:** each is a collapsible
  section. Select **Add Manually** (the + icon) to add one, and select its
  header to open it.
- **Preview:** select **Create New Product**. New concepts show with a green
  header.
- **Save:** in the preview, select **Create**. Snomio opens the saved product.

## Single Ingredient Tablet

Product: **Amoxil 500 mg tablet, 30, blister pack.** Amoxil has a capsule and a
chewable tablet, but no plain 500 mg tablet.

1. **Brand Name:** `Amoxil`.
2. **Container Type:** `Blister pack`.
3. **Add a contained product** and open it.
4. **Brand Name** (of the product): `Amoxil`.
5. **Generic Dose Form:** `Tablet`.
6. **Open the ingredient** and fill it:
   - Active ingredient: `Amoxicillin`
   - BoSS: `Amoxicillin`
   - Unit Strength: `500`, Unit: `mg`
7. **Pack size:** `30`, Unit: `Each`.
8. **Preview.**

Expected: the preview shows one new **Branded Product** (TPUU) and one new
**Branded Container** (CTPP). Select **Create**; Snomio saves the product and
shows it.

## Multi-Pack Sizes

Product: **Amoxil 500 mg capsule** in three new pack sizes, 41, 43 and 47. It is
sold in 3, 20, 28 and 30.

1. **Select New Pack Sizes** (the toggle next to Medication).
2. **Search filter:** `Sct Id`. Search for `700027211000036107` and pick
   **Amoxil 500 mg capsule, 28**.
3. **Add three pack sizes:** type `41` in **Pack Size** and select the + button.
   Do the same for `43` and `47`.
4. **Preview.**

Expected: the preview shows three new **Generic Pack** (MPP), three new
**Branded Pack** (TPP) and three new **Branded Container** (CTPP) concepts.
Select **Create**; Snomio saves all three packs.

## Multi-Ingredient Cream

Product: **Canesten Plus cream, 35 g, tube**, modelled on Canesten Plus cream,
20 g, tube.

1. **Brand Name:** `Canesten Plus`.
2. **Container Type:** `Tube`.
3. **Add a contained product** and open it.
4. **Product Template:** `Concentration Strength Only`.
5. **Brand Name** (of the product): `Canesten Plus`.
6. **Generic Dose Form:** `Cream`.
7. **First ingredient:**
   - Active ingredient: `Clotrimazole`
   - BoSS: `Clotrimazole`
   - Concentration Strength: `0.01`, Unit: `mg/mg`
8. **Add a second ingredient** (the + icon above the ingredients):
   - Active ingredient: `Hydrocortisone`
   - Precise Ingredient: `Hydrocortisone acetate`
   - BoSS: `Hydrocortisone acetate`
   - Concentration Strength: `0.0112`, Unit: `mg/mg`
9. **Pack size:** `35000`, Unit: `mg`.
10. **Preview.**

Expected: the preview shows one new **Branded Container** (CTPP). Select
**Create**; Snomio saves the product.

## Injection Vial + Diluent Ampoule (multi-component)

Product: **Afstyla 3333 units with an inert diluent vial**, modelled on Afstyla
(1 x 1000 units vial, 1 x inert diluent vial), 1 pack (`985651000168104`).
Afstyla is not sold in 3333 units.

1. **Brand Name:** `Afstyla`.
2. **Container Type:** `Container`.
3. **Add the first contained product (the diluent)** and open it:
   - Product Template: `No Strength`
   - Brand Name: `Afstyla`
   - Generic Dose Form: `Diluent`
   - Container Type: `Vial`
   - Active ingredient: `Inert substance`
   - Pack size: `1`, Unit: `Each`
4. **Add the second contained product (the powder)** and open it:
   - Brand Name: `Afstyla`
   - Generic Dose Form: `Injection`
   - Specific Dose Form: `Powder for injection`
   - Container Type: `Vial`
   - Active ingredient: `Lonoctocog alfa`
   - BoSS: `Lonoctocog alfa`
   - Unit Strength: `3333`, Unit: `international unit`
   - Pack size: `1`, Unit: `Each`
5. **Preview.**

Expected: the preview shows one new **Generic Product** (MPUU) for the 3333 unit
powder, and one new **Branded Container** (CTPP). Select **Create**; Snomio
saves the product.

## Combination Pack

Product: **Nexium Hp7 containing an Amoxil 500 mg capsule pack of 28 and a
Klacid 500 mg tablet pack of 14.** The real Nexium Hp7 also contains a Nexium
pack, so this combination is new.

1. **Pack Type:** `Multipack`.
2. **Brand Name:** `Nexium Hp7`.
3. **Container Type:** `Container`.
4. **Add the Amoxil pack:** under **Contained Packages**, select **Search and
   Add** (the magnifier icon). Search for `Amoxil 500 mg capsule, 28`, pick it,
   and select **Add**.
5. **Add the Klacid pack** the same way, searching for
   `Klacid 500 mg tablet, 14`.
6. **Preview.**

Expected: the preview shows one new **Branded Container** (CTPP). Select
**Create**; Snomio saves the combination pack.

## When you have finished

Delete the ticket, then delete the task (on the task page, select **Delete
Task**), so the test content never reaches the project.
