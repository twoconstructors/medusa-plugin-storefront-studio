# 0024. Scheduled publishing

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

An editor prepares a sale on Thursday that starts on Saturday at 9:00 and ends a week later. Until now someone had to press Publish at that moment.

Medusa has the pair `starts_at` and `ends_at` on price lists, and compares them with the clock on each read. Content cannot do that: a publish refuses an address that another page has, under locks ([0003](0003-publishing.md)), writes translations to another module ([0007](0007-languages-and-translations.md)), and tells storefronts by an event.

## Decision

**What goes live is the content as it was scheduled.** Scheduling copies the draft into a version with the status `scheduled`, at most one for each entry, with `starts_at`. The draft can be changed from then on, and those edits wait for the next publish. The editor saves while someone types, so a draft is not ready at any moment.

**A schedule is never changed in place.** Other content or another time makes a new version in place of the old one. The id of the version is therefore enough to tell, under the entry's lock, whether it is still the schedule that someone looked at.

**The end belongs to the version too.** `ends_at` of the live version is when the entry goes offline, and that of the scheduled one applies from its start. So an entry can end and come back later. A publish that does not name an end keeps one that is still to come. Medusa's undo of a publish needs nothing extra for it, because it puts the older version back in its place.

**A scheduled job runs the workflows that the buttons run,** every minute: `storefrontStudioPublishEntryWorkflow` with the id of the scheduled version, and `storefrontStudioUnpublishEntryWorkflow`. Both look under the entry's row lock whether the change is still to be made, so that two servers can run the job at once. What was due while no server ran is done when one is back.

**It is checked twice,** when it is scheduled and when it goes live, because an address can be taken in between.

**What is refused stays as it was and is not tried again.** The reason is kept on the version, in `refusal`, and the admin gets a notification. Only a person can solve it, and a new time is a new try. A failure that is no refusal, such as a lost connection, is tried again for ten minutes after the first failure, and then counts as one.

**A publish takes the schedule away,** and its undo brings it back. Taking an entry offline leaves it.

**Only what can go offline can have an end.** It is refused for a homepage and for types with a role, such as settings and menus. An entry with an end, now or from its schedule, cannot become a homepage.

## Consequences

- Content goes live up to a minute after its time, and later when a publish before it takes long.
- The images of a scheduled version cannot be deleted, as those of a draft.
- Products, links and addresses can change until the time comes, so a schedule is no promise. The notification says what went wrong.
- A store that runs only servers in Medusa's `server` mode, without a worker, has no jobs, and nothing goes live by itself.
- The draft of a post without a date gets its day when the post goes live, unless someone has typed one since.

## Alternatives

- Publishing the draft as it is at that time: declined by the owner, because a half-written sentence could go live.
- Comparing the times on each read, as price lists do: declined for the reasons above.
- The end as a column of the entry: declined, because an entry that ends and comes back has two ends.
- A delayed event or a workflow that sleeps until the time: declined, because a job finds in the database what is due, also after a restart and without Redis.
- Trying a refused publish again every minute: declined by the owner, because its cause needs a person.
