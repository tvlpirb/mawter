"""Server-assigned global revisions for incremental sync (ADR 0018).

Revisions are allocated from a single-row counter with ``UPDATE`` followed by
``SELECT`` in the caller's transaction. The row lock (PostgreSQL) or writer
serialization (SQLite) orders committed revisions; gaps from rejected or
rolled-back operations are harmless.

Allocation happens before domain validation so two concurrent writes commit in
revision order. Callers must not commit between allocation and the write they
are tagging.
"""

from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import SyncCounter


def next_revision(session: Session) -> int:
    """Allocate the next globally unique revision in this transaction."""
    result = session.execute(
        update(SyncCounter).where(SyncCounter.id == 1).values(value=SyncCounter.value + 1)
    )
    if result.rowcount == 0:
        # ``create_all`` test databases start with an empty counter table.
        # Insert the row in a savepoint so a concurrent insert does not poison
        # the caller's transaction.
        try:
            with session.begin_nested():
                session.add(SyncCounter(id=1, value=1))
                session.flush()
        except IntegrityError:
            session.execute(
                update(SyncCounter).where(SyncCounter.id == 1).values(value=SyncCounter.value + 1)
            )
        else:
            return 1

    value = session.scalar(select(SyncCounter.value).where(SyncCounter.id == 1))
    if value is None:  # pragma: no cover - defensive; the row exists above
        raise RuntimeError("Sync counter is missing")
    return value
