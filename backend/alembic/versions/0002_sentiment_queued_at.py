"""add sentiment_analyses.queued_at

Revision ID: 0002_sentiment_queued_at
Revises: 0001_initial
Create Date: 2026-12-12

Records when an analysis was last re-queued so ``analyze-pending`` only retries pending
rows that have been stuck for a while. Uses batch mode so it also works on SQLite.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002_sentiment_queued_at"
down_revision: str | Sequence[str] | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add the nullable ``queued_at`` column."""
    with op.batch_alter_table("sentiment_analyses") as batch_op:
        batch_op.add_column(sa.Column("queued_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Drop ``queued_at``."""
    with op.batch_alter_table("sentiment_analyses") as batch_op:
        batch_op.drop_column("queued_at")
