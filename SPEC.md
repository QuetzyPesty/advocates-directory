# SPEC

## Purpose
A directory of Indian advocates showing who they are, which courts they appear in, and how that is known.

## Users and flows
- Find advocates by court, city, practice area or standing.
- Open a profile and see appearances, connections and sources.

## Acceptance criteria
1. Delhi HC and Karnataka HC daily cause lists are collected on a schedule; re-running a day changes nothing.
2. A name from a list is attached to a person only on an unambiguous match; ambiguous and unmatched counts are reported.
3. Each profile shows appearances per court: listings, distinct sitting days and the date window.
4. Activity is a hidden score kept in the local database: never displayed, exported or called "quality". (Showing it was removed on the owner's instruction.)
5. Record completeness/verification is shown separately from activity.
6. The directory can be filtered by court, Senior Advocate status and side of practice; bare roll entries are hidden by default. (Activity-band filter removed.)
7. One person has one record; suspected duplicates are listed for review, not merged automatically.
8. No contact details or `data/private/` content appear in the repo or the published site.
9. Litigators and transactional lawyers are clearly distinguished; transactional profiles show firm and reported deals.
10. NLS alumni have their own section, reachable from the top navigation.

11. Deceased people are hidden unless asked for, and remain in relationship views.
12. Placeholder records that identify nobody are not imported.
13. The network view stays readable for the best-connected person (capped, filterable).

14. Cause-list entries are matched through the AoR code where one is printed; practice areas are suggested from case types only where none is on file.
15. "Who to approach" lists NLS alumni first, then people one step from an alum, then the most active, filterable by field, court and city.
16. The chambers guide lists AoR firms by cause-list listings, with a field filter, case-type mix and a caveat that a listing is not a rating. Individuals get no published activity figure.
17. Which advocates belong to an AoR firm is not claimed.
18. On the user's own machine (file:// or localhost) the page lets them add notes to a person and link two people by typing a name (e.g. a junior to a senior's chambers). Links appear in both people's relationships and the network; both are saved in the browser, and with `npm run serve` also to `data/private/zz-my-annotations.json`, which `npm run build` merges into the database. Never shown or saved on the public site.

## Out of scope
Win/loss or outcome ratings; client reviews; publishing contact details; CAPTCHA-protected sources.

## Open questions
- Should names seen only on cause lists get records? (For now: local review pile only.)
- Bar Council rolls: neither Delhi nor Karnataka offers a bulk list, so they are not collected.
