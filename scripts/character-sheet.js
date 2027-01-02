/*!
 * Daggerheart: Nice Sheets
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

import { FLAGS, MODULE_ID, RESOURCE_ICONS, SETTINGS, TEMPLATE_PATH } from "./constants.js";
import { ContainerSheetMixin } from "./containers.js";
import {
  collapsedGroupsOf, describeTraits, reportSheetFailure, ringCard, syncLoopingAnimations, toggleGroup, track,
  traitAttributes
} from "./helpers.js";
import { defineNiceLevelUp } from "./levelup.js";
import { RING_FLASHES, VitalCards } from "./vital-cards.js";

/*
 * What this sheet relies on from the Daggerheart system beyond its document data, checked against
 * 2.15.1. None of it is documented API, so when a system update breaks the sheet, start here:
 * - Class paths: `game.system.api.applications.sheets.actors.Character` and
 *   `.sheetConfigs.CharacterSettings`.
 * - The `settingSheet` getter of the system's actor sheet, overridden to swap in our settings window.
 * - The private `levelManagement` handler, reached through `this.options.actions` (#onLevelUp), and
 *   the `viewLevelups` action name of the window control we take over. The level-up windows list
 *   their own dependencies in levelup.js.
 * - PARTS ids: the system prepares each part's context by its id, so ours keep the system's names.
 * - Keys of the system's render context: tabs, attributes, equippedItems, inventory (its
 *   `sections` and `currencies`), featureGroups, background, connections, isDeath, beastformActive
 *   (the `beastform` effect, if any).
 * - A Beastform puts its art on the character's prototype token, and the token's own back when it ends.
 * - Settings and schema: `variantRules.massiveDamage`, `LevelTiers` tiers' `levels.end`, and the
 *   party schema's `tagTeam.initiator.cost`.
 * - The Tag Team button opens `game.system.api.applications.dialogs.TagTeamDialog(party)`, the
 *   party taken from `game.actors.party` (the active one) and `actor.parties`.
 * - The filters: inventory search on `input.search-inventory` inside
 *   `[data-application-part="inventory"] .items-section`; the loadout filters, whose hiding is
 *   undone (_attachPartListeners).
 * - Markup of the system's item partials: `.inventory-item[data-item-id]`, `.controls >
 *   [data-action="triggerContextMenu"]`, `.item-name`, `.img-portrait`;
 *   and `.character-details`, the heritage context menu's selector.
 * - The loadout, the vault and the inventory (all but consumables) pass `showActions` to the
 *   system's item partials, as its own sheet does, so those rows show their action buttons.
 * - Domain cards: `system.recallCost`, `system.inVault` and `system.toggleVault(event, toVault,
 *   isRecall)`, which asks for the Stress in a dialog of its own when `isRecall` is set.
 * - An item's `system.actions`, and each action's `cost` entries (`key`, `value`).
 * - Damage alone, as the system's "Damage" menu entry rolls it: `attack.prepareConfig(event)`, then
 *   `attack.workflow.get("damage").execute(config, null, true)`. The character's own attack (unarmed
 *   or the Beastform's) sits on a `[data-type="attack"]` row.
 * - Its compact rows are draggable, and a drop reaches `_onDropItem(event, item)` with the event's
 *   target inside the row under the pointer.
 * - Coins drag from `.currency[data-currency] .drag-handle` (the base actor sheet's `dragDrop` and
 *   `_onDragStart`).
 * - Action names in the templates, among them `toggleArmorMangement` (the system's spelling).
 * - `system.updateArmorValue({ value })`, which spreads a signed armor change over the armor
 *   sources (VitalCards#step).
 * - Containers list their own dependencies in containers.js.
 */

/** Width of a collapsed sheet, which shows the sidebar alone. */
const COLLAPSED_WIDTH = 270;

/** Height the sidebar's item list keeps; with less room left the whole sidebar scrolls instead. */
const SIDEBAR_LIST_MIN_HEIGHT = 200;

/**
 * What flashes when a vital changes: its ring card, plus for Hope the header row and, on a gain,
 * the art and the sheet behind it. HP, stress and armor slots fill up as things get worse, so
 * "up" is a loss for them and a gain for Hope.
 */
const VITAL_FLASHES = Object.freeze({
  ...RING_FLASHES,
  hope: {
    card: ".nice-ring-card.hope",
    up: "flash-gain",
    down: "flash-spend",
    alsoUp: ".nice-hope, .nice-backdrop, .nice-backdrop-hope, .nice-hope-glow",
    alsoDown: ".nice-hope"
  }
});

/**
 * Build the sheet class. It extends the system's own CharacterSheet so that every action, context
 * menu, drag-and-drop handler, filter and roll keeps working untouched; only the templates, the
 * context additions used by those templates, and the CSS scope are ours. Because render hooks fire
 * for every class in the inheritance chain, modules that listen to `renderCharacterSheet` keep
 * receiving this sheet too.
 *
 * @returns {typeof foundry.applications.sheets.ActorSheetV2}
 */
