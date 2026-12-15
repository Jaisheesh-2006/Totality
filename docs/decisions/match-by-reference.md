# Notices are matched by reference, not by carrier name

**Decision:** A notice belongs to a circuit or shared part when exactly one has its reference. The carrier's name is ignored.

**Why:** Standard notices call the carrier `northwind.example`, while people type "Northwind Fiber". Comparing names would send clear notices to a person.

**Means:**
- No match, or several, goes to a person. With several, all of them are marked *Unknown*.
- Two notices are about the same maintenance when the ID is the same and the carrier name **or** a circuit is too.
- Matching happens on load. A circuit that is deleted and added again still matches; one whose reference is changed no longer matches older notices.
- Known limit: a carrier whose line is not saved, but who uses the same reference, matches the wrong line.

**Date:** 16 Dec 2026
