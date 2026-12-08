# Design: staples, "heb ik al", and compact share links

Status: approved by the owner on 2026-11-27. Share links of version 5 and staples are implemented; "heb ik al"
is being implemented.

## Goal

The shopping list contains only what the user must buy.

- **Staples** ("Altijd in huis") are products that most households always have
  and that recipes use in small amounts, such as salt and dried herbs. They are
  never on the shopping list.
- **"Heb ik al"** marks an item of this week's list as already at home. The user
  can undo it.
- The share link carries these choices, so a shared plan gives the same list.
  The link is compact, so the extra data does not make it long.

## 1. Staples

The list is fixed in `public/shopping.js` as `STAPLES`, a set of normalized
ingredient names (`normalizeShoppingName()`). The browser, the PDF, the JSON
download, and shop-at-picnic use the same list.

| Group | Names |
| --- | --- |
| Salt and pepper | peper en zout, zout, peper |
| Oil and vinegar | olijfolie, extra vierge olijfolie, azijn, witte wijnazijn, balsamicoazijn, kruidenazijn |
| Sauces in jars | mosterd, sojasaus, mayonaise, sambal |
| Stock | groentebouillon, groentebouillonblokje, bouillonblokje, bouillon, visbouillonblokje |
| Baking | bakpoeder |
| Dried herbs and spices | cayennepeper, chilivlokken, chilipoeder, chinese vijfkruidenpoeder, italiaanse kruiden, gedroogde italiaanse kruiden, provençaalse kruiden, tijm, gedroogde tijm, oregano, gemberpoeder, kaneelpoeder, kerrie, kerriepoeder, knoflookpoeder, komijn, komijnzaad, kruidnagel, kurkuma, nootmuskaat, paprikapoeder, paprikavlokken, shoarmakruiden, venkelzaad, viskruiden |

Fresh herbs, fresh vegetables such as knoflook, nuts, seeds, kokosmelk,
tomatenpuree, and olives are not staples.

A staple stays in the recipes. Only the shopping list leaves it out:

- **Screen:** a collapsed section "Altijd in huis (niet op de lijst)" under the
  list shows the staples of this week with their totals, so the user can check
  the stock.
- **PDF:** the shopping-list page has the line "Altijd in huis: …".
- **JSON:** the optional property `staples` holds these items, with the same
  shape as `items`. They are not in `items`, so a consumer does not buy them.

A user cannot change the list yet. A personal list, stored only in the
browser, can come later.

## 2. "Heb ik al"

Each row of the shopping list gets a button "Heb ik al". The item moves to a
collapsed section "Heb ik al" under the list. There, "Toch kopen" moves it back.

- **Key:** an item is the total of one normalized name, one normalized unit,
  and needed or optional, as in `aggregateIngredients()`. Its code is the 32-bit
  FNV-1a hash of `name::unit` or `name::unit::optioneel`
  (`shoppingItemCode()` in `shopping.js`). The code stays the same when the
  amount changes.
- **Storage:** the codes are saved with the plan in `localStorage` (`have`) and
  in the share link. "Planning wissen" clears them. A code that is not on the
  list any more has no effect.
- **PDF:** the line "Heb ik al: …".
- **JSON:** the optional property `alreadyHave`, with the same shape as
  `items`. These items are not in `items`.

Partial amounts ("2 of the 6 eggs") are out of scope.

## 3. Share link version 5

Version 4 is not compressed. It is the plan as text, 8 characters and a day
per slot, encoded again with base64. A full week takes about 320 characters.

Version 5 packs the data as bits and encodes the bytes once with base64url,
after `plan=v5.`:

1. 21 bits: one bit for each slot (day by day: breakfast, lunch, dinner) that
   has a recipe.
2. For each such slot: bit 1 and a 5-bit reference to an earlier entry (the
   later days of a multi-day recipe), or bit 0, the 48-bit recipe code, and 3
   bits for the start day. Each new pair becomes the next entry.
3. 5 bits: the number of recipes that are left off the list, then a 5-bit entry
   reference for each.
4. 8 bits: the number of "heb ik al" codes (at most 255), then 32 bits for each
   code.

| Link | v4 | v5 |
| --- | --- | --- |
| Full week, 21 different recipes | 287 characters | 196 characters |
| Each left-out recipe | 9 characters | about 1 character |
| Each "heb ik al" item | not possible | about 5.3 characters |

The planner keeps reading version 4 links, including `&skip=`, and always makes
version 5 links. shop-at-picnic needs a new copy of `plan.js` to read version 5
links. ADR 0011 records the format.

## Order of work

1. Version 5 share links, with the existing "left off the list" choice.
2. Staples.
3. "Heb ik al".

Each step has browser tests and updates the documents.