export function defineNiceCharacterSheet() {
  const SystemCharacterSheet = game.system.api.applications.sheets.actors.Character;
  const { NiceLevelUp, NiceLevelUpView } = defineNiceLevelUp();

  /**
   * The system's settings window (wrench button) dressed as the sheet. It carries the module class,
   * so the sheet's tokens, panels, trait plaques and tabs apply here too, plus its own class for
   * what only this window needs. Every part is ours, but the inputs keep the system's field names,
   * so its submit-on-change form and its experience actions work unchanged.
   */
  class NiceCharacterSettings extends game.system.api.applications.sheetConfigs.CharacterSettings {
    /** @inheritdoc */
    static DEFAULT_OPTIONS = {
      // Pinned dark like the sheet; see NiceCharacterSheet.DEFAULT_OPTIONS.
      classes: [MODULE_ID, `${MODULE_ID}-settings`, "themed", "theme-dark"],
      // A little wider than the system's 455px, so six plaques fit their trait names.
      position: { width: 540 }
    };

    /** @inheritdoc */
    static PARTS = {
      header: {
        id: "header",
        template: `${TEMPLATE_PATH}/settings-header.hbs`
      },
      tabs: {
        template: `${TEMPLATE_PATH}/settings-tabs.hbs`
      },
      details: {
        id: "details",
        template: `${TEMPLATE_PATH}/settings-details.hbs`,
        templates: [`${TEMPLATE_PATH}/trait-fx.hbs`]
      },
      experiences: {
        id: "experiences",
        template: `${TEMPLATE_PATH}/settings-experiences.hbs`,
        scrollable: [".nice-scroll"]
      }
    };

    /** Whether a full render has completed; see NiceCharacterSheet#settled. */
    #settled = false;

    /** @inheritdoc */
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      // Without the plaques the window still opens, with the system's own fields below them.
      try {
        // The plaques edit the base values, so they are ranked on those rather than on the
        // prepared ones that include bonuses.
        context.nice = { traits: describeTraits(traitAttributes(this.document, this.document._source.system.traits)) };
      } catch (error) {
        reportSheetFailure(error);
        context.nice = {};
      }
      return context;
    }

    /** @inheritdoc */
    async _renderHTML(context, options) {
      try {
        return await super._renderHTML(context, options);
      } catch (error) {
        reportSheetFailure(error);
        throw error;
      }
    }

    /** @inheritdoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      if (this.#settled) this.element.classList.add("nice-settled");
      this.#settled = true;
      syncLoopingAnimations(this.element);
    }

    /** @inheritdoc */
    _onClose(options) {
      super._onClose(options);
      this.#settled = false;
    }
  }

  return class NiceCharacterSheet extends ContainerSheetMixin(SystemCharacterSheet) {
    /** @inheritdoc */
    static DEFAULT_OPTIONS = {
      // The sheet is designed dark only. DocumentSheetV2 adds `themed theme-<x>` from the sheet
      // config only when `themed` is not already there, so declaring it here pins the window dark
      // and lets core and system partials inside it resolve their dark variables too.
      // The second class scopes the character layout, which the party window must not inherit.
      classes: [MODULE_ID, `${MODULE_ID}-character`, "themed", "theme-dark"],
      // The system's character sheet is resizable; this one keeps its designed size (the collapse
      // toggle aside), so the core resize handle is not even added to the frame.
      window: { resizable: false },
      position: { width: 900, height: 720 },
      actions: {
        niceLevelUp: NiceCharacterSheet.#onLevelUp,
        viewLevelups: NiceCharacterSheet.#onViewLevelUps,
        niceToggleFavorite: NiceCharacterSheet.#onToggleFavorite,
        niceRecallCard: NiceCharacterSheet.#onRecallCard,
        niceRollDamage: NiceCharacterSheet.#onRollDamage,
        niceToggleCollapse: NiceCharacterSheet.#onToggleCollapse,
        niceToggleGroup: toggleGroup,
        niceToggleResource: NiceCharacterSheet.#onToggleResource,
        // A right click reaches actions as an `auxclick` with button 2 only when it is listed.
        niceStepResource: { handler: NiceCharacterSheet.#onStepResource, buttons: [0, 2] },
        niceTagTeam: NiceCharacterSheet.#onTagTeam,
        niceViewParty: NiceCharacterSheet.#onViewParty
      }
    };

    /**
     * What templates/inventory.hbs passes to the rows of each type's section, besides the quantity.
     * A row's icon uses the item only when `isUsable` or `showActions` is set.
     */
    static CONTAINER_ROWS = {
      weapon: { showActions: true, isUsable: true },
      armor: { showActions: true, isUsable: true },
      consumable: { isUsable: true },
      loot: { showActions: true, isUsable: true }
    };

    /** @inheritdoc */
    static PARTS = {
      limited: {
        id: "limited",
        scrollable: [".nice-limited"],
        template: `${TEMPLATE_PATH}/limited.hbs`
      },
      sidebar: {
        id: "sidebar",
        scrollable: ["", ".shortcut-items-section"],
        template: `${TEMPLATE_PATH}/sidebar.hbs`,
        templates: [`${TEMPLATE_PATH}/ring-card.hbs`]
      },
      header: {
        id: "header",
        template: `${TEMPLATE_PATH}/header.hbs`,
        templates: [`${TEMPLATE_PATH}/trait-fx.hbs`]
      },
      features: {
        id: "features",
        scrollable: [".nice-scroll"],
        template: `${TEMPLATE_PATH}/features.hbs`,
        templates: [`${TEMPLATE_PATH}/group-toggle.hbs`]
      },
      loadout: {
        id: "loadout",
        scrollable: [".items-section"],
        template: `${TEMPLATE_PATH}/loadout.hbs`
      },
      inventory: {
        id: "inventory",
        scrollable: [".items-section"],
        template: `${TEMPLATE_PATH}/inventory.hbs`,
        templates: [`${TEMPLATE_PATH}/group-toggle.hbs`, `${TEMPLATE_PATH}/container.hbs`]
      },
      biography: {
        id: "biography",
        scrollable: [".items-section"],
        template: `${TEMPLATE_PATH}/biography.hbs`
      },
      effects: {
        id: "effects",
        scrollable: [".nice-scroll"],
        template: `${TEMPLATE_PATH}/effects.hbs`
      }
    };

    /** The ring cards' click queue and flashes. */
    #vitals = new VitalCards(VITAL_FLASHES, () => this.render());

    /**
     * Whether a full render has already completed. Entrance animations (shield rise, name shimmer)
     * are gated on this through the `nice-settled` class, so they play once per window and not on
     * every re-render caused by a pip click.
     * @type {boolean}
     */
    #settled = false;

    /** @type {NiceCharacterSettings} */
    #settingSheet;

    /**
     * Ids of the items the sidebar lists on its own, from the last context preparation.
     * @type {Set<string>}
     */
    #inSidebar = new Set();

    /**
     * Id of the favorite being dragged from the sidebar, for the drop line: `dragover` cannot read
     * the drag data.
     * @type {string|null}
     */
    #draggedFavorite = null;

    /**
     * Width the window had before it was collapsed, restored on expand. Unset when the sheet was
     * opened already collapsed; the default width is used then.
     * @type {number|undefined}
     */
    #expandedWidth;

    /**
     * Watches the sidebar's height to switch it between scrolling its item list alone and
     * scrolling as a whole (see `#fitSidebar`).
     * @type {ResizeObserver}
     */
    #sidebarObserver = new ResizeObserver(([entry]) => NiceCharacterSheet.#fitSidebar(entry.target));

    /**
     * The open party menu, its button, and the controller of the document listeners that close it.
     * @type {{menu: HTMLElement, button: HTMLElement, controller: AbortController}|null}
     */
    #partyMenu = null;

    /** Delay before a trait's verbs show; a quick pass over the plaques shows nothing. */
    static #VERBS_DELAY_MS = 300;

    /** The pending show of a trait's verbs. */
    #verbsTimer = null;

    /** When a trait's verbs were last hidden, from `performance.now()`. */
    #verbsHiddenAt = -Infinity;

    /**
     * The system resolves this from the actor type's metadata and caches it in its own private
     * field, so overriding the getter is the only way to swap in our settings window.
     * @override
     */
    get settingSheet() {
      return (this.#settingSheet ??= new NiceCharacterSettings({ document: this.document }));
    }

    /**
     * Save the Notes text while it is typed, a moment after the last key. The update skips the
     * re-render so the caret stays where it is; leaving the field submits the form as usual.
     * @type {(value: string) => void}
     */
    #saveNotes = foundry.utils.debounce(value => {
      this.document.update({ [`flags.${MODULE_ID}.${FLAGS.notes}`]: value }, { render: false });
    }, 800);

    /** @inheritdoc */
    _initializeApplicationOptions(options) {
      const applicationOptions = super._initializeApplicationOptions(options);
      // The system scopes its character layout under the `character` class. Dropping it gives this
      // sheet a clean layout slate while `daggerheart sheet dh-style actor` keep styling the shared
      // partials (inventory rows, fieldsets, inputs, tooltips) exactly as the system does.
      applicationOptions.classes = applicationOptions.classes.filter(c => c !== "character");
      // A sheet saved as collapsed opens at the collapsed width; `_renderFrame` adds the class.
      if (NiceCharacterSheet.#isSavedCollapsed(applicationOptions.document)) {
        applicationOptions.position.width = COLLAPSED_WIDTH;
      }
      return applicationOptions;
    }

    /**
     * Whether this browser saved the actor's sheet as collapsed.
     * @param {foundry.documents.Actor} actor
     */
    static #isSavedCollapsed(actor) {
      return game.settings.get(MODULE_ID, SETTINGS.collapsedSheets).includes(actor.uuid);
    }

    /**
     * Apply the saved collapsed state and add the collapse toggle to the window header. The frame
     * is rebuilt each time a closed sheet reopens, while the instance and its options are reused,
     * so the state is read here rather than when the options are initialized.
     * @inheritdoc
     */
    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      frame.classList.toggle("nice-collapsed", NiceCharacterSheet.#isSavedCollapsed(this.document));
      const button = document.createElement("button");
      button.type = "button";
      button.className = "header-control icon fa-solid nice-collapse-toggle";
      button.dataset.action = "niceToggleCollapse";
      this.window.header.prepend(button);
      NiceCharacterSheet.#syncCollapseToggle(button, frame.classList.contains("nice-collapsed"));
      return frame;
    }

    /* -------------------------------------------- */
    /*  Context                                     */
    /* -------------------------------------------- */

    /** @inheritdoc */
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      // The system's Biography tab opens with the Notes; its own fields sit below, if shown at all.
      context.tabs.biography = { ...context.tabs.biography, label: "DH_NICE_SHEETS.Notes.tab" };
      // What the sheet adds reads system internals (see the list at the top of this file). When an
      // update breaks one, the sheet still opens with what the system provides, and the user is told.
      try {
        context.nice = this.#prepareNiceContext(context);
      } catch (error) {
        reportSheetFailure(error);
        context.nice = {};
      }
      return context;
    }

    /**
     * The sheet's own additions to the render context, read by the templates as `nice`.
     * @param {object} context  The system's render context.
     */
    #prepareNiceContext(context) {
      const system = this.document.system;
      const { hitPoints, stress, hope } = system.resources;
      const armor = system.armorScore;
      // A ring card click the server has not confirmed yet renders as clicked.
      const shown = key => this.#vitals.shown(this.document, key);

      // Items the sidebar already lists on its own. A favorite among them stays out of the
      // Favorites section, and their rows get no star, so nothing shows up twice.
      const inSidebar = new Set([
        ...context.equippedItems.map(item => item.id),
        ...system.domainCards.loadout.map(card => card.id)
      ]);
      this.#inSidebar = inSidebar;

      const collapsedGroups = collapsedGroupsOf(this.document);

      return {
        collapsedGroups,
        inventory: this.containerInventory(context.inventory, collapsedGroups),
        notes: {
          name: `flags.${MODULE_ID}.${FLAGS.notes}`,
          value: this.document.getFlag(MODULE_ID, FLAGS.notes) ?? ""
        },
        showBiography: game.settings.get(MODULE_ID, SETTINGS.showBiography),
        traits: describeTraits(context.attributes),
        hitPoints: ringCard(shown("hitPoints"), hitPoints.max, RESOURCE_ICONS.hitPoints),
        stress: ringCard(shown("stress"), stress.max, RESOURCE_ICONS.stress),
        armor: ringCard(shown("armor"), armor.max, RESOURCE_ICONS.armor),
        // Homebrew resources (game settings) and feature-granted ones; the system only shows them
        // in a locked tooltip off the Hope row, here they sit as tracks under the vitals.
        extraResources: Object.entries(system.availableExtraResources).map(([key, resource]) => {
          const { value, max } = system.resources[key] ?? {};
          return {
            key,
            label: game.i18n.localize(resource.label),
            fullIcon: resource.images?.full ?? { value: "fa-solid fa-circle", isIcon: true, opacity: 1 },
            emptyIcon: resource.images?.empty ?? { value: "fa-regular fa-circle", isIcon: true, opacity: 1 },
            ...track(value, max)
          };
        }),
        // The header's Hope row reads `pips`, which the ring card passes through from its track.
        hope: ringCard(shown("hope"), hope.max, RESOURCE_ICONS.hope, system.scars ?? 0),
        tagTeam: NiceCharacterSheet.#tagTeam(shown("hope")),
        scars: Array.fromRange(system.scars ?? 0),
        thresholds: system.damageThresholds,
        // The Massive Damage variant rule: at or above twice Severe marks 4 HP (see the system's
        // Actor#convertDamageToThreshold). Shown only while the rule is on.
        massiveDamage: game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.variantRules)
          .massiveDamage.enabled ? system.damageThresholds.severe * 2 : null,
        domains: system.domainData,
        level: system.levelData.level.changed,
        canLevelUp: system.levelData.canLevelUp,
        // At the last level the badge stops offering a level up, unless one is still pending.
        canRaiseLevel: system.levelData.canLevelUp || system.levelData.level.current < NiceCharacterSheet.#maxLevel,
        needsSetup: system.needsCharacterSetup,
        loadoutSlot: system.loadoutSlot,
        hasParties: this.document.parties.size > 0,
        manyParties: this.document.parties.size > 1,
        backdrop: this.#backdrop(context.beastformActive),
        // Keyed: the system's drag reads the currency key off the chip.
        currencies: Object.entries(context.inventory?.currencies ?? {})
          .filter(([, currency]) => currency.enabled)
          .map(([key, currency]) => ({ key, ...currency })),
        favorites: this.#favorites().filter(item => !inSidebar.has(item.id))
      };
    }

    /**
     * Every favorite, in the order the user dragged them to; those never placed follow, by name. The
     * order is a list of ids on the character. The items' own `sort` would shuffle the Inventory too,
     * and a number on each item would follow it to another character. Ids of items that are gone or
     * no longer favorites are ignored, and leave the list at the next drag.
     * @returns {foundry.documents.Item[]}
     */
    #favorites() {
      const rank = new Map((this.document.getFlag(MODULE_ID, FLAGS.favoriteOrder) ?? []).map((id, index) => [id, index]));
      const placed = item => rank.get(item.id) ?? rank.size;
      return this.document.items
        .filter(item => item.getFlag(MODULE_ID, FLAGS.favorite))
        .sort((a, b) => placed(a) - placed(b) || a.name.localeCompare(b.name, game.i18n.lang));
    }

    /**
     * The faint art behind the whole sheet: the character's, or the Beastform's while transformed.
     * The system puts the form's images on the prototype token, in the ring's subject when the token
     * uses the dynamic ring; with the ring off that subject may still be a stock icon, so it is read
     * only then. Placeholder silhouettes and unresolved wildcard paths are skipped.
     * @param {ActiveEffect} [transformed]  The active `beastform` effect.
     * @returns {string|null}
     */
    #backdrop(transformed) {
      const usable = src => (src && src !== CONST.DEFAULT_TOKEN && !src.includes("*") ? src : null);
      const { ring, texture } = this.document.prototypeToken;
      const form = transformed && ((ring.enabled && usable(ring.subject.texture)) || usable(texture.src));
      return form || usable(this.document.img);
    }

    /**
     * Set an extra resource from its track, the way the system's resource tooltip does: clicking a
     * filled pip empties it and everything after it, clicking an empty one fills up to it.
     * @this {NiceCharacterSheet}
     * @param {PointerEvent} event
     * @param {HTMLElement} target
     */
    static async #onToggleResource(event, target) {
      const { resource: key, value: index } = target.dataset;
      const current = this.document.system.resources[key]?.value ?? 0;
      const clicked = Number(index);
      await this.document.update({ [`system.resources.${key}.value`]: clicked <= current ? clicked - 1 : clicked });
    }

    /**
     * Step a vital by one from its ring card: left click adds, right click removes. The card shows
     * the new value and plays its flash at once; VitalCards#step queues the save.
     * @this {NiceCharacterSheet}
     * @param {PointerEvent} event
     * @param {HTMLElement} target
     */
    static #onStepResource(event, target) {
      if (!this.isEditable) return;
      this.#vitals.step(event, target, this.document);
    }

    /**
     * Highest level a character can reach: the end of the last tier in the system's Level Tiers
     * setting, the same cap the system's `Actor#updateLevel` applies.
     * @type {number}
     */
    static get #maxLevel() {
      const { tiers } = game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.LevelTiers);
      return Math.max(...Object.values(tiers).map(tier => tier.levels.end));
    }

    /**
     * Hope a Tag Team costs: the default the system's own Tag Team dialog charges the initiator.
     * @type {number}
     */
    static get #tagTeamCost() {
      return CONFIG.Actor.dataModels.party.schema.getField("tagTeam.initiator.cost").initial;
    }

    /**
     * Describe the Tag Team indicator: lit while the character has the Hope to start one.
     * @param {number} hope
     */
    static #tagTeam(hope) {
      const cost = NiceCharacterSheet.#tagTeamCost;
      const ready = hope >= cost;
      return {
        ready,
        tooltip: game.i18n.format(`DH_NICE_SHEETS.TagTeam.${ready ? "ready" : "noHope"}`, { cost })
      };
    }

    /**
     * Open the system's Tag Team dialog for the character's party, the same one the party sheet's
     * Tag Team button opens: the active party when the character is in it, else its first party.
     * A character in no party has no dialog to open, so the click announces the wish in chat
     * instead and the table runs the Tag Team itself. The card follows Daggerheart: Quick Actions'
     * chat card look.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static async #onTagTeam() {
      const actor = this.document;
      const cost = NiceCharacterSheet.#tagTeamCost;
      if ((actor.system.resources.hope.value ?? 0) < cost) return;
      const active = game.actors.party;
      const party = actor.parties.has(active) ? active : actor.parties.first();
      if (party) {
        new game.system.api.applications.dialogs.TagTeamDialog(party).render({ force: true });
        return;
      }
      const gold = "#C9A060";
      const name = foundry.utils.escapeHTML(actor.name);
      const content = `
        <div class="chat-card" style="border: 2px solid ${gold}; border-radius: 8px; overflow: hidden;">
          <header class="card-header flexrow" style="background: #191919 !important; padding: 8px; border-bottom: 2px solid ${gold};">
            <h3 class="noborder" style="margin: 0; font-weight: bold; color: ${gold} !important; font-family: 'Aleo', serif; text-align: center; text-transform: uppercase; letter-spacing: 1px; width: 100%;">${game.i18n.localize("DH_NICE_SHEETS.TagTeam.label")}</h3>
          </header>
          <div class="card-content" style="background: #141414; padding: 20px; min-height: 120px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center;">
            <i class="fa-solid fa-people-arrows" style="color: ${gold}; font-size: 2em;"></i>
            <div style="color: #ffffff; font-size: 1.2em; font-family: 'Aleo', serif; text-shadow: 1px 1px 2px #000;">${game.i18n.format("DH_NICE_SHEETS.TagTeam.chat", { name })}</div>
            <div style="color: #777; font-size: 0.85em;">${game.i18n.format("DH_NICE_SHEETS.TagTeam.cost", { cost })}</div>
          </div>
        </div>`;
      const ChatMessage = foundry.documents.ChatMessage.implementation;
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor }),
        content,
        style: CONST.CHAT_MESSAGE_STYLES.OTHER
      });
    }

    /* -------------------------------------------- */
    /*  Actions                                     */
    /* -------------------------------------------- */

    /**
     * Open the character's party. With more than one, a menu under the button lists them. It
     * replaces the system's party list, a locked core tooltip that closes only once the pointer
     * moves away from it; this one closes on a pick, a press outside it, or Escape.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static #onViewParty(event, target) {
      const parties = [...this.document.parties];
      if (parties.length <= 1) {
        parties[0]?.sheet.render({ force: true });
        return;
      }
      const wasOpen = this.#partyMenu?.menu.isConnected;
      this.#closePartyMenu();
      if (!wasOpen) this.#openPartyMenu(target, parties);
    }

    /**
     * Build the party menu after its button, inside the header part, so a re-render of the part
     * takes it away too.
     * @param {HTMLElement} button
     * @param {Actor[]} parties
     */
    #openPartyMenu(button, parties) {
      const menu = document.createElement("div");
      menu.className = "nice-party-menu";
      menu.setAttribute("role", "menu");
      const activeId = game.actors.party?.id;
      for (const party of parties) {
        const item = document.createElement("button");
        item.type = "button";
        item.setAttribute("role", "menuitem");
        const img = document.createElement("img");
        img.src = party.img;
        img.alt = "";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = party.name;
        item.append(img, name);
        if (party.id === activeId) {
          const flag = document.createElement("i");
          flag.className = "fa-solid fa-flag";
          flag.dataset.tooltip = "DH_NICE_SHEETS.Party.active";
          item.append(flag);
        }
        item.addEventListener("click", () => {
          this.#closePartyMenu();
          party.sheet.render({ force: true });
        });
        menu.append(item);
      }
      // Escape stops here, before core's keybindings on window would close the sheet.
      menu.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        this.#closePartyMenu({ focus: true });
      });
      button.after(menu);
      // The button's own tooltip would sit over the list.
      game.tooltip.deactivate();

      const controller = new AbortController();
      this.#partyMenu = { menu, button, controller };
      // A press on the button is left to its click, which toggles the menu.
      document.addEventListener("pointerdown", event => {
        if (!menu.isConnected || !(menu.contains(event.target) || button.contains(event.target))) this.#closePartyMenu();
      }, { capture: true, signal: controller.signal });
      menu.querySelector("button").focus();
    }

    /**
     * Close the party menu, if one is open.
     * @param {object} [options]
     * @param {boolean} [options.focus=false]  Give the focus back to the menu's button.
     */
    #closePartyMenu({ focus = false } = {}) {
      if (!this.#partyMenu) return;
      const { menu, button, controller } = this.#partyMenu;
      this.#partyMenu = null;
      controller.abort();
      menu.remove();
      if (focus && button.isConnected) button.focus();
    }

    /**
     * The level badge is read-only; clicking it asks before leveling up. On confirmation the level
     * is raised through the actor's own `updateLevel` (what the system's level input does) and our
     * level-up manager opens. A level up that is already pending just reopens the manager. A
     * character still missing its setup, class or subclass goes to the system's `levelManagement`
     * action instead, reached via the options map because the handler is private to the system
     * class: it opens character creation or explains what is missing.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static async #onLevelUp(event, target) {
      const { level, canLevelUp } = this.document.system.levelData;
      const next = canLevelUp ? level.changed : level.current + 1;
      const confirmed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "DH_NICE_SHEETS.LevelUp.title", icon: "fa-solid fa-angles-up" },
        content: `<p>${game.i18n.format(canLevelUp ? "DH_NICE_SHEETS.LevelUp.pending" : "DH_NICE_SHEETS.LevelUp.content", {
          name: foundry.utils.escapeHTML(this.document.name),
          level: next
        })}</p>`,
        yes: { default: true },
        rejectClose: false
      });
      if (!confirmed) return;
      if (!canLevelUp) await this.document.updateLevel(next);
      const { needsCharacterSetup, class: { value, subclass } } = this.document.system;
      if (!needsCharacterSetup && value && subclass) return new NiceLevelUp(this.document).render({ force: true });
      const levelManagement = this.options.actions.levelManagement;
      const handler = typeof levelManagement === "function" ? levelManagement : levelManagement?.handler;
      await handler?.call(this, event, target);
    }

    /**
     * The window control that lists the advancements taken so far, in our dress.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static #onViewLevelUps() {
      new NiceLevelUpView(this.document).render({ force: true });
    }

    /**
     * Pin an item to the sidebar's Favorites section, or unpin it. The flag is removed rather than
     * set to false, so unpinned items carry no leftover data.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static async #onToggleFavorite(event, target) {
      const item = this.itemFromTarget(target);
      if (!item) return;
      if (item.getFlag(MODULE_ID, FLAGS.favorite)) await item.unsetFlag(MODULE_ID, FLAGS.favorite);
      else await item.setFlag(MODULE_ID, FLAGS.favorite, true);
    }

    /**
     * Recall a card from the vault for its Stress cost, as the system's context menu entry does.
     * The row's arrow still moves it for free, which is the rule during downtime.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static async #onRecallCard(event, target) {
      await this.itemFromTarget(target)?.system.toggleVault(event, false, true);
    }

    /**
     * Roll an attack's damage without the attack roll, the way the system's "Damage" menu entry does.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static async #onRollDamage(event, target) {
      const attack = this.#attackOf(target.closest(".inventory-item"));
      // The config keeps its roll data: conditional damage effects read it to know this is an attack.
      const config = await attack?.prepareConfig(event);
      if (!config) return;
      await attack.workflow.get("damage").execute(config, null, true);
    }

    /**
     * The attack behind an equipment row: the equipped weapon's, or the character's own (unarmed, or
     * the Beastform's) on the row the system shows when no weapon is equipped.
     * @param {HTMLElement} row
     */
    #attackOf(row) {
      if (row.dataset.type === "attack") return this.document.system.attack;
      const item = this.document.items.get(row.dataset.itemId);
      return item?.type === "weapon" && item.system.equipped ? item.system.attack : null;
    }

    /**
     * Dropping a favorite on another one in the sidebar places it above or below, by the half of the
     * row under the pointer. Every other drop goes on to the containers and the system.
     * @inheritdoc
     */
    async _onDropItem(event, item) {
      const row = event.target.closest(".favorites-section [data-item-id]");
      const target = row && this.document.items.get(row.dataset.itemId);
      const reorders = this.isEditable && target && item.parent === this.document
        && item.getFlag(MODULE_ID, FLAGS.favorite) && !this.#inSidebar.has(item.id);
      if (!reorders) return super._onDropItem(event, item);
      if (item === target) return null;
      // Every favorite is written, not only the listed ones, so one that is equipped for now keeps
      // its place.
      const ids = this.#favorites().map(favorite => favorite.id).filter(id => id !== item.id);
      ids.splice(ids.indexOf(target.id) + (NiceCharacterSheet.#dropsBelow(event, row) ? 1 : 0), 0, item.id);
      await this.document.setFlag(MODULE_ID, FLAGS.favoriteOrder, ids);
      return item;
    }

    /**
     * Whether the pointer is in the lower half of a row.
     * @param {DragEvent} event
     * @param {HTMLElement} row
     */
    static #dropsBelow(event, row) {
      const { top, height } = row.getBoundingClientRect();
      return event.clientY > top + height / 2;
    }

    /**
     * Collapse the sheet to its sidebar, or expand it back. Only the window class and width change,
     * so nothing re-renders: the sidebar always carries the traits strip and the Hope card, and
     * the CSS shows them while collapsed. The choice is saved per actor in this browser.
     * @this {NiceCharacterSheet}
     * @type {ApplicationClickAction}
     */
    static async #onToggleCollapse(event, target) {
      const collapsed = !this.element.classList.contains("nice-collapsed");
      if (collapsed) this.#expandedWidth = this.position.width;
      // The class goes first: it lifts the window's CSS minimum width that would hold it open.
      this.element.classList.toggle("nice-collapsed", collapsed);
      NiceCharacterSheet.#syncCollapseToggle(target, collapsed);
      this.setPosition({
        width: collapsed ? COLLAPSED_WIDTH : (this.#expandedWidth ?? NiceCharacterSheet.DEFAULT_OPTIONS.position.width)
      });

      const uuids = new Set(game.settings.get(MODULE_ID, SETTINGS.collapsedSheets));
      if (collapsed) uuids.add(this.document.uuid);
      else uuids.delete(this.document.uuid);
      await game.settings.set(MODULE_ID, SETTINGS.collapsedSheets, [...uuids]);
    }

    /**
     * Point the collapse toggle's arrows and tooltip at what a click will do.
     * @param {HTMLButtonElement} button
     * @param {boolean} collapsed
     */
    static #syncCollapseToggle(button, collapsed) {
      button.classList.toggle("fa-angles-right", collapsed);
      button.classList.toggle("fa-angles-left", !collapsed);
      const label = game.i18n.localize(`DH_NICE_SHEETS.Collapse.${collapsed ? "expand" : "collapse"}`);
      button.dataset.tooltip = label;
      button.setAttribute("aria-label", label);
    }

    /* -------------------------------------------- */
    /*  Rendering                                   */
    /* -------------------------------------------- */

    /**
     * Remember the Notes field while it is being typed in. Any change to the actor re-renders
     * every part, and the new field would hold the saved text, without what was typed since the
     * last save. The prior element is detached by the time `_syncPartState` runs, so `:focus` can
     * only be read here.
     * @inheritdoc
     */
    _preSyncPartState(partId, newElement, priorElement, state) {
      super._preSyncPartState(partId, newElement, priorElement, state);
      if (partId === "biography") state.niceNotes = priorElement.querySelector(".nice-notes textarea:focus");
    }

    /**
     * Carry the sidebar's scroll mode over to its re-rendered element before the scroll positions
     * are restored; the observer only sets it afterwards, too late for a whole-sidebar scroll.
     * The Notes field being typed in keeps its text, caret and scroll; the pending save still
     * holds the same text.
     * @inheritdoc
     */
    _syncPartState(partId, newElement, priorElement, state) {
      if (partId === "sidebar") newElement.classList.toggle("nice-scroll-all", priorElement.classList.contains("nice-scroll-all"));
      const typed = state.niceNotes;
      const notes = typed && newElement.querySelector(".nice-notes textarea");
      if (notes) notes.value = typed.value;
      // The core refocuses the field here, so the caret is placed after it.
      super._syncPartState(partId, newElement, priorElement, state);
      if (notes) {
        notes.setSelectionRange(typed.selectionStart, typed.selectionEnd, typed.selectionDirection);
        notes.scrollTop = typed.scrollTop;
      }
    }

    /**
     * Keep every Loadout row visible. The system's loadout search and filter menu hide each row
     * they have not matched, and this tab offers neither, so any row they hide is shown again.
     * Set up as the part is attached, before `_onRender` builds those filters. The observer goes
     * away with the part it watches.
     * @inheritdoc
     */
    _attachPartListeners(partId, htmlElement, options) {
      super._attachPartListeners(partId, htmlElement, options);
      if (partId !== "loadout") return;
      new MutationObserver(records => {
        for (const { target } of records) target.hidden = false;
      }).observe(htmlElement, { subtree: true, attributeFilter: ["hidden"] });
    }

    /**
     * A closed sheet keeps its instance, so the next opening would compare its vitals with the
     * ones seen before closing and flash whatever changed meanwhile, and would skip the entrance
     * animations. Both start over instead.
     * @inheritdoc
     */
    _onClose(options) {
      super._onClose(options);
      this.#vitals.reset();
      this.#settled = false;
      this.#sidebarObserver.disconnect();
      this.#closePartyMenu();
      this.#hideVerbs();
      this.#draggedFavorite = null;
    }

    /**
     * Hovering a header trait plaque shows its three example verbs, as the system's sheet does,
     * but not through `data-tooltip`: core waits 500 ms to show one and, on leave, another 500 ms
     * plus a 500 ms fade before it is gone. Lowering `TooltipManager.TOOLTIP_ACTIVATION_MS` would
     * change every tooltip in Foundry, so the sheet drives core's tooltip itself, with its own short
     * delay and an immediate close. The header part is replaced on re-render; listeners on the root
     * survive that, and the settings window's and compact strip's traits are not reached.
     * @inheritdoc
     */
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const plaque = event => event.target.closest?.(".nice-traits .nice-trait");
      // pointerenter/leave don't bubble; a capture listener on the root still sees every plaque.
      this.element.addEventListener("pointerenter", event => {
        const target = plaque(event);
        if (target === event.target) this.#queueVerbs(target);
      }, { capture: true });
      this.element.addEventListener("pointerleave", event => {
        if (plaque(event) === event.target) this.#hideVerbs();
      }, { capture: true });
      // Clicking rolls the trait; the roll dialog should not open under the tooltip.
      this.element.addEventListener("pointerdown", event => {
        if (plaque(event)) this.#hideVerbs();
      });
      this.#markFavoriteDrops();
    }

    /**
     * Draw a line where a dragged favorite would land. The listeners sit on the window element, which
     * outlives every re-render, and are added rather than assigned: DragDrop owns `ondragover`.
     */
    #markFavoriteDrops() {
      const rowOf = event => event.target.closest?.(".favorites-section [data-item-id]");
      const clear = () => {
        for (const row of this.element.querySelectorAll(".nice-drop-before, .nice-drop-after")) {
          row.classList.remove("nice-drop-before", "nice-drop-after");
        }
      };
      // `drop` ends the drag too: a re-render during it can detach the source row, whose `dragend`
      // then never gets here.
      const end = () => {
        clear();
        this.#draggedFavorite = null;
      };
      // Captured, because core's DragDrop stops the event at the row when the drag starts on the
      // item's icon: the browser has already filled `dataTransfer` with the image by then.
      this.element.addEventListener("dragstart", event => {
        this.#draggedFavorite = (this.isEditable && rowOf(event)?.dataset.itemId) || null;
      }, { capture: true });
      this.element.addEventListener("dragover", event => {
        clear();
        const row = this.#draggedFavorite && rowOf(event);
        if (!row || row.dataset.itemId === this.#draggedFavorite) return;
        row.classList.add(NiceCharacterSheet.#dropsBelow(event, row) ? "nice-drop-after" : "nice-drop-before");
      });
      this.element.addEventListener("dragleave", event => {
        if (!event.relatedTarget?.closest?.(".favorites-section")) clear();
      });
      this.element.addEventListener("drop", end);
      this.element.addEventListener("dragend", end);
    }

    /**
     * Show a trait's verbs after the delay, or at once when another plaque's just closed.
     * Reads `CONFIG.DH.ACTOR.abilities[key].verbs`, a Daggerheart internal (checked against 2.15.1).
     * @param {HTMLElement} target  The hovered `.nice-trait`.
     */
    #queueVerbs(target) {
      window.clearTimeout(this.#verbsTimer);
      // Leaving a plaque already closed its tooltip, so "was one just showing" is a timestamp: sliding
      // to the neighbour right after switches at once, as core does between tooltips.
      const warm = performance.now() - this.#verbsHiddenAt < NiceCharacterSheet.#VERBS_DELAY_MS;
      this.#verbsTimer = window.setTimeout(() => {
        if (!target.isConnected) return;
        const verbs = CONFIG.DH.ACTOR.abilities[target.dataset.attribute]?.verbs ?? [];
        const list = document.createElement("ul");
        for (const verb of verbs) list.append(Object.assign(document.createElement("li"), { textContent: game.i18n.localize(verb) }));
        game.tooltip.activate(target, { html: list, cssClass: "nice-trait-verbs", direction: "UP" });
      }, warm ? 0 : NiceCharacterSheet.#VERBS_DELAY_MS);
    }

    /** Cancel a pending show, and close the tooltip when it is a trait's verbs. */
    #hideVerbs() {
      window.clearTimeout(this.#verbsTimer);
      // Only our own tooltip; another one (a domain coin, an item) is left to core.
      if (!game.tooltip.element?.matches(".nice-trait")) return;
      game.tooltip.deactivate();
      this.#verbsHiddenAt = performance.now();
    }

    /**
     * A system partial the templates use can go missing in a system update, and then the sheet
     * cannot open at all, nor reach its own Configure Sheet. The system's sheet opens in its
     * place, so play goes on and the sheet can be switched from there.
     * @inheritdoc
     */
    async _renderHTML(context, options) {
      try {
        return await super._renderHTML(context, options);
      } catch (error) {
        reportSheetFailure(error);
        if (options.isFirstRender) new SystemCharacterSheet({ document: this.document }).render({ force: true });
        throw error;
      }
    }

    /** @inheritdoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      if (this.#settled) this.element.classList.add("nice-settled");
      this.#settled = true;
      syncLoopingAnimations(this.element);
      // The sidebar part is replaced on each of its renders, so the new one is observed.
      const sidebar = this.element.querySelector(".nice-sidebar");
      this.#sidebarObserver.disconnect();
      if (sidebar) this.#sidebarObserver.observe(sidebar);
      if (this.document.testUserPermission(game.user, "LIMITED", { exact: true })) return;
      // No vitals when the sheet's additions failed (see _prepareContext).
      if (context.nice.hitPoints) this.#vitals.sync(this.document, this.element);
      if (this.isEditable) {
        this.#addFavoriteStars();
        this.#addRecallButtons();
        this.#addDamageButtons();
      }
      this.#addHopeCosts();
      this.element.querySelector(".nice-notes textarea")
        ?.addEventListener("input", event => this.#saveNotes(event.target.value));
      // Long item names are cut at 30 characters; the full name is in the item tooltip. Only the
      // leading text node changes, so the system's expand icon beside it survives. Parts that were
      // not re-rendered keep their already cut names, which the flag stops from being cut again.
      for (const name of this.element.querySelectorAll(":is(.inventory-item, .inventory-item-compact) .item-name:not([data-nice-truncated])")) {
        name.dataset.niceTruncated = "";
        const text = name.firstChild;
        if (text?.nodeType !== Node.TEXT_NODE) continue;
        const full = text.data.trim();
        if (full.length > 30) text.data = `${full.slice(0, 30).trimEnd()}… `;
      }
      // Sidebar rows hide their stats line, so the item tooltip the system puts on the icon is
      // also given to the name, the larger target.
      for (const row of this.element.querySelectorAll(".nice-sidebar .inventory-item-compact")) {
        const tooltip = row.querySelector(".img-portrait")?.dataset.tooltip;
        const name = row.querySelector(".item-name");
        if (tooltip && name) name.dataset.tooltip = tooltip;
      }
    }

    /**
     * The vitals sit above the item list and the list scrolls in what is left. With many resources
     * or a short window that leaves only a row or two, so below SIDEBAR_LIST_MIN_HEIGHT the whole
     * sidebar scrolls instead, with the list at full length rather than as a second scroller.
     * @param {HTMLElement} sidebar
     */
    static #fitSidebar(sidebar) {
      const list = sidebar.querySelector(".shortcut-items-section");
      if (!list) return;
      // Measured against the sidebar's content, so it holds whichever way the sidebar scrolls now.
      const listTop = list.getBoundingClientRect().top - sidebar.getBoundingClientRect().top + sidebar.scrollTop;
      sidebar.classList.toggle("nice-scroll-all", sidebar.clientHeight - listTop < SIDEBAR_LIST_MIN_HEIGHT);
    }

    /**
     * Give each item row in the tabs a favorite star beside its menu button. The rows come from
     * the system's partials, so the star is added here instead of in a
     * template. Parts that were not re-rendered keep their old star, so every pass also refreshes
     * its state. Effects, actions and attacks are not items, and rows the sidebar already lists
     * get no star.
     */
    #addFavoriteStars() {
      const rows = this.element.querySelectorAll(".tab .inventory-item[data-item-id]");
      for (const row of rows) {
        const item = ["effect", "action", "attack"].includes(row.dataset.type) ? null : this.document.items.get(row.dataset.itemId);
        const controls = row.querySelector(".controls");
        let star = controls?.querySelector(":scope > .nice-favorite");
        if (!item || !controls || this.#inSidebar.has(item.id)) {
          star?.remove();
          continue;
        }
        if (!star) {
          star = document.createElement("a");
          star.className = "nice-favorite";
          star.dataset.action = "niceToggleFavorite";
          star.innerHTML = '<i class="fa-star" inert></i>';
          const menu = controls.querySelector(':scope > [data-action="triggerContextMenu"]');
          if (menu) menu.before(star);
          else controls.append(star);
        }
        const favorite = !!item.getFlag(MODULE_ID, FLAGS.favorite);
        star.classList.toggle("active", favorite);
        star.firstElementChild.classList.toggle("fa-solid", favorite);
        star.firstElementChild.classList.toggle("fa-regular", !favorite);
        star.dataset.tooltip = `DH_NICE_SHEETS.Favorite.${favorite ? "remove" : "add"}`;
      }
    }

    /**
     * Give each vault card with a recall cost a button that pays it. Added here like the favorite
     * star, and rebuilt on every pass because the cost or the card's place may have changed.
     */
    #addRecallButtons() {
      for (const row of this.element.querySelectorAll(".tab.loadout .inventory-item[data-item-id]")) {
        const controls = row.querySelector(".controls");
        const card = this.document.items.get(row.dataset.itemId);
        const cost = card?.system.inVault ? card.system.recallCost : 0;
        controls?.querySelector(":scope > .nice-recall")?.remove();
        if (!controls || !(cost > 0)) continue;
        const button = document.createElement("a");
        button.className = "nice-recall";
        button.dataset.action = "niceRecallCard";
        button.dataset.tooltip = game.i18n.format("DH_NICE_SHEETS.Recall.tooltip", { cost });
        button.innerHTML = '<i class="fa-solid fa-bolt" inert></i>';
        button.append(`${game.i18n.localize("DAGGERHEART.APPLICATIONS.ContextMenu.recall")} ${cost}`);
        controls.prepend(button);
      }
    }

    /**
     * Give the equipped weapons, or the attack used without one, a button that rolls only damage. It
     * carries no formula, to keep these rows short; the item tooltip has it.
     */
    #addDamageButtons() {
      const rows = ".nice-sidebar .equipment-section .inventory-item, .tab.inventory .inventory-item[data-type=\"weapon\"]";
      for (const row of this.element.querySelectorAll(rows)) {
        const controls = row.querySelector(".controls");
        controls?.querySelector(":scope > .nice-damage-roll")?.remove();
        const damage = this.#attackOf(row)?.damage;
        if (!controls || !(damage?.main || Object.keys(damage?.resources ?? {}).length)) continue;
        const button = document.createElement("a");
        button.className = "nice-damage-roll";
        button.dataset.action = "niceRollDamage";
        button.dataset.tooltip = "DH_NICE_SHEETS.DamageRoll.tooltip";
        button.innerHTML = '<i class="fa-solid fa-burst" inert></i>';
        controls.prepend(button);
      }
    }

    /**
     * Show what each feature and loadout card costs in Hope, as one gem with the number inside: a
     * gem per Hope would make a row of six. It is lit while the character can pay. Shown to every
     * viewer, since it informs and does nothing. No item of the system mixes different Hope costs;
     * the highest one breaks the tie if a homebrew item does. A scalable cost holds its minimum.
     */
    #addHopeCosts() {
      const hope = this.#vitals.shown(this.document, "hope");
      for (const row of this.element.querySelectorAll(":is(.tab.features, .tab.loadout) .inventory-item[data-item-id]")) {
        row.querySelector(".nice-hope-cost")?.remove();
        const item = this.document.items.get(row.dataset.itemId);
        if (!item || item.system.inVault) continue;
        const costs = [...(item.system.actions ?? [])].flatMap(action => action.cost ?? []);
        const cost = Math.max(0, ...costs.filter(c => c.key === "hope").map(c => c.value));
        if (!cost) continue;
        const gem = document.createElement("span");
        gem.className = "nice-hope-cost";
        gem.classList.toggle("lit", hope >= cost);
        gem.dataset.tooltip = game.i18n.format("DH_NICE_SHEETS.HopeCost.tooltip", { cost });
        gem.innerHTML = `<svg viewBox="0 0 24 24" inert><path d="M12 .8 23.2 12 12 23.2 .8 12Z"/><text x="12" y="16.4" text-anchor="middle">${Number(cost)}</text></svg>`;
        row.querySelector(".controls")?.before(gem);
      }
    }
  };
}
