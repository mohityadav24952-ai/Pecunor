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
