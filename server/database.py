"""Tables and the first data load. The same code runs on SQLite and PostgreSQL."""

import json
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import JSON, Engine, ForeignKey, String, Text, create_engine, event, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


class Base(DeclarativeBase):
    pass


class Case(Base):
    __tablename__ = "cases"
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    status: Mapped[str] = mapped_column(String(12), default="new", index=True)
    risk: Mapped[float] = mapped_column(index=True)
    flagged_count: Mapped[int]
    total_usd: Mapped[float]
    first_time: Mapped[str] = mapped_column(String(25))
    last_time: Mapped[str] = mapped_column(String(25))
    reasons: Mapped[list] = mapped_column(JSON)
    accounts: Mapped[list] = mapped_column(JSON)
    transactions: Mapped[list["CaseTransaction"]] = relationship(order_by="CaseTransaction.position")
    notes: Mapped[list["Note"]] = relationship(order_by="Note.id")
    audit: Mapped[list["AuditEntry"]] = relationship(order_by="AuditEntry.id")
    drafts: Mapped[list["Draft"]] = relationship(order_by="Draft.version.desc()")


class CaseTransaction(Base):
    __tablename__ = "case_transactions"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), primary_key=True)
    tx_id: Mapped[str] = mapped_column(String(16), primary_key=True)
    position: Mapped[int]
    time: Mapped[str] = mapped_column(String(25))
    source: Mapped[str] = mapped_column(String(40))
    target: Mapped[str] = mapped_column(String(40))
    amount_usd: Mapped[float]
    currency: Mapped[str] = mapped_column(String(30))
    payment_format: Mapped[str] = mapped_column(String(20))
    flagged: Mapped[bool]
    risk: Mapped[float | None]
    reasons: Mapped[list] = mapped_column(JSON)


class Note(Base):
    __tablename__ = "notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), index=True)
    author: Mapped[str] = mapped_column(String(50))
    text: Mapped[str] = mapped_column(Text)
    created: Mapped[str] = mapped_column(String(25), default=now)


class AuditEntry(Base):
    """One line per change. The app only adds rows here and never edits or deletes them."""

    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), index=True)
    actor: Mapped[str] = mapped_column(String(50))
    action: Mapped[str] = mapped_column(String(20))
    detail: Mapped[str] = mapped_column(String(200), default="")
    created: Mapped[str] = mapped_column(String(25), default=now)


class Draft(Base):
    """One version of a report. The text of a version never changes: an edit makes a new version.

    A new table, because `create_all` adds missing tables to the live database but never changes existing ones.
    """

    __tablename__ = "drafts"
    case_id: Mapped[str] = mapped_column(ForeignKey("cases.id"), primary_key=True)
    version: Mapped[int] = mapped_column(primary_key=True)
    state: Mapped[str] = mapped_column(String(12), default="draft")  # draft, approved, rejected or replaced
    origin: Mapped[str] = mapped_column(String(12))  # model, template or edited
    claims: Mapped[list] = mapped_column(JSON)
    why_template: Mapped[str] = mapped_column(String(200), default="")
    model: Mapped[str] = mapped_column(String(80), default="")
    prompt_version: Mapped[str] = mapped_column(String(20), default="")
    calls: Mapped[int] = mapped_column(default=0)
    repaired: Mapped[bool] = mapped_column(default=False)
    created_by: Mapped[str] = mapped_column(String(50))
    created: Mapped[str] = mapped_column(String(25), default=now, index=True)
    decided_by: Mapped[str] = mapped_column(String(50), default="")
    decided: Mapped[str] = mapped_column(String(25), default="")
    reason: Mapped[str] = mapped_column(String(200), default="")


def connect(url: str) -> Engine:
    # pool_pre_ping reopens connections that Neon closed while it was asleep.
    engine = create_engine(url, pool_pre_ping=True)
    if url.startswith("sqlite"):
        event.listen(engine, "connect", lambda connection, _: connection.execute("PRAGMA foreign_keys=ON"))
    return engine


def load_cases(engine: Engine, path: Path) -> int:
    """Create tables and fill them once. Existing cases stay as they are, because people may have worked on them."""
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        if not path.exists() or db.scalar(select(Case.id).limit(1)):
            return 0
        cases = json.loads(path.read_text(encoding="utf-8"))["cases"]
        for item in cases:
            transactions = item.pop("transactions")
            db.add(Case(**item))
            db.flush()
            db.add_all(CaseTransaction(case_id=item["id"], position=i, **t) for i, t in enumerate(transactions))
        db.commit()
        return len(cases)
