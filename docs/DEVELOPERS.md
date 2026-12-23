# Daggerheart: Nice Sheets for module developers

This page is for authors of other modules that work with Nice Sheets. Players and GMs don't need it.

## Adding actions to the party sheet

The buttons at the top of the Nice party sheet (Tag Team, Group Roll, Short Rest and Long Rest) come from a list that other modules can change through the `dh-nice-sheets.partyActions` hook. The hook runs every time the sheet draws its header, with the sheet and the list. A listener adds, removes or reorders entries in the list, and the sheet draws a button for each one. It never needs to touch the sheet's HTML, so a change to the sheet's layout doesn't break it.

Each entry is an object with these keys:

| Key | Meaning |
|---|---|
| `id` | A unique string. The built-in ones are `tagTeamRoll`, `groupRoll`, `shortRest` and `longRest`. |
| `label` | The caption under the button, as a translation key or plain text. |
| `icon` | The Font Awesome classes of the icon, for example `fa-solid fa-moon`. |
| `tooltip` | Optional. A translation key or plain text. |
| `active` | Optional. Lights the button, as Tag Team does while one is under way. |
| `gmOnly` | Optional. Only the GM sees the button. It is drawn like the rest buttons, after a divider. |
| `onClick(event, sheet)` | What the button does when clicked. |

The sheet skips an entry with no `id`, with an `id` already used, or with no `onClick`. The built-in entries have none because they call the system's own actions, so keep them as they are when you move them. A listener that throws is reported in the console and the sheet still draws.

This example replaces the two rests with one Downtime button in the same place:

```js
Hooks.on("dh-nice-sheets.partyActions", (sheet, actions) => {
  const at = actions.findIndex(a => a.id === "shortRest");
  actions.splice(0, actions.length, ...actions.filter(a => a.id !== "shortRest" && a.id !== "longRest"));
  actions.splice(at < 0 ? actions.length : at, 0, {
    id: "my-downtime", label: "DAGGERHEART.GENERAL.downtime", icon: "fa-solid fa-moon",
    gmOnly: true, onClick: () => openMyDowntimeWindow()
  });
});
```

The hook only fires on the Nice party sheet. To support the system's own party sheet as well, keep that code path for it and skip the Nice one, which has the `dh-nice-sheets-party` class on its window.

## Loot categories

A module can register loot categories in `CONFIG.DH.ITEM.itemCategories`. A category with a `sheetGroup` gets a group of its own in the inventory, and the Nice character and party sheets show it the way the system's sheets do: after Loot, titled with its `sheetGroup`, localized, with no create button. Nothing needs to be registered with Nice Sheets for this.

On the Nice sheets the group can also be collapsed, apart from Loot. Its items are loot like any other, so they can be stored in a container and show among the container's loot. A category without a `sheetGroup` stays in the Loot group.

## Changing the inventory groups before they are drawn

The Nice character and party sheets draw their inventory groups from `context.nice.inventory.sections`, not from the system's `context.inventory.sections`. A module that moves an item to another group, or hides a group, can change that list in Foundry's `preRenderActorSheetV2` hook. The hook runs on every render, after the list is built and before the sheet draws it. Only what this user sees changes, never the item.

You can rely on these keys of each section. They mean the same as in the system's sections:

| Key | Meaning |
|---|---|
| `title` | The group's title. A translation key for the four base groups, and the localized `sheetGroup` for a loot category. |
| `type` | The item type: `weapon`, `armor`, `consumable` or `loot`. Loot categories are `loot` too and come after the plain Loot group, so the first `loot` section is always the plain one. |
| `collection` | The array of items the group lists, in order. |

Sections can have other keys, which may change without notice. Keep them as they are when you replace a section.

- Items stored in a container are not in any section, because the sheet lists them in the container's panel. A category whose items are all in containers keeps its section, with an empty `collection`.
- `context.nice` doesn't exist on the system's sheets, and `context.nice.inventory` can be missing on the Nice ones, so check for both.

This example hides a category's group from players on both the system's sheets and the Nice ones:

```js
Hooks.on("preRenderActorSheetV2", (app, context) => {
  if (game.user.isGM) return;
  const title = game.i18n.localize(CONFIG.DH.ITEM.itemCategories["my-category"].sheetGroup);
  for (const inventory of [context.inventory, context.nice?.inventory]) {
    if (inventory?.sections) inventory.sections = inventory.sections.filter(section => section.title !== title);
  }
});
```
