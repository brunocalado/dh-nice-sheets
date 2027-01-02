# Unreleased

- [Breaking][Changed] Requires Daggerheart 2.15.1.
- [Changed] The sidebar's Equipment section is now called Attack and lists only the equipped weapons or the unarmed attack, like the system's sheet in Daggerheart 2.15.1. Equipped armor with actions keeps them in the Inventory tab, and can now be added to Favorites.

# 0.5.1

- [Breaking][Changed] Requires Daggerheart 2.15.0.
- [Fixed] With Daggerheart 2.15, the damage button counts effects that apply only to attacks, like the system's "Damage" menu entry.
- [Added] Weapons and armor with actions show their action buttons in the Inventory tab, also inside containers, like the system's sheet in Daggerheart 2.15.

# 0.5.0

- [Breaking][Changed] Requires Daggerheart 2.14.1.
- [Added] Hovering the class in the sheet's header shows its description, as the subclass, community and ancestry already did.
- [Fixed] Loot in a category group of its own, such as the ones other modules add, shows its action buttons on the character sheet.

# 0.4.0

- [Breaking][Changed] Requires Daggerheart 2.13.6.
- [Added] Cards in the Vault have a Recall button that marks their Stress cost and moves them to the loadout.
- [Added] Features and loadout cards that cost Hope show the cost in a gem, lit while you have enough.
- [Added] The equipped weapon, or the unarmed attack, has a button that rolls only its damage.
- [Added] While a character is in Beastform, the sheet's background shows the form's art.
- [Added] Drag the items in Favorites to put them in the order you want. New favorites go to the end.

# 0.3.6

- [Fixed] With Daggerheart 2.13, domain cards in the Loadout and Vault show their action buttons, like the system's sheet.
- [Changed] Verified with Daggerheart 2.13.0.

# 0.3.5

- [Fixed] With Daggerheart 2.12.8, clicking the icon of a weapon, consumable or domain card in the Inventory and Loadout tabs (and inside containers) uses the item again, and the icon shows the dice on hover.
- [Changed] Verified with Daggerheart 2.12.8.

# 0.3.4

- [Fixed] With Daggerheart 2.12, hovering a usable item's icon shows the tumbling Hope and Fear dice again instead of the system's white die, sidebar item icons keep their size, and sidebar item names show the item tooltip again.

# 0.3.3

- [Breaking][Changed] Requires Daggerheart 2.12.0.
- [Fixed] The character and party sheets open again with Daggerheart 2.12, inventory included.
- [Changed] Verified with Daggerheart 2.12.1.
- [Added] Loot categories that another module gives a group of their own show as their own inventory group, with its own collapse toggle.
- [Fixed] With Daggerheart 2.12, the equip button of an unequipped weapon or armor shows as off again, instead of a faded "equipped".
- [Changed] A versatile weapon's swap button is lit while its alternate profile is active, like the equip button.

# 0.3.2

- [Changed] Verified with Daggerheart 2.11.3.

# 0.3.1

- [Changed] Hit Points, Stress, Armor and Hope rings show their filled slots in a brighter color with a dark outline, so they stand out from the card.
- [Added] Hovering a trait on the expanded character sheet shows the three things it is used for, like the system's sheet, with a short delay and no lingering.

# 0.3.0

- [Added] A Nice Companion Sheet, used by default for companions: the art behind the whole sheet, Stress as a ring card, Evasion, the partner and the Action Roll at the top, and the attack and experiences below.
- [Added] The companion sheet shows the partner's Hope, which the partner's owners can change from there.
- [Added] The companion sheet's Training tab shows the eight companion upgrades, how many marks each has, and how many choices are pending.
- [Changed] Trait plaques look like struck metal (iron, steel, bronze, brass and gold) with soft reflections and a bevel; steel takes slate's place. The spellcasting trait is violet glass, and when it is also the highest it keeps the glass and shows the crest.
- [Changed] The metal trait plaques carry real metal textures, which show where the light catches the plate.
- [Changed] The companion sheet's Action Roll button and the Training tab's badge glow like embers instead of solid gold.

# 0.2.1

- [Changed] A long character name stays on one line in the sheet header and ends with an ellipsis instead of wrapping.
- [Changed] The character header lists class, subclass, community, ancestry and multiclass one after another, wrapping only at the edge, so the header is shorter when the names are short.
- [Changed] The expanded sheet's HP, Stress and Armor are smaller cards in a 2×2 grid, with Evasion and Proficiency beside Armor, which makes the Resources block shorter.
- [Changed] An extra resource of up to 12 points fits on one row of the sidebar.

# 0.2.0

- [Added] Items have a "Store in a container" menu entry; with several containers it asks which one.
- [Added] Dragging an item near the top or bottom of the inventory scrolls the list.
- [Fixed] The character sheet header shows class and subclass on one line and community and ancestry on the next, instead of wrapping long names wherever they run out of room.
- [Fixed] Opening a character's settings from the sheet no longer offers the player the Nice Sheet.

# 0.1.1

- [Fixed] Party cards show class and subclass on one line and community and ancestry on the next, instead of wrapping long names and pushing the card out of line with its neighbour.
- [Fixed] A character's portrait on the party card is as tall as the name, heritage and Hope beside it, leaving no gap below it.
- [Changed] A character's Evasion sits in the top corner of the party card, beside the name, which makes the card shorter.
- [Changed] Adversaries on the party sheet show their tier, type and standard attack beside the name.
- [Fixed] A companion's portrait on the party sheet is as tall as the ring cards beside it.
- [Changed] The party sheet's group titles no longer show a member count.
- [Changed] With the Massive Damage rule on, adversaries on the party sheet show Massive as a fourth band of the thresholds bar, keeping the row short.
- [Fixed] The party sheet shows the Massive Damage band even when it is 0.
- [Fixed] The numbers in the party sheet's threshold diamonds sit centred instead of half a pixel high.

# 0.1.0

- [Added] A Nice Party Sheet, used by default for parties: member cards with Hope, Hit Points, Stress, Armor, Evasion, damage thresholds and traits, with companions, adversaries and NPCs in groups of their own.
- [Added] The party sheet's buttons start a Tag Team or a Group Roll, and give the GM a short and a long rest. Other modules can add, remove or reorder them through the `dh-nice-sheets.partyActions` hook (see docs/DEVELOPERS.md).
- [Added] The party Inventory tab, with the party's coins and containers.
- [Added] A party Notes tab, hidden unless the GM turns on "Show the party Notes tab". Players don't see the GM's secret blocks in it.
- [Added] The party art fills the sheet's background, and an info icon explains what art suits it.
- [Added] Choosing a party from the character sheet now uses a picker in the sheet's style.
- [Changed] Characters now open in the Nice Sheet by default, unless the GM already chose another Default Sheet.
- [Changed] The Tag Team button on the character sheet opens the system's Tag Team window.
- [Changed] Coins can be dragged from the character sheet's purse, as on the system's sheet.

# 0.0.3

* Hit Points, Stress and Armor are now cards with a ring around an icon, one segment per slot. Left click marks one, right click clears one, and the name shows when you hover the card.
* The collapsed sheet shows Hope as a fourth card, next to Hit Points, Stress and Armor.
* A card changes as soon as you click it, without waiting for the server, and quick clicks no longer count as one.
* A loss now shakes the card and turns it red, and a recovery lifts it and turns it green.
* The Resources title stays in place when the death move is available.
* The traits in the collapsed sheet's strip no longer show tooltips.

# 0.0.2

* First release.
