# One ingredients list

Cookery kept ingredients and seasonings as two lists on a recipe. A cook uses both the same way, so the separate list is gone. Existing seasoning rows move onto that recipe's ingredients, after the ingredients already there, in the order those rows already had. Duplicate names stay as separate rows. The old category cannot be recovered. The 50-item cap stays. A recipe whose combined lists would exceed 50 stops the migration until it is edited. Display and edit order stay the order of the row ids. There is no position column.

## Considered options

Keep the two lists. The form, the recipe page, and the collection guard would keep a category cooks do not use when they cook.

Merge rows that share a name. Two quantities for salt would become one row, and the cook would lose one of them.

Raise the cap or drop rows past 50. A recipe that does not fit would be saved incomplete.
