# ADR 0011: Pack share links as bits (version 5)

## Status

Accepted.

## Decision

The planner makes share links of version 5: `#plan=v5.` and the base64url
encoding of a bit sequence. The sequence holds the filled slots of the week,
the 48-bit recipe codes and start days, references for the later days of a
multi-day recipe, the recipes that the user left off the shopping list, and the
32-bit codes of the shopping-list items that the user already has.
`encodeShareFragment()` and `decodeShareFragment()` in `public/plan.js` make
and read the links, and `docs/design/shopping-list-staples.md` describes the
fields.

The planner keeps reading version 4 links (`#plan=v4.`), including `&skip=`.

## Consequences

A full week takes about 200 characters instead of about 290, and each item
that the user already has adds about 5 characters. Programs that read share
links, such as shop-at-picnic, need a copy of the new `plan.js`; an old copy
does not read version 5 links. The recipe codes stay hashes of the recipe IDs,
so a recipe ID must not change after it is published.
