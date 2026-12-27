## Design
The page reuses the existing cooldown panel. Its form opens on request. The iPhone app already calls this screen Reapply.

The dashboard matches employers as the database does: trimmed, case-insensitive and exact. Similar names are not tagged, because a match cannot establish identity. If cooldowns fail to load, the dashboard says so, since a missing tag could be read as eligibility.

Saving replaces the record for the same employer. The dashboard link therefore opens the existing record for editing when there is one, and the form stays unavailable until records load. The employer travels in router state and stays out of the URL.

Checking for a cooldown while adding an application is out of scope.
