"""Table des bougies

Revision ID: 0001_candles
Revises:
Create Date: 2026-12-08
"""
import sqlalchemy as sa
from alembic import op

revision = "0001_candles"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "candles",
        sa.Column("id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True),
        sa.Column("exchange", sa.String(20), nullable=False),
        sa.Column("symbol", sa.String(30), nullable=False),
        sa.Column("timeframe", sa.String(5), nullable=False),
        sa.Column("open_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("open", sa.Double(), nullable=False),
        sa.Column("high", sa.Double(), nullable=False),
        sa.Column("low", sa.Double(), nullable=False),
        sa.Column("close", sa.Double(), nullable=False),
        sa.Column("volume", sa.Double(), nullable=False),
        sa.UniqueConstraint("exchange", "symbol", "timeframe", "open_time", name="uq_candle"),
    )
    op.create_index("ix_candles_lookup", "candles", ["exchange", "symbol", "timeframe", "open_time"])


def downgrade() -> None:
    op.drop_index("ix_candles_lookup", table_name="candles")
    op.drop_table("candles")
