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

## Out of scope
Win/loss or outcome ratings; client reviews; publishing contact details; CAPTCHA-protected sources.

## Open questions
- Should names seen only on cause lists get records? (For now: local review pile only.)
- Bar Council rolls: neither Delhi nor Karnataka offers a bulk list, so they are not collected.
